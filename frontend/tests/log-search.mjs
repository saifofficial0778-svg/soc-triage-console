import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.goto('http://127.0.0.1:4173');
  for (const width of [1366,360]) {
    await page.setViewportSize({width,height:850});
    await page.locator('.record').filter({hasText:'BF001'}).first().click();
    await page.getByRole('button',{name:'Log search'}).click();
    const search = page.getByRole('button',{name:'Search logs'});
    await search.click();
    await page.locator('.log-summary').waitFor();
    assert.equal(await page.locator('.log-result').count(),6);
    await page.locator('.log-result summary').first().click();
    assert.match(await page.locator('.log-result[open] pre').innerText(),/192\.0\.2\.240/);
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.getByLabel('Scope').selectOption('host');
    await page.getByLabel('Before (min)').fill('60');
    await page.getByLabel('After (min)').fill('60');
    await search.click();
    await page.locator('.log-summary').waitFor();
    assert.equal(await page.locator('.log-result').count(),20);
    assert.equal(await page.locator('.direct').count(),6);
    await page.getByRole('button',{name:'Evidence',exact:true}).click();
    assert.equal(await page.locator('article').count(),6);
    await page.keyboard.press('Escape');
    console.log(width,'px: six evidence lines, 20-result cap and tab switch passed');
  }
  await page.locator('.record').filter({hasText:'PS001'}).first().click();
  await page.getByRole('button',{name:'Log search'}).click();
  assert.equal(await page.getByLabel('Scope').inputValue(),'host');
  await page.getByRole('button',{name:'Search logs'}).click();
  await page.locator('.log-summary').waitFor();
  assert.ok(await page.locator('.context').count()>0);
  console.log('PowerShell host-only context passed');
} finally { await browser.close(); }
