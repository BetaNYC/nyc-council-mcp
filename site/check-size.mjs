#!/usr/bin/env node
// The built site's size (nyc-council-mcp #112). GitHub Pages refuses a site over 1 GB; this fails at 900 MB.
//   node site/check-size.mjs <folder> [--limit-mb 900]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LIMIT_MB = 900;

export function siteSize(dir) {
  let bytes = 0, files = 0;
  const parts = new Map();
  const walk = (d, top) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, top ?? e.name);
      else {
        const n = fs.statSync(p).size;
        bytes += n; files++;
        const k = top ?? "(top)";
        parts.set(k, (parts.get(k) || 0) + n);
      }
    }
  };
  walk(dir, null);
  return { bytes, files, parts: Object.fromEntries([...parts].sort((a, b) => b[1] - a[1])) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = process.argv[2];
  const i = process.argv.indexOf("--limit-mb");
  const limit = i > 0 ? Number(process.argv[i + 1]) : LIMIT_MB;
  if (!dir || !fs.existsSync(dir)) { console.error("usage: check-size.mjs <folder> [--limit-mb 900]"); process.exit(2); }
  const s = siteSize(dir);
  const mb = (n) => (n / 1048576).toFixed(1) + " MB";
  console.log(`site size: ${mb(s.bytes)} in ${s.files.toLocaleString("en-US")} files (limit ${limit} MB)`);
  for (const [k, n] of Object.entries(s.parts)) console.log(`  ${k}: ${mb(n)}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Site size: **${mb(s.bytes)}** in ${s.files} files (limit ${limit} MB)\n`);
  if (s.bytes > limit * 1048576) { console.error(`::error::site is ${mb(s.bytes)}, over the ${limit} MB limit`); process.exit(1); }
}
