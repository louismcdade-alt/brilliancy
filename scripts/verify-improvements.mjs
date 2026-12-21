import assert from "node:assert/strict";
import { chromium } from "playwright";
let browser;
for (const channel of ["msedge", "chrome", undefined]) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch {}
}
const page = await browser.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const requests = [];
const USER = "testplayer";
const ARCHIVE = `https://api.chess.com/pub/player/${USER}/games/2023/11`;
const game = { url: "https://www.chess.com/game/live/101", uuid: "uuid-101", pgn: "1. e4 e5 2. Bc4 d6 3. Nf3 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#", rules: "chess", time_class: "daily", time_control: "-", rated: true, end_time: 1700000000, white: { username: USER, rating: 1500, result: "win" }, black: { username: "opponent", rating: 1500, result: "checkmated" } };
await page.route("**/api.chess.com/pub/**", route => {
  const url = route.request().url(); requests.push(url);
  const body = url.endsWith("/games/archives") ? { archives: [ARCHIVE] } : url === ARCHIVE ? { games: [game] } : url.endsWith("/stats") ? {} : { username: USER };
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
});
try {
  await page.goto(process.env.BASE_URL || "http://localhost:5173/");
  assert.equal(await page.evaluate(() => localStorage.getItem("brilliancy.saved.v1")), null);
  await page.setViewportSize({ width: 375, height: 812 });
  for (const link of [game.url, "https://lichess.org/abcdefgh/white"]) {
    await page.getByRole("button", { name: "Username", exact: true }).click();
    await page.getByRole("textbox", { name: /username$/i }).fill(link);
    await page.getByRole("button", { name: "Reveal", exact: true }).click();
    assert.equal(await page.getByLabel("Game link", { exact: true }).inputValue(), link);
    assert.equal(await page.getByLabel("Whose moves should we analyse?").inputValue(), "");
    assert.equal(await page.getByLabel("Whose moves should we analyse?").evaluate(el => el === document.activeElement), true);
  }
  assert.equal(requests.length, 0, "game links must not request a username profile");
  console.log("PASS misplaced game links recover without profile requests");
  await page.getByRole("button", { name: "Try an instant example", exact: true }).click();
  await page.getByRole("region", { name: "Brilliant move demo" }).waitFor();
  assert.equal(await page.locator("#instant-example").evaluate(el => el === document.activeElement), true);
  assert.ok(await page.locator(".demo-controls").evaluate(el => {
    const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight;
  }), "demo controls are brought into view on mobile");
  for (let i=0;i<4;i++) await page.getByRole("button", { name: "Next move", exact: true }).click();
  assert.match(await page.locator(".demo-note").innerText(), /checkmate/);
  assert.equal(requests.length, 0);
  console.log("PASS instant demo reaches checkmate without API requests");
  await page.getByRole("checkbox", { name: "Save completed analyses on this device" }).check();
  await page.getByRole("button", { name: "Game link", exact: true }).click();
  await page.getByLabel("Game link", { exact: true }).fill(game.url);
  await page.getByLabel("Whose moves should we analyse?").fill(USER);
  await page.getByRole("button", { name: "Analyse this game", exact: true }).click();
  await page.getByRole("dialog").waitFor({ timeout: 180000 });
  for (const size of [{ width: 320, height: 740 }, { width: 375, height: 812 }, { width: 812, height: 375 }]) {
    await page.setViewportSize(size);
    assert.ok(await page.getByRole("button", { name: "Close game viewer" }).evaluate(el => {
      const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width >= 44 && r.height >= 44;
    }), "replay close stays visible and touch-sized");
    const overflow = await page.evaluate(() => [...document.querySelectorAll("body *")].filter(el => {
      const r = el.getBoundingClientRect(); return r.width && r.right > innerWidth;
    }).map(el => ({ class: el.className, right: el.getBoundingClientRect().right })));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify({ size, overflow }));
  }
  await page.setViewportSize({ width: 375, height: 812 });
  console.log("PASS mobile replay header at 320px, 375px and landscape");
  assert.equal(requests.some(url => url.endsWith(`/player/${USER}`) || url.endsWith("/stats")), false);
  assert.equal(await page.locator("body").innerText().then(t => t.includes("NaN")), false);
  await page.getByRole("button", { name: "Explore replies", exact: true }).click();
  await page.getByRole("button", { name: "What if they take?", exact: true }).click();
  await page.waitForFunction(() => document.querySelector(".continuation [role=status]")?.textContent.includes("Best line after accepting"), null, { timeout: 60000 });
  await page.getByRole("button", { name: "Next reply", exact: true }).click();
  assert.match(await page.locator(".continuation .demo-controls span").innerText(), /Bxd1/);
  await page.getByRole("button", { name: "Best defence", exact: true }).click();
  await page.waitForFunction(() => document.querySelector(".continuation [role=status]")?.textContent.startsWith("Best defence"), null, { timeout: 60000 });
  await page.setViewportSize({ width: 375, height: 812 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH });
  console.log("PASS direct game path and real Stockfish capture / best-defence lines");
  await page.getByRole("button", { name: "Close game viewer", exact: true }).click();
  const order = await page.locator("main section[aria-labelledby]").evaluateAll(els => els.map(e => e.getAttribute("aria-labelledby")));
  assert.ok(order.indexOf("h-brilliancies") < order.indexOf("h-ratings"));
  await page.reload();
  await page.getByRole("button", { name: /testplayer vs opponent/ }).click();
  await page.getByRole("button", { name: "Explore replies", exact: true }).waitFor();
  await page.getByRole("button", { name: "Close game viewer", exact: true }).click();
  await page.getByRole("button", { name: "Delete saved analyses & turn off", exact: true }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem("brilliancy.saved.v1")), null);
  await page.reload();
  assert.equal(await page.getByRole("checkbox", { name: "Save completed analyses on this device" }).isChecked(), false);
  await page.evaluate(() => localStorage.setItem("brilliancy.saved.v1", "broken json"));
  await page.reload();
  await page.getByRole("button", { name: "Try an instant example", exact: true }).waitFor();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("Quota exceeded", "QuotaExceededError"); }; });
  await page.getByRole("checkbox", { name: "Save completed analyses on this device" }).click();
  await page.getByRole("alert").filter({ hasText: "This browser could not save" }).waitFor();
  assert.equal(await page.getByRole("checkbox", { name: "Save completed analyses on this device" }).isChecked(), false);
  console.log("PASS analysis ordering, saved-result reload, deletion and corrupt storage recovery");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Game link", exact: true }).click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log("PASS mobile form fits without horizontal overflow; no page errors");
} finally { await browser.close(); }
