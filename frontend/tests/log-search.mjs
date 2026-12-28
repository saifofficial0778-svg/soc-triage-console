import {sampleConsole} from './sample-console.mjs';
import { createLogSearchTool } from '../../backend/src/agent/tools/log-search-tool.js';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
const fixture=await sampleConsole();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(fixture.base);
  const alerts = await (await page.request.get(fixture.base+'/api/alerts')).json();
  const tool = createLogSearchTool(alerts.find(a=>a.rule_id==='BF001').id,fixture.path);
  async function compareTool(args) {
    const result = JSON.parse(await tool.invoke(args));
    const labels = await page.locator('.log-result p').allTextContents();
    assert.deepEqual(labels.map(text=>Number(text.match(/Event #(\d+)/)[1])),result.events.map(e=>e.id));
  }
  for (const width of [1366,360]) {
    await page.setViewportSize({width,height:850});
    await page.locator('.record').filter({hasText:'BF001'}).first().click();
    await page.getByRole('button',{name:'Log search'}).click();
    const search = page.getByRole('button',{name:'Search logs'});
    await search.click();
    await page.locator('.log-summary').waitFor();
    assert.equal(await page.locator('.log-result').count(),6);
    await compareTool({});
    await page.locator('.log-result summary').first().click();
    assert.match(await page.locator('.log-result[open] pre').innerText(),/192\.0\.2\.240/);
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.getByLabel('Scope').selectOption('host');
    await page.getByLabel('Before (min)').fill('60');
    await page.getByLabel('After (min)').fill('60');
    await search.click();
    await page.locator('.log-summary').waitFor();
    assert.equal(await page.locator('.log-result').count(),20);
    await compareTool({scope:'host',minutesBefore:60,minutesAfter:60});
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
} finally { await browser.close(); await fixture.close(); }
