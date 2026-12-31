// Accessibility on a sample of pages (nyc-council-mcp #112): axe (WCAG 2.1 A and AA) in headless Chromium, a
// phone-width check, and the keyboard's first stop. Built from the hand-made index; no network.
// Run: npm run test:a11y (needs `npx playwright install chromium` once).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { buildFixtureSite } from "../fixture.mjs";

const SAMPLE = ["/", "/bills/int-0001-2024/", "/bills/res-0005-2024/", "/bills/2024/", "/meetings/", "/meeting/9002/", "/about/", "/no-such-page/"];
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json" };

let site, server, browser, base;

before(async () => {
  site = buildFixtureSite();
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let f = path.join(site.out, p);
    if (p.endsWith("/")) f = path.join(f, "index.html");
    if (!f.startsWith(site.out) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404, { "content-type": "text/html" });
      return res.end(fs.readFileSync(path.join(site.out, "404.html")));
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    res.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(site.tmp, { recursive: true, force: true });
});

async function open(url, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  // Fonts come from Google; offline tests block them and fall back to the next font in the stack.
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|goatcounter/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(base + url, { waitUntil: "load" });
  await page.waitForFunction(() => customElements.get("nys-skipnav") !== undefined);
  await page.waitForTimeout(200);
  return { ctx, page };
}

for (const url of SAMPLE) {
  for (const width of [1280, 360]) test(`axe finds nothing on ${url} at ${width}px`, async () => {
    const { ctx, page } = await open(url, { width, height: 900 });
    try {
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const msg = r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join("; ")})`).join("\n");
      assert.equal(r.violations.length, 0, msg);
    } finally {
      await ctx.close();
    }
  });

  test(`${url} does not scroll sideways at 390px`, async () => {
    const { ctx, page } = await open(url, { width: 390, height: 844 });
    try {
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(w <= 390, `page is ${w}px wide`);
    } finally {
      await ctx.close();
    }
  });
}

for (const width of [1280, 360]) test(`a bill page with its roll calls open passes axe at ${width}px`, async () => {
  const { ctx, page } = await open("/bills/int-0001-2024/", { width, height: 900 });
  try {
    await page.evaluate(() => document.querySelectorAll("nys-accordionitem").forEach((i) => i.setAttribute("expanded", "")));
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    assert.equal(r.violations.length, 0, r.violations.map((v) => `${v.id}: ${v.help}`).join("\n"));
  } finally {
    await ctx.close();
  }
});

test("the first Tab stop is the skip link, and it moves focus to main", async () => {
  const { ctx, page } = await open("/bills/int-0001-2024/");
  try {
    await page.keyboard.press("Tab");
    const first = await page.evaluate(() => document.activeElement?.tagName.toLowerCase());
    assert.equal(first, "nys-skipnav");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "main");
  } finally {
    await ctx.close();
  }
});

test("one search box: a file number goes to its bill, by Enter or the Search button", async () => {
  for (const [typed, how] of [["int 1-2024", "Enter"], ["Res 5-2024", "button"], ["1-2024", "Enter"]]) {
    const { ctx, page } = await open("/");
    try {
      await page.locator("#q input").fill(typed);
      if (how === "Enter") await page.keyboard.press("Enter");
      else await page.locator("nys-button.go button").click();
      await page.waitForURL(typed.startsWith("Res") ? /\/bills\/res-0005-2024\/$/ : /\/bills\/int-0001-2024\/$/);
    } finally {
      await ctx.close();
    }
  }
});

test("one search box: words, or a file number not in this copy, search instead of leaving the page", async () => {
  for (const typed of ["bike lanes", "Int 9999-2024"]) {
    const { ctx, page } = await open("/");
    try {
      await page.locator("#q input").fill(typed);
      await page.locator("nys-button.go button").click();
      await page.waitForFunction(() => document.querySelector(".search-status")?.textContent.trim().length > 0);
      assert.equal(new URL(page.url()).pathname, "/", typed);
    } finally {
      await ctx.close();
    }
  }
});
