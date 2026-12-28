import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4173');
  await page.locator('.record').filter({hasText:'BF001'}).first().click();
  await page.getByRole('button',{name:'AI preview'}).click();
  const pending=page.waitForResponse(r=>r.url().endsWith('/tool-loop'),{timeout:135000});
  await page.getByText('Run investigation').click();
  const response=await pending;
  const data=await response.json();
  assert.ok(response.ok(),data.error);
  console.log(data.steps.map(s=>s.name),data.stop,data.durationMs);
  assert.ok(data.steps.length && data.steps.length<=6);
  await page.locator('.tool-preview summary').first().click();
  assert.equal(await page.locator('.tool-preview summary').count(),data.steps.length);
  assert.deepEqual(JSON.parse(await page.locator('.tool-preview details').first().locator('pre').last().innerText()),data.steps[0].result);
  for(const width of [1366,360]){
    await page.setViewportSize({width,height:850});
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  assert.ok(data.steps.every(s=>Number.isFinite(s.durationMs)));
  // Simulate a timeout after one good result without changing the live model.
  await page.route('**/tool-loop',route=>route.fulfill({json:{
    ...data,stop:'tool_timeout',failedTool:'past_cases',steps:data.steps.slice(0,1)
  }}));
  await page.getByText('Run investigation').click();
  await page.getByText(/Tool exceeded three seconds/).waitFor({timeout:5000});
  assert.match(await page.locator('.tool-preview summary').innerText(),/ms/);
  assert.ok(await page.getByText('Stopped at past_cases').isVisible());
  assert.ok(await page.getByText('Run investigation').isEnabled());
  console.log('Timeout UI passed');
}finally{await browser.close()}
