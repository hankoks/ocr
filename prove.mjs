import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

const projectId = '7e5c5bd7-e778-42fd-a044-3c5591261c34';
const pageId = 'page001';
const projectPath = path.join(process.cwd(), 'backend', 'projects', projectId);
const pageJsonPath = path.join(projectPath, 'pages', pageId, 'page.json');
const pageData = JSON.parse(fs.readFileSync(pageJsonPath, 'utf8'));
const overlayUrl = `http://localhost:5173/export-overlay/${projectId}/${pageId}?scale=1&w=1920&h=1080`;

(async () => {
  const browser = await puppeteer.launch({ 
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const pPage = await browser.newPage();
  await pPage.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  
  await pPage.evaluateOnNewDocument((pageDataStr) => {
    window.__EXPORT_PAGE_DATA__ = JSON.parse(pageDataStr);
  }, JSON.stringify({ id: pageId, data: pageData }));

  console.log('Navigating to overlay...');
  await pPage.goto(overlayUrl, { waitUntil: 'networkidle0' });
  await pPage.waitForFunction('window.__EXPORT_READY__ === true', { timeout: 30000 });

  await new Promise(r => setTimeout(r, 1000));
  
  await pPage.screenshot({ path: 'proof_before.png' });
  console.log('Saved proof_before.png (should have black text)');

  console.log('Modifying DOM to use absolute URLs...');
  await pPage.evaluate(() => {
    const baseUrl = window.location.href.split('#')[0];
    const elementsWithFill = document.querySelectorAll('[fill^="url(#"]');
    elementsWithFill.forEach(el => {
      const id = el.getAttribute('fill').replace('url(#', '').replace(')', '');
      el.setAttribute('fill', `url(${baseUrl}#${id})`);
    });
    
    const elementsWithFilter = document.querySelectorAll('[filter^="url(#"]');
    elementsWithFilter.forEach(el => {
      const id = el.getAttribute('filter').replace('url(#', '').replace(')', '');
      el.setAttribute('filter', `url(${baseUrl}#${id})`);
    });
    
    const elementsWithClip = document.querySelectorAll('[clip-path^="url(#"]');
    elementsWithClip.forEach(el => {
      const id = el.getAttribute('clip-path').replace('url(#', '').replace(')', '');
      el.setAttribute('clip-path', `url(${baseUrl}#${id})`);
    });
  });

  await new Promise(r => setTimeout(r, 1000));
  
  await pPage.screenshot({ path: 'proof_after.png' });
  console.log('Saved proof_after.png (should have gradients and effects!)');
  
  await browser.close();
})();
