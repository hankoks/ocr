import { runBatchExport } from './backend/services/exportEngine.js';

async function test() {
  try {
    const res = await runBatchExport('e2e-test-project', (prog, msg) => {
      console.log(`Progress: ${prog}% - ${msg}`);
    });
    console.log('Done:', res);
  } catch(e) {
    console.error(e);
  }
}
test();
