import {chromium} from 'playwright-core';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.route('**/demo/run',route=>route.fulfill({json:{
    verdict:'uncertain',confidence:0.7,summary:'Review required.',
    evidence:[{id:1,file:'sample.log',line:1}],steps:[{tool:'log_search',ms:10}]
  }}));
  await page.goto('http://127.0.0.1:4180');
  await page.locator('#evidence article').first().waitFor();
  assert.equal(await page.locator('#alert option').count(),3);
  for(const [provider,width] of [['openrouter',1280],['nvidia',360]]) {
    await page.setViewportSize({width,height:800});
    await page.locator('#provider').selectOption(provider);
    await page.locator('#model').fill('test/fixture');
    await page.locator('#key').fill(randomUUID());
    await page.getByRole('button',{name:'Run investigation'}).click();
    await page.getByText('Verified citations').waitFor();
    assert.equal(await page.locator('#key').inputValue(),'');
    assert.ok(await page.evaluate(()=>!localStorage.length && !sessionStorage.length && document.documentElement.scrollWidth<=innerWidth));
  }
  console.log('Both providers, evidence, key clearing and mobile layout passed');
} finally {await browser.close();}
