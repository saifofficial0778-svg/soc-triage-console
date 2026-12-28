import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createIpReputationTool } from '../../backend/src/agent/tools/ip-reputation-tool.js';

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto('http://127.0.0.1:4173');
  const alerts = await (await page.request.get('http://127.0.0.1:4173/api/alerts')).json();
  const id = alerts.find(a=>a.rule_id==='BF001').id;
  const tool = createIpReputationTool(id);
  for (const width of [1366,360]) {
    await page.setViewportSize({width,height:850});
    await page.locator('.record').filter({hasText:'BF001'}).first().click();
    await page.getByRole('button',{name:'IP reputation'}).click();
    const ip = await page.locator('.rep select').inputValue();
    assert.equal(ip,'192.0.2.240');
    await page.getByText('Check reputation',{exact:true}).click();
    const result = JSON.parse(await tool.invoke({ip}));
    assert.equal(result.reputation,'suspicious');
    const text = await page.locator('.rep-result').innerText();
    assert.ok(text.includes('Suspicious') && text.includes(result.reason));
    assert.ok(text.includes(result.evidence.file));
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.keyboard.press('Escape');
    console.log(width,'px: reputation matched LangChain result');
  }
  await page.locator('.record').filter({hasText:'ADM001'}).first().click();
  await page.getByRole('button',{name:'IP reputation'}).click();
  await page.getByText('No source IP in this alert').waitFor();
  assert.equal(await page.locator('.rep select').count(),0);
  console.log('No-IP case passed');
} finally {await browser.close()}
