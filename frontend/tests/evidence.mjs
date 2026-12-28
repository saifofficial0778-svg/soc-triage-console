import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto('http://127.0.0.1:4173');
  for(const width of [1366,360]){
    await page.setViewportSize({width,height:850});
    await page.locator('.record').filter({hasText:'BF001'}).first().click();
    await page.locator('.log-tabs').getByText('Check IDs').click();
    const field=page.getByLabel('Proposed event IDs');
    const submit=page.locator('.echeck .primary');
    const first=(await field.inputValue()).split(',')[0];
    await submit.click();
    await page.getByText('6 accepted · 0 rejected').waitFor();
    await field.fill([first,first,1,999999,'abc'].join(','));
    await submit.click();
    await page.getByText('1 accepted · 4 rejected').waitFor();
    assert.equal(await page.locator('.reject').count(),4);
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await field.fill('999999');
    await submit.click();
    await page.locator('.unsupported').waitFor();
    await page.keyboard.press('Escape');
    console.log(width,'px: accepted, mixed and untriaged scenarios passed');
  }
}finally{await browser.close()}
