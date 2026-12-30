import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sampleConsole } from "./sample-console.mjs";

import { randomBytes } from "node:crypto";
import { createApp } from "../../backend/src/app.js";
import { addAnalyst } from "../../backend/src/auth.js";

const fixture = await sampleConsole(createApp);
const password = randomBytes(24).toString("hex");
let browser;
try {
  await addAnalyst(fixture.db,"test-analyst",password);
  fixture.db.exec(`
    INSERT INTO cases(id,alert_id,created_at_ms,status,ai_verdict,confidence)
    SELECT 42,id,detected_at_ms,'in_review','true_positive',0.91 FROM alerts WHERE rule_id='BF001';
    INSERT INTO case_history(case_id,action,occurred_at_ms) SELECT id,'created',created_at_ms FROM cases;
    INSERT INTO agent_runs(id,case_id,model,status,started_at_ms,finished_at_ms)
    SELECT 7,id,'test','completed',created_at_ms,created_at_ms+10 FROM cases;
    INSERT INTO agent_trace_steps(run_id,step_no,kind,occurred_at_ms,content)
    SELECT 7,1,'verdict',finished_at_ms,'{"assessment":{"summary":"Synthetic review","confidence":0.91,"verdict":"true_positive"}}' FROM agent_runs;
    INSERT INTO cases(id,alert_id,created_at_ms) SELECT 43,id,detected_at_ms FROM alerts WHERE rule_id='PS001';
  `);
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const requests = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" || r.url().includes("/runs/"))
      requests.push(r.url());
  });
  await page.goto(fixture.base);
  await page.getByLabel("Username").fill("test-analyst");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button",{name:"Sign in"}).click();
  await page.locator(".record").first().waitFor();
  requests.length = 0;
  const open = (rule) =>
    page.locator(".record").filter({ hasText: rule }).first().click();
  await open("BF001");
  const view = page.locator(".case-view");
  await view.getByText("Synthetic review").waitFor();
  assert.match(await view.innerText(), /91% confidence/);
  await view.locator(".case-line pre").first().waitFor();
  await view.getByText("Created · System").last().waitFor();
  assert.equal(requests.length, 0);
  await view.getByText(/Run #7 · test/).click();
  await view.getByText("View raw JSON").waitFor();
  assert.equal(requests.length, 1);
  for (const width of [1366, 390, 360]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
  }
  await page.keyboard.press("Escape");
  await open("PS001");
  await view.getByText("No suggestion available").waitFor();
  await view.locator(".case-line pre").first().waitFor();
  assert.equal(requests.length, 1);
  const click = (name) =>
    view.getByRole("button", { name, exact: true }).click();
  await click("Record decision");
  await view.getByLabel("Analyst verdict").selectOption("uncertain");
  await view.getByLabel("Decision reason").fill("Missing context");
  await click("Confirm decision");
  await view.getByText(/Uncertain by test-analyst/).waitFor();
  await page.keyboard.press("Escape");
  await open("BF001");
  await click("Accept");
  await click("Cancel");
  await click("Override");
  await view.getByLabel("Analyst verdict").selectOption("false_positive");
  assert.ok(
    await view.getByRole("button", { name: "Confirm decision" }).isDisabled(),
  );
  await view.getByLabel("Decision reason").fill("Verified maintenance");
  await click("Confirm decision");
  await view.getByText(/False positive by test-analyst/).waitFor();
  await page.locator(".record").filter({hasText:"BF001"}).getByText("Reviewed").waitFor();
  await page.reload();
  await open("BF001");
  await view
    .getByText(/Overridden · test-analyst/)
    .last()
    .waitFor();
  assert.equal(await view.getByRole("button", { name: "Override" }).count(), 0);
  await click("Assign");
  await view.getByLabel("Assign to").selectOption({ index: 1 });
  await click("Save assignment");
  await view
    .getByText(/Assigned · test-analyst/)
    .last()
    .waitFor();
  await click("Comment");
  await view.getByLabel("Case comment").fill("Reviewed source event");
  await click("Add comment");
  await view.getByText("Reviewed source event").waitFor();
  await click("Close case");
  assert.ok(
    await view.getByRole("button", { name: "Confirm closure" }).isDisabled(),
  );
  await view.getByLabel("Closing reason").fill("Review finished");
  await click("Confirm closure");
  await view.getByText(/Closing reason · Review finished/).waitFor();
  await page.locator(".record").filter({hasText:"BF001"}).getByText("Closed").waitFor();
  await page.reload();
  await open("BF001");
  await view
    .getByText(/Closed · test-analyst/)
    .last()
    .waitFor();
  await view.getByText("Reviewed source event").waitFor();
  assert.equal(await view.locator(".decision-actions").count(), 0);
  await page.keyboard.press("Escape");
  const day = new Date(fixture.db.prepare("SELECT detected_at_ms FROM alerts WHERE rule_id='BF001'").get().detected_at_ms).toISOString().slice(0,10);
  await page.getByRole("button",{name:"Daily report"}).click();
  await page.getByLabel("Detection date (UTC)").fill(day);
  const [preview] = await Promise.all([page.context().waitForEvent("page",{timeout:6000}),page.getByRole("button",{name:"Preview report"}).click()]);
  const row = preview.locator("tbody tr").filter({hasText:"#42"});
  await row.waitFor({timeout:5000});
  assert.match(await row.innerText(),/Closed.*True positive.*False positive/s);
  await preview.close();
  await page.keyboard.press("Escape");
  await page.route("**/api/cases/43",async route=>{
    const response=await route.fetch();
    const json=await response.json();
    delete json.assignees;
    await route.fulfill({response,json});
  });
  await open("PS001");
  await view.getByText(/Case editing unavailable/).waitFor();
  await view.locator(".case-line pre").first().waitFor();
  assert.equal(await view.locator(".decision-actions").count(),0);
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Sign out"}).click();
  await page.getByLabel("Username").waitFor();
  assert.equal((await page.request.get(fixture.base+"/api/alerts")).status(),401);
  console.log("Analyst login, reload and logout passed");
  console.log("Dashboard status and closed report passed");
  console.log("Assignment, comment and closure passed");
  console.log("Manual decision, cancel, override and audit persistence passed");
  console.log(
    "Case overview, evidence, audit, on-demand trace, responsive layout and fallback passed",
  );
} finally {
  await browser?.close();
  await fixture.close();
}
