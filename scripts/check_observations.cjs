// Verify public numbers against measured SQLite snapshots, including offline fallback.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 const errors=[],checks=[];
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1100}});
  page.on('pageerror',e=>errors.push(e.message));
  const requests=[];page.on('request',r=>{if(r.method()==='POST')requests.push(r.url());});
  const snapshot=JSON.parse(fs.readFileSync(path.join(root,'frontend/metrics.json')));
  await page.goto('http://127.0.0.1:8000/frontend/index.html');
  await page.waitForFunction(()=>typeof metrics!=='undefined'&&metrics&&map.getLayer('campuses-line'));
  assert.equal(await page.locator('#acres,#mw,#forecast-panel,#forecast-acres,#stat-mw,#stat-acres').count(),0);
  assert.doesNotMatch(await page.locator('body').innerText(),/37%|85%|Projected Power|Run forecast|Explore the fitted model|Estimated power/);
  checks.push('No prediction controls, power estimates, utility percentages, or supplied campus acreage in the dashboard');
  for(const id of Object.keys(snapshot.facilities)){
   await page.locator('#campus-select').selectOption(id);
   assert.ok(await page.locator('#drawer').isVisible());
   assert.equal(await page.locator('#campus-name').textContent(),snapshot.facilities[id].name);
   for(const year of [2008,2024,2026]){
    await page.locator('#year').evaluate((el,y)=>{el.value=String(y);el.dispatchEvent(new Event('input',{bubbles:true}));},year);
    await page.waitForFunction(year=>document.getElementById('distance-status').textContent.startsWith(`${year}:`)&&document.getElementById('distance-status').textContent.includes('SQLite'),year);
    assert.deepEqual(await page.evaluate(()=>historyChart.data.datasets.map(d=>[...d.data])),['A_core','B_perimeter','C1_rangeland','C2_cropland'].map(z=>snapshot.facilities[id].series[z]));
    assert.deepEqual(await page.evaluate(()=>[...distanceChart.data.datasets[0].data]),snapshot.facilities[id].distance_by_year[String(year)].map(s=>s.mean_surface_temp_c));
    assert.equal(await page.locator('#stat-area').textContent(),`${snapshot.facilities[id].mapped_footprint_area_acres.toFixed(2)} acres`);
    assert.match(await page.locator('#stat-zone').textContent(),new RegExp(String(year)));
   }
  }
  checks.push('All four campuses: history, selected-year metrics, mapped area, and eight measured distance rings match the exported SQLite snapshot');
  assert.deepEqual(requests,[]);
  assert.equal((await page.request.post('http://127.0.0.1:8000/api/forecast',{data:{acreage:75}})).status(),404);
  checks.push('No prediction requests; removed forecast endpoint returns 404');
  const features=(await(await page.request.get('http://127.0.0.1:8000/api/facilities')).json()).features;
  assert.ok(features.every(f=>!('acreage'in f.properties)&&!('estimated_mw'in f.properties)&&!('commission_year'in f.properties)));
  checks.push('Public GeoJSON excludes unsupported acreage, power, and commissioning fields');
  await page.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
  await page.reload();
  await page.waitForFunction(()=>typeof metrics!=='undefined'&&metrics&&map.getLayer('campuses-line'));
  assert.match(await page.locator('#api-status').textContent(),/Saved SQLite measurements/);
  await page.locator('#campus-select').selectOption('msft-columbia');
  assert.deepEqual(await page.evaluate(()=>[...distanceChart.data.datasets[0].data]),snapshot.facilities['msft-columbia'].distance_by_year['2024'].map(s=>s.mean_surface_temp_c));
  checks.push('Offline fallback uses identical measured statistics rather than older thresholds or simulated values');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#close').click();await page.locator('#controls-toggle').click();
  await page.locator('#campus-select').selectOption('vantage-quincy');
  const box=await page.locator('#distance').boundingBox();assert.ok(box.width>0&&box.width<=390);
  checks.push('Phone campus drawer shows the measured distance chart');
  assert.deepEqual(errors,[]);
  const report={date:new Date().toISOString(),checks,pageErrors:errors};
  fs.writeFileSync(path.join(root,'submission/evidence/observations_report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
