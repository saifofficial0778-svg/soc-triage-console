import {chromium} from 'playwright-core';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createApp} from '../../backend/src/app.js';
import {sampleConsole} from './sample-console.mjs';

const fixture = await sampleConsole(createApp);
let browser;
try {
  browser = await chromium.launch({channel:'chrome'});
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(fixture.base);
  await page.getByRole('heading',{name:'Create first analyst'}).waitFor();
  await page.getByLabel('Username').fill('reviewer');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByRole('button',{name:'Create account and sign in'}).click();
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.getByRole('heading',{name:'Analyst sign in'}).waitFor();
  await page.reload();
  await page.getByRole('heading',{name:'Analyst sign in'}).waitFor();
  assert.equal((await (await page.request.get(fixture.base+'/api/setup')).json()).required,false);
  console.log('First-use setup, login and registration lock passed');
} finally {
  await browser?.close();
  await fixture.close();
}
