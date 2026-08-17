import puppeteer from 'puppeteer';

const frontendUrl = 'http://localhost:5173';

async function run() {
  const browser = await puppeteer.launch({
    headless: 'new',
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-web-security'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 3000 });
  
  // Login
  await page.goto(`${frontendUrl}/`, { waitUntil: 'networkidle2', timeout: 30000 });
  const loginForm = await page.$('input[type="email"], input[name="email"]');
  if (loginForm) {
    await page.type('input[type="email"], input[name="email"]', 'admin@lensocr.com');
    await page.type('input[type="password"]', 'admin123');
    const submitBtn = await page.$('button[type="submit"]');
    if (submitBtn) await submitBtn.click();
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 3000));
  }

  // Click on "02m,.jpg" project - find by text content
  console.log('Looking for project "02m,.jpg"...');
  const clicked = await page.evaluate(() => {
    const cards = document.querySelectorAll('div');
    for (const card of cards) {
      if (card.textContent.includes('02m.jpg') && card.style.cursor === 'pointer' || card.classList.contains('project-card')) {
        // Look for project name text nodes
      }
    }
    // Alternative: find any element containing "02m" text
    const allEls = document.querySelectorAll('*');
    for (const el of allEls) {
      const text = el.textContent?.trim();
      if (text && text.startsWith('02m') && el.children.length === 0) {
        // Found the label - click its parent card
        let parent = el.parentElement;
        for (let i = 0; i < 5; i++) {
          if (parent && (parent.style?.cursor === 'pointer' || parent.onclick || parent.getAttribute('role') === 'button')) {
            parent.click();
            return 'clicked parent';
          }
          parent = parent?.parentElement;
        }
        // Just click the element itself
        el.click();
        return 'clicked text element';
      }
    }
    return 'not found';
  });
  
  console.log('Click result:', clicked);
  await new Promise(r => setTimeout(r, 8000));
  console.log('Current URL:', page.url());
  
  // Wait for page to load with bubbles
  await new Promise(r => setTimeout(r, 5000));
  
  // Scroll down to find the SFX bubbles area
  const totalOverlays = await page.evaluate(() => document.querySelectorAll('.react-bubble-overlay').length);
  console.log(`Total bubble overlays: ${totalOverlays}`);
  
  if (totalOverlays > 0) {
    // Get all SFX bubbles
    const sfxBubbles = await page.evaluate(() => {
      const overlays = document.querySelectorAll('.react-bubble-overlay');
      return Array.from(overlays).map(bubble => {
        const sfxSvg = bubble.querySelector('svg');
        const rect = bubble.getBoundingClientRect();
        const textNode = bubble.querySelector('text tspan');
        const text = textNode ? textNode.textContent : null;
        if (!text) return null;
        return { text, x: rect.x, y: rect.y, w: rect.width, h: rect.height, hasSvg: !!sfxSvg };
      }).filter(Boolean);
    });
    
    console.log(`Found ${sfxBubbles.length} SFX bubbles:`, JSON.stringify(sfxBubbles, null, 2));
    
    for (const sfx of sfxBubbles) {
      if (sfx.y < 0 || sfx.x < 0) continue; // Skip off-screen
      const pad = 30;
      const fname = `debug_sfx_editor_${sfx.text.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
      await page.screenshot({
        path: fname,
        clip: {
          x: Math.max(0, sfx.x - pad),
          y: Math.max(0, sfx.y - pad),
          width: Math.min(sfx.w + pad * 2, 1200),
          height: Math.min(sfx.h + pad * 2, 3000),
        },
      });
      console.log(`Editor SFX "${sfx.text}" crop saved: ${fname}`);
    }
  } else {
    // Take full page screenshot to debug
    await page.screenshot({ path: 'debug_editor_no_bubbles.png', fullPage: false });
    console.log('No bubbles found - saved debug screenshot');
  }
  
  await browser.close();
  console.log('Done!');
}

run().catch(console.error);
