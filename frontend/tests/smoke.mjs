import {sampleConsole} from './sample-console.mjs';
import { chromium } from "playwright-core";
import assert from "node:assert/strict";


const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
const fixture=await sampleConsole();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(fixture.base);
  await page.waitForSelector(".record");
  for (const width of [1366, 820, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    assert.ok(
      await page
        .locator(".queue")
        .evaluate((q) => q.scrollWidth <= q.clientWidth),
    );
  }
  await page.fill("input[type=search]", "BF001");
  await page.locator(".record").first().click();
  await page.waitForSelector("pre");
  assert.equal(await page.locator("pre").count(), 6);
  await page.keyboard.press("Escape");
  await page.click('a[href="#events"]');
  await page.fill("input[type=search]", "192.0.2.240");
  await page.waitForFunction(
    () => document.querySelectorAll(".record").length === 6,
  );
  await page.click(".primary");
  await page.setInputFiles("input[type=file]", {
    name: "invalid.log",
    mimeType: "text/plain",
    buffer: Buffer.from("bad"),
  });
  await page.getByText("Upload logs", { exact: true }).click();
  await page.waitForSelector("[role=alert]");
  await page.keyboard.press("Escape");
  console.log(
    "Dashboard, evidence, search, upload validation and responsive checks passed",
  );
} finally {
  await browser.close(); await fixture.close();
}
