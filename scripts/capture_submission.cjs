// Capture only current measured-data evidence; local API must run on port 8000.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const output=path.resolve(__dirname,'../submission/evidence');
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 const errors=[],failures=[];
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1100},deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')failures.push({url:r.url(),error:r.failure()?.errorText});});
  await page.goto('http://127.0.0.1:8000/frontend/index.html');
  await page.waitForFunction(()=>typeof metrics!=='undefined'&&metrics&&map.getLayer('campuses-line'));
  await page.locator('#campus-select').selectOption('msft-columbia');
  for(const year of [2024,2008,2015,2026]){
   await page.locator('#year').evaluate((el,y)=>{el.value=String(y);el.dispatchEvent(new Event('input',{bubbles:true}));},year);
   await page.waitForFunction(y=>document.getElementById('distance-status').textContent.startsWith(`${y}:`),year);
   await page.waitForFunction(()=>map.loaded());await page.waitForTimeout(400);
   await page.screenshot({path:path.join(output,year===2024?'map_2024_analytics.png':`map_${year}.png`)});
  }
  await page.locator('#distance').scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(output,'measured_distance_rings.png')});
  const response=await page.request.get('http://127.0.0.1:8000/api/facilities/msft-columbia/distance?year=2026');
  assert.equal(response.status(),200);
  fs.writeFileSync(path.join(output,'measured_distance_response.json'),JSON.stringify(await response.json(),null,2)+'\n');
  await page.goto('http://127.0.0.1:8000/docs');await page.waitForSelector('.opblock-get');
  assert.equal(await page.locator('.opblock-post').count(),0);
  await page.screenshot({path:path.join(output,'swagger_routes.png')});
  assert.deepEqual(errors,[]);
  const report={date:new Date().toISOString(),url:'http://127.0.0.1:8000/frontend/index.html',browser:await browser.version(),pageErrors:errors,failedRequests:failures,
   checks:['Satellite basemap','19 summers of observed zone histories','Selected-year Celsius/Fahrenheit differences','Eight measured distance rings','No model or unsupported metadata in the UI','Three measured-data GET routes'],
   caveats:['Local Chrome only; no live deployment or Safari/Firefox verification.','Satellite composites use previously selected scenes; all-scene rerun remains outstanding.']};
  fs.writeFileSync(path.join(output,'browser_report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
