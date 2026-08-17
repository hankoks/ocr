import { runBatchExport } from './backend/services/exportEngine.js';

async function test() {
  try {
    const res = await runBatchExport('7e5c5bd7-e778-42fd-a044-3c5591261c34', (prog, msg) => {
      console.log(`Progress: ${prog}% - ${msg}`);
    });
    console.log('Done:', res);
  } catch(e) {
    console.error(e);
  }
}
test();
