/** Verify the production preview as well as dev: BASE_URL=http://localhost:4173/. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL || "http://localhost:5173/";
const faq = JSON.parse(readFileSync(new URL("../src/faq.json", import.meta.url), "utf8"));
const norm = (text) => text.replace(/\s+/g, " ").trim().toLowerCase();
async function launch() {
  for (const channel of ["msedge", "chrome"]) {
    try { return await chromium.launch({ channel, headless: true }); } catch { /* next */ }
  }
  return chromium.launch({ headless: true });
}

const browser = await launch();
try {
  const on = await browser.newPage();
  await on.goto(BASE, { waitUntil: "networkidle" });
  await on.waitForSelector(".board .piece");
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const off = await ctx.newPage();
  await off.goto(BASE, { waitUntil: "domcontentloaded" });

  for (const [label, page] of [["JS on", on], ["JS off", off]]) {
    assert.equal(await page.locator("h1").count(), 1, label + ": one h1");
    assert.equal(await page.locator(".faq").count(), 1, label + ": one FAQ section");
    assert.equal(await page.locator(".faq h2").count(), faq.length, label + ": all FAQ headings");
    for (const item of faq) {
      assert.equal(await page.locator(`#${item.id}`).textContent(), item.question);
      assert.equal(await page.locator(`section[aria-labelledby="${item.id}"] p`).textContent(), item.answer);
    }
    const data = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    assert.deepEqual(data["@graph"].find(x => x["@type"] === "FAQPage").mainEntity.map(x => ({
      question: x.name, answer: x.acceptedAnswer.text,
    })), faq.map(({ question, answer }) => ({ question, answer })));
    assert.equal(await page.locator('link[rel="canonical"]').count(), 1);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://brilliancychess.com/");
    console.log(label + ": FAQ, schema, heading and canonical checks passed");
  }
  for (const selector of ["h1", ".hero-eyebrow"]) {
    assert.equal(norm(await on.locator(selector).innerText()), norm(await off.locator(selector).innerText()));
  }
  for (const term of ["chess.com", "lichess", "brilliant moves", "sound sacrifices", "chess engine"]) {
    assert.ok(norm(await on.locator("body").innerText()).includes(term));
    assert.ok(norm(await off.locator("#root").innerText()).includes(term));
  }
  console.log("STATIC OK: visible and non-JavaScript content agree");
} finally {
  await browser.close();
}
