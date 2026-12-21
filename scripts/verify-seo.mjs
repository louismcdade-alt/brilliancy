// Inspect the actual release artifact, not just the development template.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const dist = new URL("../dist/", import.meta.url);
const html = readFileSync(new URL("index.html", dist), "utf8");
const faq = JSON.parse(readFileSync(new URL("../src/faq.json", import.meta.url), "utf8"));
assert.ok(!html.includes("<!-- seo:"), "Build must resolve SEO template markers");
assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
assert.ok(html.includes('href="https://brilliancychess.com/"'));
assert.ok(!/name="robots"[^>]*noindex/i.test(html));
const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
assert.equal(schemas.length, 1);
const graph = JSON.parse(schemas[0][1])["@graph"];
assert.ok(graph.some(x => x["@type"] === "WebSite"));
assert.ok(graph.some(x => x["@type"] === "WebApplication"));
assert.deepEqual(graph.find(x => x["@type"] === "FAQPage").mainEntity.map(x => x.acceptedAnswer.text), faq.map(x => x.answer));
for (const item of faq) {
  assert.ok(html.includes(`id="${item.id}"`), item.question);
  const escapedAnswer = item.answer.replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
  assert.ok(html.includes(`<p>${escapedAnswer}</p>`), "Missing static answer: " + item.question);
}
for (const file of ["favicon.svg", "og.png", "robots.txt", "sitemap.xml", "googled4fe2608c8504057.html"]) {
  assert.ok(existsSync(new URL(file, dist)), "Missing public asset: " + file);
}
assert.ok(html.includes('href="/favicon.svg"'));
assert.ok(readFileSync(new URL("robots.txt", dist), "utf8").includes("Sitemap: https://brilliancychess.com/sitemap.xml"));
assert.ok(readFileSync(new URL("sitemap.xml", dist), "utf8").includes("<loc>https://brilliancychess.com/</loc>"));
console.log("SEO OK: built HTML, shared schema, canonical and crawl assets verified");
