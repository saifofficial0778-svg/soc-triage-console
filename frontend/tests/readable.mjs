import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto('http://127.0.0.1:4173');
  await page.locator('.record').filter({hasText:'BF001'}).filter({hasText:'lab-files'}).first().click();
  await page.getByRole('button',{name:'AI Investigation'}).click();
  const picker=page.getByLabel('Investigation history');
  await page.getByText("View saved trace").waitFor();
  await picker.selectOption(process.argv[2]||'1');
  const steps=page.locator('.iv-step');
  await steps.first().waitFor();
  for (const step of await steps.all()) await step.locator(':scope > summary').click();
  assert.ok(await page.locator('.iv-event').count()>=6);
  assert.ok(await page.locator('.iv-reputation').isVisible());
  assert.ok(await page.locator('[data-tool=past_cases] .iv-body').isVisible());
  assert.equal(await page.locator('pre:visible').count(),0);
  await page.locator('.iv-refs summary').first().click();
  assert.match(await page.locator('.iv-refs pre:visible').innerText(),/sshd/);
  await page.locator('.iv-event summary').first().click();
  await page.locator('.iv-json summary').first().click();
  assert.ok(JSON.parse(await page.locator('.iv-json pre').nth(1).innerText()).events);
  await page.getByText('View saved trace').click();
  assert.equal(await page.locator('.iv-trace .iv-step').count(),3);
  await page.locator('.iv-trace .iv-step > summary').first().click();
  assert.ok(await page.locator('.iv-trace .iv-event').first().isVisible());
  for(const width of [1366,360]){
    await page.setViewportSize({width,height:850});
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  console.log('Saved login investigation, raw evidence, JSON and responsive widths passed');
}finally{await browser.close()}
