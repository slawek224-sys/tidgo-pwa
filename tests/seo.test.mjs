import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const read = path => readFileSync(new URL(".." + path, import.meta.url), "utf8");
const origin = "https://tidgo.co.uk";
const urls = [...read("/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const pages = new Map(urls.map(url => [url, read(new URL(url).pathname + "index.html")]));

test("sitemap entries are unique, indexable and self-canonical", () => {
  assert.ok(urls.length);
  assert.equal(pages.size, urls.length);
  const titles = new Set();
  for (const [url, html] of pages) {
    assert.equal(new URL(url).origin, origin);
    assert.ok(url.endsWith("/"), url);
    assert.deepEqual([...html.matchAll(/rel="canonical" href="([^"]+)"/g)].map(m => m[1]), [url], url);
    assert.doesNotMatch(html, /<meta[^>]*noindex/i, url);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title && !titles.has(title), url);
    titles.add(title);
    for (const [, data] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.doesNotThrow(() => JSON.parse(data), url);
    }
  }
});

function alternates(url) {
  assert.ok(pages.has(url), url);
  return Object.fromEntries([...pages.get(url).matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)]
    .map(([, lang, href]) => [lang, href]));
}

test("each translated URL links to the same set of language versions", () => {
  for (const url of urls) {
    const group = alternates(url);
    if (!Object.keys(group).length) continue;
    assert.equal(group["x-default"], group.en, url);
    assert.ok(Object.values(group).includes(url), url);
    for (const [lang, href] of Object.entries(group)) {
      assert.deepEqual(alternates(href), group, href);
      if (lang !== "x-default") assert.ok(pages.get(href).includes('<html lang="' + lang + '"'), href);
    }
  }
});

test("MTD guides have initial HTML, module scripts and direct links from each local hub", () => {
  for (const prefix of ["", "/pl", "/ro", "/lt"]) {
    const hub = origin + prefix + "/mtd/";
    assert.equal(alternates(origin + "/")[prefix.slice(1) || "en"], origin + prefix + "/");
    assert.equal(alternates(origin + "/mtd/")[prefix.slice(1) || "en"], hub);
    for (const [url, html] of pages) {
      if (!url.startsWith(hub)) continue;
      const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1];
      assert.ok(heading?.replace(/<[^>]+>/g, "").trim(), url);
      assert.match(html, /<script [^>]*type="module"[^>]*src="\/app\.js/, url);
      if (url === hub) continue;
      assert.ok(pages.get(hub).includes('href="' + new URL(url).pathname + '"'), url);
      if (!Object.keys(alternates(url)).length) assert.match(html, /<article [^>]*data-mtd-guide/, url);
    }
  }
});
