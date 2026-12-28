import {sampleConsole} from './sample-console.mjs';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
const fixture=await sampleConsole();
try {
  // Simulate a legacy alert created before automatic processing was enabled.
  fixture.db.exec('DELETE FROM investigation_queue');
  const page=await browser.newPage();
  await page.goto(fixture.base);
  await page.locator('.record').filter({hasText:'BF001'}).first().click();
  await page.getByRole('button',{name:'AI Investigation'}).click();
  const pending=page.waitForResponse(r=>r.url().endsWith('/tool-loop'),{timeout:135000});
  await page.getByRole('button',{name:/^(Run investigation|Re-investigate)$/}).click();
  const response=await pending;
  const data=await response.json();
  assert.ok(response.ok(),data.error);
  console.log(data.steps.map(s=>s.name),data.stop,data.durationMs);
  assert.ok(data.runId);
  await page.getByText('View saved trace').waitFor();
  await page.reload();
  await page.locator('.record').filter({hasText:'BF001'}).first().click();
  await page.getByRole('button',{name:'AI Investigation'}).click();
  await page.getByLabel('Investigation history').selectOption(String(data.runId));
  await page.getByText('View saved trace').click();
  assert.ok(await page.locator('.tool-preview ol li').count()>=5);
  await page.getByText('Hide trace').click();
  console.log('Reloaded run',data.runId);
  const assessment=page.getByLabel('AI assessment');
  await assessment.waitFor({timeout:5000});
  console.log(data.assessment.status,data.assessment.reason,data.assessment.verdict,data.assessment.evidence_event_ids);
  assert.equal(data.assessment.status,'suggested');
  assert.ok(data.assessment.evidence_event_ids.length);
  assert.equal(await assessment.locator('li').count(),data.assessment.evidence_event_ids.length);
  assert.ok(data.steps.length && data.steps.length<=6);
  await page.locator('.iv-step > summary').first().click();
  assert.equal(await page.locator('.iv-step > summary').count(),data.steps.length);
  await page.locator('.iv-step .iv-json summary').first().click();
  assert.deepEqual(JSON.parse(await page.locator('.iv-step .iv-json').first().locator('pre').last().innerText()),data.steps[0].result);
  for(const width of [1366,360]){
    await page.setViewportSize({width,height:850});
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  assert.ok(data.steps.every(s=>Number.isFinite(s.durationMs)));
  // Simulate a timeout after one good result without changing the live model.
  await page.route('**/tool-loop',route=>route.fulfill({json:{
    ...data,runId:null,assessment:{status:'untriaged',reason:'incomplete',rejected:[]},stop:'tool_timeout',failedTool:'past_cases',steps:data.steps.slice(0,1)
  }}));
  await page.getByRole('button',{name:/^(Run investigation|Re-investigate)$/}).click();
  await page.getByText(/Tool exceeded three seconds/).waitFor({timeout:5000});
  assert.match(await page.locator('.iv-step > summary').innerText(),/ms/);
  assert.ok(await page.getByText('Stopped at Past cases').isVisible());
  assert.ok(await page.getByRole('button',{name:/^(Run investigation|Re-investigate)$/}).isEnabled());
  assert.match(await assessment.innerText(),/Untriaged/);
  console.log('Timeout UI passed');
}finally{await browser.close();await fixture.close()}
