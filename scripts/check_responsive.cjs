// Run with Playwright on NODE_PATH; uses the installed Chrome browser.
// Optional argument: an existing or new directory for preview screenshots.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const output = process.argv[2];
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.geojson':'application/json','.png':'image/png'};
const server = http.createServer((req,res) => {
  const file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if (!['frontend','data'].includes(path.relative(root,file).split(path.sep)[0])) return res.writeHead(403).end();
  fs.readFile(file,(error,data) => {
    if(error) return res.writeHead(404).end();
    res.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});
(async () => {
  let browser;
  try {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    browser = await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1});
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/frontend/index.html`);
    await page.waitForFunction(() => typeof metrics !== 'undefined' && metrics && map.getLayer('campuses-line'));
    if(output) fs.mkdirSync(output,{recursive:true});
    const screenshot = async name => {
      if(output) {
        await page.waitForTimeout(1000);
        await page.screenshot({path:path.join(output,name)});
      }
    };
    for(const [width,height] of [[390,844],[320,568],[844,390],[768,1024]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(() => map.getCanvas().clientWidth === window.innerWidth);
      assert.equal(await page.evaluate(() => innerWidth),width,'Viewport meta must use device width');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),'No horizontal page overflow');
      assert.ok(await page.locator('#controls').evaluate(el => el.inert));
      if(width === 390) await screenshot('phone-map.png');
      if(width === 390) assert.ok(await page.evaluate(() => campusesCache.features.every(feature => {
        const point = map.project(centroid(feature));
        return point.x >= 0 && point.x <= innerWidth && point.y >= 0 && point.y <= map.getContainer().clientHeight;
      })),'Initial phone map must include all four campus markers');
      await page.locator('#controls-toggle').tap();
      assert.equal(await page.locator('#controls-toggle').getAttribute('aria-expanded'),'true');
      const box = await page.locator('#controls').boundingBox();
      assert.ok(box.y > 56 && box.x >= 0 && box.width <= width,'Sheet must leave the map and header visible');
      const info = page.getByRole('button',{name:'About Temperature classes',exact:true});
      await info.tap();
      await page.waitForFunction(() => document.querySelector('.info-bubble:popover-open'));
      await page.waitForFunction(() => document.querySelector('[popovertarget="info-bubble-0"]').getAttribute('aria-expanded') === 'true');
      const bubble = await page.locator('.info-bubble:popover-open').boundingBox();
      assert.ok(bubble.x >= 0 && bubble.y >= 0 && bubble.x + bubble.width <= width && bubble.y + bubble.height <= height,`Bubble fits ${width} × ${height}: ${JSON.stringify(bubble)}`);
      await page.keyboard.press('Escape');
      await page.locator('#jump-2026').tap();
      assert.equal(await page.locator('#year').inputValue(),'2026');
      assert.equal(await page.locator('#year-label').textContent(),'2026');
      if(width === 390) await screenshot('phone-controls.png');
      await page.locator('#campus-select').selectOption('vantage-quincy');
      assert.ok(await page.locator('#controls').evaluate(el => el.inert));
      assert.equal(await page.locator('#campus-name').textContent(),'Vantage Quincy');
      const chart = await page.locator('#history').boundingBox();
      assert.ok(chart.width > 0 && chart.width <= width);
      if(width === 390) await screenshot('phone-campus.png');
      await page.locator('#close').tap();
      await page.locator('#charts-toggle').tap();
      assert.ok(!(await page.locator('#pud').evaluate(el => el.inert)));
      await page.locator('#close-charts').tap();
      await page.locator('#controls-toggle').tap();
      await page.locator('#acres').scrollIntoViewIfNeeded();
      const range = await page.locator('#acres').boundingBox();
      await page.touchscreen.tap(range.x + range.width * .75,range.y + range.height / 2);
      assert.ok(Number(await page.locator('#acres').inputValue()) > 75,'Touch slider must update');
      assert.ok(await page.locator('#forecast-panel').evaluate(el => el.classList.contains('open')));
      await page.locator('#close-controls').tap();
      console.log(`PASS ${width} × ${height}: controls, info bubble, year, campus, charts, touch slider`);
    }
    for(const [width,height] of [[1024,768],[1600,1100]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(() => !document.getElementById('controls').inert);
      assert.ok(!(await page.locator('#controls-toggle').isVisible()));
      await page.locator('#campus-select').selectOption('msft-columbia');
      assert.ok(!(await page.locator('#drawer').evaluate(el => el.inert)));
      await page.locator('#close').click();
      console.log(`PASS ${width} × ${height}: desktop controls and campus drawer`);
    }
    assert.deepEqual(errors,[],'No browser page errors');
  } finally {
    if(browser) await browser.close();
    server.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
