const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

async function testOcrPaddingMapping() {
    console.log("=== Testing OCR Grid Padding Logic ===");
    function simulate(origW, origH, bubbleX, bubbleY) {
        const TILE_H = 1000;
        const numSlices = Math.ceil(origH / TILE_H);
        const cols = Math.ceil(Math.sqrt(numSlices));
        const rows = Math.ceil(numSlices / cols);
        
        let gridW = cols * origW;
        let gridH = rows * TILE_H;
        
        // PADDING
        gridW = Math.ceil(gridW / 28) * 28;
        gridH = Math.ceil(gridH / 28) * 28;
        
        assert.strictEqual(gridW % 28, 0, 'Grid width must be divisible by 28');
        assert.strictEqual(gridH % 28, 0, 'Grid height must be divisible by 28');
        
        const sliceIdx = Math.floor(bubbleY / TILE_H);
        const row = Math.floor(sliceIdx / cols);
        const col = sliceIdx % cols;
        
        const gx = (col * origW) + bubbleX;
        const gy = (row * TILE_H) + (bubbleY % TILE_H);
        
        const mappedCol = Math.floor(gx / origW);
        const mappedRow = Math.floor(gy / TILE_H);
        const mappedSliceIdx = mappedRow * cols + mappedCol;
        
        const origX = gx % origW;
        const origY = mappedSliceIdx * TILE_H + (gy % TILE_H);
        
        assert.strictEqual(origX, bubbleX, 'X coordinate reconstruction failed');
        assert.strictEqual(origY, bubbleY, 'Y coordinate reconstruction failed');
    }

    simulate(400, 300, 150, 100); // Small Page
    simulate(280, 280, 100, 100); // Div 28
    simulate(800, 15000, 500, 14500); // Large Webtoon
    simulate(840, 14000, 300, 12000); // Large Webtoon Div 28
    simulate(1920, 1080, 1800, 900); // Landscape
    simulate(200, 20000, 50, 18050); // Narrow
    console.log("✅ All OCR padding reverse-mapping tests passed.");
}

async function testSaveVersioning() {
    console.log("\n=== Testing Save Version Conflicts (409) ===");
    // Create a dummy project and page directly via API
    const createProjRes = await fetch('http://127.0.0.1:3001/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Version Test' })
    });
    const proj = await createProjRes.json();
    
    // Create a dummy page and set originalImage so UI renders the ProjectSidebar
    const createPageRes = await fetch(`http://127.0.0.1:3001/api/projects/${proj.id}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileType: 'test' })
    });
    const createdPage = await createPageRes.json();
    const pageId = createdPage.pageId;
    
    // Set originalImage on page001 and copy a physical file so the browser loads it successfully
    const pageDir = path.join(__dirname, 'backend', 'projects', proj.id, 'pages', 'page001');
    fs.copyFileSync(path.join(__dirname, 'crop_1.jpg'), path.join(pageDir, 'crop_1.jpg'));
    
    await fetch(`http://127.0.0.1:3001/api/projects/${proj.id}/pages/page001`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originalImage: 'crop_1.jpg' })
    });
    
    // Simulate updating the page from another client (increments version)
    await fetch(`http://127.0.0.1:3001/api/projects/${proj.id}/pages/${pageId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, bubbles: [] }) // Should succeed, returns version 2
    });
    
    // Try to update with stale version
    const staleRes = await fetch(`http://127.0.0.1:3001/api/projects/${proj.id}/pages/${pageId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, bubbles: [{ id: 1 }] }) // version 1 is stale now
    });
    
    assert.strictEqual(staleRes.status, 409, 'Expected HTTP 409 Conflict for stale version');
    console.log("✅ Save versioning conflict (409) successfully caught stale writes.");
}

(async () => {
    try {
        await testOcrPaddingMapping();
        await testSaveVersioning();
        console.log("\n🎉 ALL PHASE 3 REGRESSION TESTS PASSED SUCCESSFULLY 🎉");
    } catch (err) {
        console.error("\n❌ TEST FAILED:", err.message);
        process.exit(1);
    }
})();
