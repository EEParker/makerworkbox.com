import { pack } from './pack.js';
self.onmessage = async ({ data }) => {
  try {
    postMessage(await pack(data, (update) => postMessage(update)));
  } catch (e) {
    postMessage({ error: e.message });
  }
};
