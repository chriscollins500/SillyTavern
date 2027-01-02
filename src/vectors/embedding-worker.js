import dns from 'node:dns';
import { parentPort, workerData } from 'node:worker_threads';
import { getTransformersBatchVector } from './embedding.js';

globalThis.DATA_ROOT = workerData.dataRoot;
if (workerData.dnsOrder) {
    dns.setDefaultResultOrder(workerData.dnsOrder);
}

parentPort.on('message', async texts => {
    try {
        const vectors = await getTransformersBatchVector(texts);
        parentPort.postMessage({ vectors });
    } catch (error) {
        parentPort.postMessage({ error: String(error) });
    }
});
