import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {sampleConsole} from "./sample-console.mjs";

const fixture=await sampleConsole();
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:360,height:800}});
  page.setDefaultTimeout(6000);
  await page.goto(fixture.base);
  await page.locator(".record").first().waitFor();
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  await click("Daily report");
  const day=await page.getByLabel("Detection date (UTC)").inputValue();
  const [preview]=await Promise.all([page.context().waitForEvent("page",{timeout:6000}),click("Preview report")]);
  await preview.locator("tbody tr").first().waitFor({timeout:5000});
  assert.ok(preview.url().includes(day));
  const [file]=await Promise.all([page.waitForEvent("download"),click("Download HTML")]);
  assert.equal(file.suggestedFilename(),"sentra-"+day+".html");
  assert.equal(await file.failure(),null);
  console.log("Report preview and HTML download passed");
} finally {await browser?.close();await fixture.close();}
