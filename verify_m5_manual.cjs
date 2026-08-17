const { chromium } = require('playwright');
const fs = require('fs');
const assert = require('assert');

const FRONTEND = 'http://localhost:5173';
const API = 'http://localhost:3001/api';

(async () => {
  let browser;
  try {
    console.log('Launching browser...');
    browser = await chromium.launch({ headless: true });
    
    // Create two contexts with reasonably large viewports for screenshots
    const context1 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const context2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    
    const page1 = await context1.newPage();
    const page2 = await context2.newPage();
    
    page1.on('console', msg => console.log('[Tab 1]', msg.text()));
    page2.on('console', msg => console.log('[Tab 2]', msg.text()));
    
    console.log('Logging in user 1...');
    await page1.goto(`${FRONTEND}/login`);
    await page1.fill('input[type="email"]', 'admin@lensocr.com');
    await page1.fill('input[type="password"]', 'admin123');
    await page1.click('button[type="submit"]');
    await page1.waitForTimeout(2000);

    const storageState = await context1.storageState();
    const tokenCookie = storageState.cookies.find(c => c.name === 'session_token');
    if (!tokenCookie) throw new Error('No auth token');
    const token = tokenCookie.value;

    console.log('Creating project...');
    const res = await fetch(API + '/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cookie': `session_token=${token}` }
    });
    const proj = await res.json();
    const projectId = proj.id;
    
    console.log(`Created project ${projectId}.`);
    
    // Create a dummy image
    fs.writeFileSync('dummy1.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));

    console.log('Uploading page 1...');
    await context1.request.post(`${API}/projects/${projectId}/pages`, {
      multipart: { file: { name: 'dummy1.png', mimeType: 'image/png', buffer: fs.readFileSync('dummy1.png') } }
    });
    console.log('Uploading page 2...');
    await context1.request.post(`${API}/projects/${projectId}/pages`, {
      multipart: { file: { name: 'dummy1.png', mimeType: 'image/png', buffer: fs.readFileSync('dummy1.png') } }
    });

    console.log('Navigating to project UI in Tab 1...');
    await page1.goto(FRONTEND);
    await page1.waitForFunction(() => !!window.useStore, { timeout: 15000 });
    await page1.evaluate((pid) => window.useStore.getState().loadProject(pid), projectId);
    await page1.waitForFunction(() => !!window.useStore.getState().currentPageId, { timeout: 15000 });

    const pages = await page1.evaluate(() => window.useStore.getState().projectMeta.pages);
    console.log(`Project has ${pages.length} pages.`);
    assert(pages.length >= 2, 'Project should have at least 2 pages');

    const page1Id = pages[0];
    const page2Id = pages[1];

    console.log('Opening Tab 2...');
    await context2.addCookies([{ name: 'session_token', value: token, domain: 'localhost', path: '/' }]);
    await page2.goto(FRONTEND);
    await page2.waitForFunction(() => !!window.useStore, { timeout: 15000 });
    await page2.evaluate((pid) => window.useStore.getState().loadProject(pid), projectId);
    await page2.waitForFunction(() => !!window.useStore.getState().currentPageId, { timeout: 15000 });

    console.log('Waiting for sockets to connect...');
    await page1.waitForFunction(() => window.getSocket && window.getSocket().connected, { timeout: 15000 });
    await page2.waitForFunction(() => window.getSocket && window.getSocket().connected, { timeout: 15000 });
    
    const cid1 = await page1.evaluate(() => window.useStore.getState().clientId || 'none');
    const cid2 = await page2.evaluate(() => window.useStore.getState().clientId || 'none');
    console.log(`Tab 1 ClientID: ${cid1}`);
    console.log(`Tab 2 ClientID: ${cid2}`);

    // Wait a bit to ensure socket join_project completes
    await page1.waitForTimeout(1000);
    await page2.waitForTimeout(1000);
    await page2.waitForFunction(() => window.getSocket && window.getSocket().connected, { timeout: 15000 });
    
    // Switch to Webtoon Mode
    console.log('Test 1: View Mode Toggle');
    await page1.evaluate(() => window.useStore.getState().setViewMode('webtoon'));
    await page2.evaluate(() => window.useStore.getState().setViewMode('webtoon'));
    await page1.waitForTimeout(2000); // Allow virtualized components to mount
    
    await page1.screenshot({ path: 'm5_webtoon_mode.png' });
    console.log('✅ View Mode Toggle screenshot saved.');

    // Test 2: Virtualized Loading
    console.log('Test 2: Virtualized Loading');
    let containers = await page1.locator('.webtoon-page-container').count();
    console.log(`Webtoon mode rendered ${containers} containers.`);
    assert(containers >= 2, 'Should render at least 2 page containers');

    // Test 3: Per-Page Editing
    console.log('Test 3: Per-Page Editing');
    
    // Scroll to ensure page 2 is intersected and loaded
    await page1.mouse.wheel(0, 5000);
    await page1.waitForFunction((pId) => !!window.useStore.getState().pagesCache[pId], page2Id, { timeout: 15000 });
    await page1.waitForTimeout(1000);
    await page1.screenshot({ path: 'm5_scroll_bottom.png' });
    console.log('✅ Virtualized Loading screenshot saved.');
    
    await page2.mouse.wheel(0, 5000);
    await page2.waitForFunction((pId) => !!window.useStore.getState().pagesCache[pId], page2Id, { timeout: 15000 });
    
    await page1.evaluate(({pId}) => {
      window.useStore.getState().addPageBubble(pId, { id: 'b1', bbox: {x0: 10, y0: 10, x1: 50, y1: 50}, text: 'Page 1 Text' });
    }, {pId: page1Id});

    await page1.evaluate(({pId}) => {
      window.useStore.getState().addPageBubble(pId, { id: 'b2', bbox: {x0: 20, y0: 20, x1: 60, y1: 60}, text: 'Page 2 Text' });
    }, {pId: page2Id});

    await page1.waitForTimeout(1000);
    
    const stateP1 = await page1.evaluate(({pId}) => window.useStore.getState().pagesCache[pId].state.bubbles, {pId: page1Id});
    const stateP2 = await page1.evaluate(({pId}) => window.useStore.getState().pagesCache[pId].state.bubbles, {pId: page2Id});
    
    assert(stateP1.length === 1 && stateP1[0].text === 'Page 1 Text', 'Page 1 isolation failed');
    assert(stateP2.length === 1 && stateP2[0].text === 'Page 2 Text', 'Page 2 isolation failed');
    console.log('✅ Per-Page Editing works and state is isolated.');
    await page1.screenshot({ path: 'm5_independent_state.png' });

    // Test 4: Multiplayer Synchronization
    console.log('Test 4: Multiplayer Synchronization');
    await page2.waitForTimeout(1000);
    const p2StateP1 = await page2.evaluate(({pId}) => window.useStore.getState().pagesCache[pId]?.state?.bubbles || [], {pId: page1Id});
    const p2StateP2 = await page2.evaluate(({pId}) => window.useStore.getState().pagesCache[pId]?.state?.bubbles || [], {pId: page2Id});
    
    console.log(`Tab 2 Page 1 Bubbles:`, p2StateP1);
    console.log(`Tab 2 Page 2 Bubbles:`, p2StateP2);
    
    assert(p2StateP1.length === 1 && p2StateP1[0].text === 'Page 1 Text', 'Page 1 did not sync to Tab 2');
    assert(p2StateP2.length === 1 && p2StateP2[0].text === 'Page 2 Text', 'Page 2 did not sync to Tab 2');
    console.log('✅ Multiplayer correctly isolated and synced.');
    await page2.screenshot({ path: 'm5_sync_tab2.png' });

    // Test 5: Per-Page Undo/Redo
    console.log('Test 5: Per-Page Undo/Redo');
    await page1.evaluate(({pId}) => {
      window.useStore.setState({ activeHoverPageId: pId });
      window.useStore.getState().undo();
    }, {pId: page1Id});
    
    await page1.waitForTimeout(500);
    
    const postUndoP1 = await page1.evaluate(({pId}) => window.useStore.getState().pagesCache[pId].state.bubbles, {pId: page1Id});
    const postUndoP2 = await page1.evaluate(({pId}) => window.useStore.getState().pagesCache[pId].state.bubbles, {pId: page2Id});
    
    assert(postUndoP1.length === 0, 'Undo failed on Page 1');
    assert(postUndoP2.length === 1, 'Undo incorrectly affected Page 2');
    console.log('✅ Per-Page Undo works independently.');
    await page1.screenshot({ path: 'm5_undo_page1.png' });

    await page1.evaluate(({pId}) => {
      window.useStore.setState({ activeHoverPageId: pId });
      window.useStore.getState().redo();
    }, {pId: page1Id});
    
    await page1.waitForTimeout(500);
    const postRedoP1 = await page1.evaluate(({pId}) => window.useStore.getState().pagesCache[pId].state.bubbles, {pId: page1Id});
    assert(postRedoP1.length === 1, 'Redo failed on Page 1');
    console.log('✅ Per-Page Redo works independently.');

    // Test 6: Minimap
    console.log('Test 6: Minimap Regression');
    const minimapVisible = await page1.locator('div[style*="border-radius: 8px"]').isVisible();
    assert(minimapVisible, 'Minimap is not visible');
    console.log('✅ Minimap is visible.');

    // Test 7: Regression in Single Page Mode
    console.log('Test 7: Regression to Single Page Mode');
    await page1.evaluate(() => window.useStore.getState().setViewMode('single'));
    await page1.waitForTimeout(1000);
    const { bubblesLength, currentPageId, cacheBubblesLength } = await page1.evaluate(() => {
      const state = window.useStore.getState();
      return {
        bubblesLength: state.bubbles.length,
        currentPageId: state.currentPageId,
        cacheBubblesLength: state.currentPageId ? (state.pagesCache[state.currentPageId]?.state?.bubbles?.length || 0) : -1
      };
    });
    console.log(`Global Bubbles Length: ${bubblesLength}, CurrentPageId: ${currentPageId}, CacheBubbles: ${cacheBubblesLength}`);
    
    containers = await page1.locator('.webtoon-page-container').count();
    const viewerInner = await page1.locator('.react-bubble-overlay').count();
    console.log(`Containers: ${containers}, ViewerInner: ${viewerInner}`);
    
    assert(containers === 0 && viewerInner > 0, 'Single page mode failed to revert');
    console.log('✅ Single Page Mode regression successful.');
    await page1.screenshot({ path: 'm5_single_mode_revert.png' });

    console.log('\\nAll Webtoon Reader Mode tests passed successfully!');
  } catch (error) {
    console.error('❌ Verification failed:', error);
  } finally {
    if (browser) await browser.close();
  }
})();
