import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4173');
  await page.locator('.record').filter({hasText:'PS001'}).first().click();
  await page.getByRole('button',{name:'AI preview'}).click();
  const pending=page.waitForResponse(r=>r.url().endsWith('/tool-preview'),{timeout:130000});
  await page.getByText('Run one step').click();
  const response=await pending;
  const data=await response.json();
  assert.ok(response.ok(),data.error);
  assert.ok(data.available.includes(data.name));
  assert.equal(data.alertId,data.result.alertId);
  assert.equal(await page.locator('.tool-preview h2').innerText(),data.name.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()));
  await page.getByText('View raw JSON').click();
  assert.deepEqual(JSON.parse(await page.locator('.iv-json pre').last().innerText()),data.result);
  for(const width of [1366,360]){
    await page.setViewportSize({width,height:850});
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  console.log(data.name,data.args,data.durationMs,data.usage?.total_tokens,data.result.nodes?.map(n=>n.name));
}finally{await browser.close()}
