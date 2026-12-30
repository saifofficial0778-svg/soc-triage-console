import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createApp } from '../../backend/tests/fixtures/app.js';
import { migrate } from '../../backend/src/migrate.js';
import { seedHistory } from '../../backend/tests/fixtures/history.js';
import { createPastCasesTool } from '../../backend/src/agent/tools/past-cases-tool.js';

const express=createRequire(new URL('../../backend/package.json',import.meta.url))('express');
const dir=mkdtempSync(join(import.meta.dirname,'test-cases-'));
const path=join(dir,'test.sqlite');
const db=new DatabaseSync(path);
let browser,server;
try {
  migrate(db);
  seedHistory(db);
  const app=createApp(db);
  app.use(express.static(join(import.meta.dirname,'../dist')));
  server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const tool=createPastCasesTool(10,path);
  for(const width of [1366,360]){
    await page.setViewportSize({width,height:850});
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('.record').first().click();
    await page.getByRole('button',{name:'Past cases'}).click();
    for(const limit of [5,1]){
      await page.getByLabel('Maximum results').selectOption(String(limit));
      await page.getByText('Find past cases',{exact:true}).click();
      await page.locator('.history-search article').first().waitFor();
      const result=JSON.parse(await tool.invoke({limit}));
      assert.deepEqual(await page.locator('article .spread strong').allTextContents(),result.cases.map(c=>'Case #'+c.caseId));
      assert.equal(await page.locator('.decision').first().innerText(),result.cases[0].reason);
      assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    }
    await page.keyboard.press('Escape');
    await page.locator('.record').last().click();
    await page.getByRole('button',{name:'Past cases'}).click();
    await page.getByText('Find past cases',{exact:true}).click();
    await page.getByText('No earlier reviews found').waitFor();
    console.log(width,'px: ranking, limits, reason, LangChain parity and empty view passed');
  }
} finally {
  await browser?.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
