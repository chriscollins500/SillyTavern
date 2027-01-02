import dns from 'node:dns';
import { EventEmitter, once } from 'node:events';
import { expect, jest, test } from '@jest/globals';

const sent = new EventEmitter();
const instances = [];

class TestWorker extends EventEmitter {
    constructor(url, options) {
        super();
        this.url = url;
        this.options = options;
        instances.push(this);
    }

    ref() {
        this.busy = true;
    }

    unref() {
        this.busy = false;
    }

    postMessage(texts) {
        sent.emit('request', this, structuredClone(texts));
    }
}

const parentPort = new EventEmitter();
const workerData = { dnsOrder: 'ipv4first', dataRoot: 'test' };
jest.unstable_mockModule('node:worker_threads', () => ({ Worker: TestWorker, isMainThread: true, parentPort, workerData }));
jest.unstable_mockModule('../src/transformers.js', () => ({ migrateCacheToDataDir: jest.fn(), getPipeline: jest.fn(), withPipeline: jest.fn() }));
jest.unstable_mockModule('../src/util.js', () => ({
    keyToEnv: key => key,
    getConfigValue: key => key.endsWith('embedding') ? 'local/model' : false,
}));

const { getTransformersVector, getTransformersBatchVector } = await import('../src/vectors/embedding.js');
const { embed } = await import('../src/vectors/embedding-queue.js');

test('serializes batches and single queries, preserves order and releases idle worker', async () => {
    expect(await getTransformersBatchVector([])).toEqual([]);
    expect(instances).toHaveLength(0);
    const start = once(sent, 'request');
    const batch = getTransformersBatchVector(['one', 'two']);
    const single = getTransformersVector('three');
    const [worker, texts] = await start;
    expect(worker.url.pathname).toMatch(/\/embedding-worker\.js$/);
    expect(worker.options.env['extensions.models.embedding']).toBe('local/model');
    expect(worker.options.env['extensions.models.autoDownload']).toBe('false');
    expect(texts).toEqual(['one', 'two']);
    expect(worker.busy).toBe(true);
    const next = once(sent, 'request');
    worker.emit('message', { vectors: [[1], [2]] });
    await expect(batch).resolves.toEqual([[1], [2]]);
    const [same, query] = await next;
    expect(same).toBe(worker);
    expect(query).toEqual(['three']);
    worker.emit('message', { vectors: [[3]] });
    await expect(single).resolves.toEqual([3]);
    expect(worker.busy).toBe(false);
    expect(worker.options.workerData.dnsOrder).toBe(dns.getDefaultResultOrder?.());
});

for (const event of ['exit', 'error']) {
    test(`recovers queued work after ${event} without replaying a failed request`, async () => {
        const start = once(sent, 'request');
        const failed = getTransformersVector('first');
        const queued = getTransformersVector('second');
        const [old] = await start;
        const next = once(sent, 'request');
        old.emit(event, event === 'exit' ? 1 : new Error('failed'));
        await expect(failed).rejects.toThrow();
        const [worker, texts] = await next;
        expect(worker).not.toBe(old);
        expect(texts).toEqual(['second']);
        old.emit('message', { vectors: [[1]] });
        old.emit('exit', 1);
        expect(worker.busy).toBe(true);
        worker.emit('message', { vectors: [[42]] });
        await expect(queued).resolves.toEqual([42]);
        worker.emit('message', { error: 'unexpected duplicate' });
    });
}

test('rejects uncloneable inputs and inference errors without losing the worker', async () => {
    await expect(embed([() => null])).rejects.toThrow();
    const start = once(sent, 'request');
    const result = getTransformersVector('retry');
    const [worker] = await start;
    worker.emit('message', { error: 'load failed' });
    await expect(result).rejects.toThrow('load failed');
    expect(worker.busy).toBe(false);
});

function listener(worker, texts) {
    queueMicrotask(() => worker.emit('message', { vectors: [texts] }));
}

test('bounds pending requests and drains in FIFO order', async () => {
    sent.on('request', listener);
    try {
        const inputs = Array.from({ length: 32 }, (_, i) => String(i));
        const accepted = inputs.map(getTransformersVector);
        await expect(getTransformersVector('extra')).rejects.toThrow('queue is full');
        await expect(Promise.all(accepted)).resolves.toEqual(inputs.map(x => [x]));
    } finally {
        sent.off('request', listener);
    }
});

test('applies the server DNS preference before accepting worker requests', async () => {
    const setOrder = jest.spyOn(dns, 'setDefaultResultOrder').mockImplementation(() => {});
    const root = global.DATA_ROOT;
    try {
        await import('../src/vectors/embedding-worker.js');
        expect(parentPort.listenerCount('message')).toBe(1);
        expect(setOrder).toHaveBeenCalledWith(workerData.dnsOrder);
    } finally {
        setOrder.mockRestore();
        global.DATA_ROOT = root;
    }
});
