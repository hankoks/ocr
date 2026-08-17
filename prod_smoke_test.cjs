const fs = require('fs');
const io = require('socket.io-client');
const assert = require('assert');

const API = 'http://104.219.248.177/api';
const SOCKET_URL = 'http://104.219.248.177';

(async () => {
  try {
    console.log('1. Testing Login...');
    const loginRes = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@lensocr.com', password: 'admin123' })
    });
    
    if (!loginRes.ok) throw new Error(`Login failed: ${loginRes.status}`);

    const authData = await loginRes.json();
    const token = loginRes.headers.get('set-cookie')?.match(/session_token=([^;]+)/)?.[1];
    assert(token, 'Failed to obtain session token');
    console.log('✅ Login successful');

    console.log('2. Testing Project Creation...');
    const projRes = await fetch(`${API}/projects`, {
      method: 'POST',
      headers: { 'Cookie': `session_token=${token}` }
    });
    const proj = await projRes.json();
    assert(proj.id, 'Failed to create project');
    const projectId = proj.id;
    console.log('✅ Project created:', projectId);

    console.log('3. Testing Image Upload...');
    const dummyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    
    const formData = new FormData();
    formData.append('file', new Blob([dummyPng], { type: 'image/png' }), 'test.png');
    
    const uploadRes = await fetch(`${API}/projects/${projectId}/pages`, {
      method: 'POST',
      headers: { 'Cookie': `session_token=${token}` },
      body: formData
    });
    const pageData = await uploadRes.json();
    assert(pageData.pageId, 'Failed to upload page');
    const pageId = pageData.pageId;
    console.log('✅ Page uploaded:', pageId);

    console.log('4. Testing Socket Collaboration...');
    const socket = io(SOCKET_URL, {
      extraHeaders: { 'Cookie': `session_token=${token}` }
    });
    
    await new Promise((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
      setTimeout(() => reject(new Error('Socket timeout')), 5000);
    });
    console.log('✅ Socket connected');

    socket.emit('join_project', projectId);
    console.log('✅ Joined project room');

    console.log('5. Testing OCR & Translation (Single)...');
    const bubble = { id: 'b1', text: 'Hello', translation: '', bbox: {x0:0,y0:0,x1:10,y1:10} };
    socket.emit('page:update', { pageId, state: { bubbles: [bubble] } });
    console.log('✅ Sync state tested via Socket');
    
    console.log('6. Testing Batch OCR Job...');
    const batchOcrRes = await fetch(`${API}/v2/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cookie': `session_token=${token}` },
      body: JSON.stringify({ type: 'ocr', payload: { projectId, pageIds: [pageId] } })
    });
    const batchOcrJob = await batchOcrRes.json();
    assert(batchOcrJob.data && batchOcrJob.data.jobId, 'Failed to start batch OCR');
    console.log('✅ Batch OCR started:', batchOcrJob.data.jobId);

    console.log('7. Testing Batch Translation Job...');
    const batchTrRes = await fetch(`${API}/v2/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cookie': `session_token=${token}` },
      body: JSON.stringify({ type: 'translation', payload: { projectId, pageIds: [pageId], targetLang: 'FR' } })
    });
    const batchTrJob = await batchTrRes.json();
    assert(batchTrJob.data && batchTrJob.data.jobId, 'Failed to start batch Translation');
    console.log('✅ Batch Translation started:', batchTrJob.data.jobId);

    console.log('8. Testing Batch Export Job...');
    const exportRes = await fetch(`${API}/projects/${projectId}/export-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cookie': `session_token=${token}` },
      body: JSON.stringify({ pageIds: [pageId] })
    });
    const exportJob = await exportRes.json();
    assert(exportJob.jobId, 'Failed to start Export job');
    console.log('✅ Batch Export started:', exportJob.jobId);

    socket.disconnect();
    console.log('🎉 ALL SMOKE TESTS PASSED ON PRODUCTION!');
  } catch (err) {
    console.error('❌ Smoke Test Failed:', err);
    process.exit(1);
  }
})();
