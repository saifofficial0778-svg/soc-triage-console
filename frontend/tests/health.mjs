import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { sampleConsole } from './sample-console.mjs';

const fixture=await sampleConsole();
let browser;
try {
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(fixture.base);
  await page.getByRole('link',{name:'Health'}).click();
  await page.getByText('Import completed').waitFor();
  await page.getByText('Investigation queue').waitFor();
  assert.equal(await page.getByText('20,000',{exact:true}).count(),2);
  const response=page.waitForResponse(r=>r.url().endsWith('/api/health/system'));
  await page.getByRole('button',{name:'Check now'}).click();
  assert.equal((await response).status(),200);
  for (const width of [1280,980,780,690,360]) {
    await page.setViewportSize({width,height:800});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
  }
  await page.getByRole('link',{name:'Overview'}).click();
  await page.locator('.record').first().waitFor();
  console.log('Health navigation, sample counts, refresh and layout passed');
} finally { await browser?.close(); await fixture.close(); }
