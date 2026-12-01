// Capture the existing UI without changing its source or substituting map data.
// Usage: NODE_PATH=/path/to/node_modules node scripts/capture_portfolio_screenshots.cjs
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'portfolio-artifacts');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.geojson':'application/json', '.png':'image/png' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(root, '.' + pathname);
  if (!file.startsWith(root + path.sep) || !['frontend','data'].includes(path.relative(root, file).split(path.sep)[0])) {
    res.writeHead(403).end(); return;
  }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});

(async () => {
  let browser;
  const errors = [];
  const requests = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({ executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless:true });
    const page = await browser.newPage({ viewport:{width:1600,height:1100}, deviceScaleFactor:1.5 });
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => requests.push({url:request.url(), error:request.failure()?.errorText}));
    const url = `http://127.0.0.1:${server.address().port}/frontend/index.html`;
    await page.goto(url, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => typeof metrics !== 'undefined' && metrics && map.getLayer('campuses-line'), {timeout:60000});
    await page.waitForFunction(() => map.areTilesLoaded(), {timeout:60000});
    const shot = async name => {
      await page.waitForTimeout(1200);
      await page.screenshot({path:path.join(output,name), fullPage:false});
      console.log(name);
    };
    const info = page.getByRole('button', {name:'About Temperature classes', exact:true});
    await info.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.info-bubble:popover-open'));
    await page.waitForFunction(() => document.querySelector('[popovertarget="info-bubble-0"]').getAttribute('aria-expanded') === 'true');
    assert.equal(await info.getAttribute('aria-expanded'), 'true');
    await shot('4B-info-bubble.png');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.info-bubble:popover-open').count(), 0);
    await info.click();
    await page.mouse.click(900,80);
    assert.equal(await page.locator('.info-bubble:popover-open').count(), 0);
    const styles = await page.evaluate(() => ({
      textColor:getComputedStyle(document.querySelector('.fine')).color,
      textSize:parseFloat(getComputedStyle(document.querySelector('.fine')).fontSize),
      chartColor:Chart.defaults.color,
      chartFontSize:Chart.defaults.font.size,
    }));
    assert.equal(styles.textColor,'rgb(255, 255, 255)');
    assert.ok(Math.abs(styles.textSize - (12 + 4/3)) < .01);
    assert.equal(styles.chartColor,'#fff');
    assert.equal(styles.chartFontSize,12 + 4/3);
    // Exercise touch activation in a tablet-sized viewport as well.
    const tablet = await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
    await tablet.goto(url,{waitUntil:'domcontentloaded'});
    const tabletInfo = tablet.getByRole('button',{name:'About Temperature classes',exact:true});
    await tabletInfo.tap();
    await tablet.waitForFunction(() => document.querySelector('.info-bubble:popover-open'));
    const bounds = await tablet.locator('.info-bubble:popover-open').boundingBox();
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 1024 && bounds.y + bounds.height <= 768);
    await tablet.close();
    await page.evaluate(() => {
      ['show-a','show-b'].forEach(id => {document.getElementById(id).checked = true; document.getElementById(id).dispatchEvent(new Event('change'));});
      openCampus(campusesCache.features.find(f => f.properties.id === 'vantage-quincy'));
    });
    await shot('4B-map-2024-campus-drawer.png');
    for (const year of [2015,2026]) {
      await page.evaluate(year => {yearInput.value=String(year); applyHeat();},year);
      await page.waitForFunction(() => map.areTilesLoaded(), {timeout:30000});
      await shot(`4B-map-${year}.png`);
    }
    await page.evaluate(() => {yearInput.value='2024';applyHeat();showForecast();document.getElementById('controls').scrollTop=9999;});
    await shot('4B-simulator-75-acres-placeholder.png');
    await page.evaluate(() => {acresInput.value='150';acresInput.dispatchEvent(new Event('input'));});
    await shot('4B-simulator-150-acres-placeholder.png');
    fs.writeFileSync(path.join(output,'4B-browser-capture.json'),JSON.stringify({
      page:'Locally served frontend/index.html', browser:await browser.version(), viewport:{width:1600,height:1100},deviceScaleFactor:1.5,
      caveats:['Local UI capture; live deployment not verified.','Forecast is the existing untrained placeholder.','Separate year views; no swipe control is implemented.'],pageErrors:errors,failedRequests:requests,
      readabilityChecks:{...styles,keyboardActivation:true,escapeDismissal:true,outsideClickDismissal:true,tabletTouchActivation:true,tabletBubbleInsideViewport:true}
    },null,2));
    if(errors.length) throw new Error('Browser page errors: '+errors.join('; '));
  } finally {
    if(browser) await browser.close();
    server.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
