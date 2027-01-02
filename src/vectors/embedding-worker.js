import { parentPort, workerData } from 'node:worker_threads';
import { getTransformersBatchVector } from './embedding.js';

globalThis.DATA_ROOT = workerData.dataRoot;

parentPort.on('message', async texts => {
    try {
        const vectors = await getTransformersBatchVector(texts);
        parentPort.postMessage({ vectors });
    } catch (error) {
        parentPort.postMessage({ error: String(error) });
    }
});
