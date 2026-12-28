import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createProcessTreeTool } from '../../backend/src/agent/tools/process-tree-tool.js';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto('http://127.0.0.1:4173');
  const alerts=await (await page.request.get('http://127.0.0.1:4173/api/alerts')).json();
  const tool=createProcessTreeTool(alerts.find(a=>a.rule_id==='PS001').id);
  for (const width of [1366,360]) {
    await page.setViewportSize({width,height:850});
    await page.locator('.record').filter({hasText:'PS001'}).first().click();
    await page.getByRole('button',{name:'Process tree'}).click();
    const eventId=Number(await page.locator('.tree select').inputValue());
    await page.getByText('Trace process',{exact:true}).click();
    await page.locator('.tree-note').waitFor();
    const tree=JSON.parse(await tool.invoke({eventId}));
    assert.deepEqual(await page.locator('.tree summary strong').allTextContents(),tree.nodes.map(n=>n.name));
    assert.match(await page.locator('.tree-note').innerText(),/PID 800/);
    for(const [i,node] of tree.nodes.entries()){
      await page.locator('.tree summary').nth(i).click();
      assert.equal(await page.locator('.tree pre').nth(i).innerText(),node.raw);
    }
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.keyboard.press('Escape');
    console.log(width,'px: ancestry, missing parent and raw evidence passed');
  }
  await page.locator('.record').filter({hasText:'BF001'}).first().click();
  await page.locator('dialog pre').first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Process tree'}).count(),0);
  console.log('Login-only evidence correctly excluded');
} finally {await browser.close()}
