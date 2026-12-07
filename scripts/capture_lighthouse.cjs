// Render the saved local Lighthouse HTML report as submission evidence.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const output = path.resolve(__dirname,'../submission/evidence');
  const browser = await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1400,height:1000}});
    await page.goto(pathToFileURL(path.join(output,'lighthouse.report.html')).href);
    await page.waitForSelector('.lh-gauge__percentage');
    await page.screenshot({path:path.join(output,'lighthouse_score.png')});
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
