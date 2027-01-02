import dns from 'node:dns';
import { Worker } from 'node:worker_threads';
import { getConfigValue, keyToEnv } from '../util.js';
import { migrateCacheToDataDir } from '../transformers.js';

function startWorker() {
    const model = 'extensions.models.embedding';
    const download = 'extensions.models.autoDownload';
    const instance = new Worker(new URL('./embedding-worker.js', import.meta.url), {
        workerData: { dataRoot: globalThis.DATA_ROOT, dnsOrder: dns.getDefaultResultOrder?.() },
        env: {
            ...process.env,
            [keyToEnv(model)]: getConfigValue(model, '') || '',
            [keyToEnv(download)]: String(getConfigValue(download, true, 'boolean')),
        },
    });

    function fail(error) {
        if (worker === instance) {
            worker = undefined;
            active?.reject(error);
            active = undefined;
        }
    }

    instance.on('error', fail);
    instance.once('exit', code => fail(new Error(`Embedding worker exited with code ${code}`)));
    instance.on('message', ({ vectors, error }) => {
        if (worker !== instance || !active) {
            return;
        }
        instance.unref();
        if (error) {
            active.reject(new Error(error));
        } else {
            active.resolve(vectors);
        }
        active = undefined;
    });
    return instance;
}

let worker;
let active;
let pending = 0;
let tail = Promise.resolve();

async function dispatch(texts) {
    if (!worker) {
        await migrateCacheToDataDir();
        worker = startWorker();
    }
    return new Promise((resolve, reject) => {
        worker.unref();
        worker.postMessage(texts);
        worker.ref();
        active = { resolve, reject };
    });
}

export async function embed(texts) {
    if (pending >= 32) {
        throw new Error('Local embedding queue is full');
    }
    pending++;
    const result = tail.then(() => dispatch(texts));
    tail = result.then(() => undefined, () => undefined);
    try {
        return await result;
    } finally {
        pending--;
    }
}
