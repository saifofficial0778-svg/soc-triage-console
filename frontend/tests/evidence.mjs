import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(7000);
  const requests=[];
  page.on('request',r=>{if(r.method()==='POST')requests.push(r.url())});
  await page.goto('http://127.0.0.1:4173');
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.locator('.record').filter({hasText:'BF001'}).first().click();
  await page.locator('dialog pre').first().waitFor();
  assert.equal(await button('Check IDs').count(),0);
  await button('AI Investigation').click();
  await button('View saved trace').waitFor();
  assert.equal(await button('Run one step').count(),0);
  const picker=page.getByLabel('Investigation history');
  assert.equal(await picker.inputValue(),await picker.locator('option').first().getAttribute('value'));
  assert.equal(await page.locator('.tool-preview button.primary').count(),1);
  assert.equal(requests.length,0);
  for(const width of [1366,820,390,360]){
    await page.setViewportSize({width,height:850});
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.ok(await button('Re-investigate').isVisible());
  }
  await page.keyboard.press('Escape');
  await page.route('**/runs',route=>route.fulfill({json:[]}));
  await page.locator('.record').filter({hasText:'PS001'}).first().click();
  await button('AI Investigation').click();
  await page.getByText(/Review this alert with/).waitFor();
  assert.equal(await picker.count(),0);
  await page.route('**/tool-loop',async route=>{
    await button('Investigating...').waitFor();
    assert.ok(await button('Investigating...').isDisabled());
    await route.fulfill({status:409,json:{error:'Model busy'}});
  });
  await button('Run investigation').click();
  await page.getByText('Model busy').waitFor();
  assert.ok(await button('Run investigation').isEnabled());
  assert.equal(requests.length,1);
  console.log('Latest result, no automatic inference, empty history, busy and retry passed');
}finally{await browser.close()}
