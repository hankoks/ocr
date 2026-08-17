/**
 * End-to-end diagnostic test for the Brush Tool (Inpaint) pipeline.
 * Tests: Nginx → Express → inpaintService → IOPaint → response
 */
const http = require('http');
const https = require('https');
const { createCanvas } = require('canvas');

// Create a tiny 100x100 test image and mask
function createTestImageBase64() {
  // Create a minimal 1x1 PNG manually (smallest valid PNG)
  // But since we don't have 'canvas' module, we'll use a hardcoded tiny PNG
  const tinyPNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFklEQVQYV2P8z8BQz0BEwMgwqpBuCgEAhCkH9dMRgJoAAAAASUVORK5CYII=',
    'base64'
  );
  return `data:image/png;base64,${tinyPNG.toString('base64')}`;
}

function createTestMaskBase64() {
  // White square on black background (10x10 PNG)
  const tinyMask = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAADklEQVQYV2P4z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==',
    'base64'
  );
  return `data:image/png;base64,${tinyMask.toString('base64')}`;
}

async function testServer(name, host, port = 80) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Testing: ${name} (${host})`);
  console.log('='.repeat(60));

  const image = createTestImageBase64();
  const mask = createTestMaskBase64();
  const payload = JSON.stringify({ image, mask });

  console.log(`[1] Payload size: ${(payload.length / 1024).toFixed(1)} KB`);

  // Test 1: Check if IOPaint status endpoint works
  console.log(`\n[2] Testing /api/inpaint/status ...`);
  try {
    const statusRes = await httpRequest(host, port, '/api/inpaint/status', 'GET');
    console.log(`    Status: ${statusRes.statusCode}`);
    console.log(`    Body: ${statusRes.body}`);
  } catch (e) {
    console.log(`    ❌ FAILED: ${e.message}`);
  }

  // Test 2: Send inpaint request
  console.log(`\n[3] Testing /api/inpaint/apply (POST) ...`);
  try {
    const applyRes = await httpRequest(host, port, '/api/inpaint/apply', 'POST', payload);
    console.log(`    Status: ${applyRes.statusCode}`);
    console.log(`    Content-Type: ${applyRes.headers['content-type']}`);
    const bodyPreview = applyRes.body.substring(0, 200);
    console.log(`    Body preview: ${bodyPreview}...`);
    
    if (applyRes.statusCode === 200) {
      try {
        const data = JSON.parse(applyRes.body);
        if (data.result) {
          console.log(`    ✅ SUCCESS! Result is a data URL of length ${data.result.length}`);
          console.log(`    Result starts with: ${data.result.substring(0, 50)}`);
        } else {
          console.log(`    ❌ No 'result' field in response`);
        }
      } catch (e) {
        console.log(`    ❌ Response is not valid JSON: ${e.message}`);
      }
    } else {
      console.log(`    ❌ Non-200 status`);
    }
  } catch (e) {
    console.log(`    ❌ FAILED: ${e.message}`);
  }
}

function httpRequest(host, port, path, method, body) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: host,
      port,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}),
        // We need a cookie for auth - let's try without first
        'Cookie': '' 
      },
      timeout: 60000
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body: data }));
    });

    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
    
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  console.log('🔍 Brush Tool (Inpaint) Pipeline Diagnostic');
  console.log('Testing end-to-end from client → Nginx → Express → IOPaint\n');

  // Test Old VPS
  await testServer('Old VPS (paradisenovel.com)', '207.180.236.59', 80);
  
  // Test New VPS 
  await testServer('New VPS (104.219.248.177)', '104.219.248.177', 80);
}

main().catch(console.error);
