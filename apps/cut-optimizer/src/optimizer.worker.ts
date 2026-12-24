import { optimize, optimizeSheets, validate } from './engine';
self.onmessage = (event: MessageEvent) => {
  try { self.postMessage({ result: event.data.sheetBase ? optimizeSheets(validate(event.data.project),event.data.sheetBase,{sheetIds:event.data.sheetIds}) : optimize(event.data) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Optimization failed.' }); }
};
