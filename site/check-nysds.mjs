#!/usr/bin/env node
// Every page of a built site loads the hosted NYS Design System (nyc-council-mcp #124). Exits 1 with one line per problem.
//   node site/check-nysds.mjs <folder>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NYSDS_VERSION } from "./lib/render.mjs";

// In this order: NYSDS's styles, BetaNYC's on top of them, then the NYSDS script.
const WANT = [`assets/nysds/${NYSDS_VERSION}/nysds-full.min.css`, "assets/site.css", `assets/nysds/${NYSDS_VERSION}/nysds.js`];

/** One page's problems. `rel` is its path in the site, with forward slashes. */
export function pageProblems(rel, html) {
  const out = [];
  const refs = [...html.matchAll(/<(?:link rel="stylesheet" href|script src)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((ref) => !/^https?:/.test(ref))
    // 404.html is served at any depth, so its links start at the site's root.
    .map((ref) => (ref.startsWith("/") ? ref.slice(1) : path.posix.join(path.posix.dirname(rel), ref)))
    .filter((ref) => WANT.includes(ref));
  if (refs.join() !== WANT.join()) out.push(`${rel}: must load ${WANT.join(", then ")}; it loads ${refs.join(", ") || "none of them"}`);
  if (/<nys-(unav|global)(header|footer)/.test(html)) out.push(`${rel}: uses a State header or footer`);
  if (/<(html|body)[^>]*(data-theme=|nys-theme-)/.test(html)) out.push(`${rel}: uses a State agency theme`);
  if (/<(link|script)[^>]*"(https?:)?\/\/[^"]*nysds/.test(html)) out.push(`${rel}: loads NYSDS from another site`);
  return out;
}

export function checkSite(dir) {
  const problems = WANT.filter((f) => !fs.existsSync(path.join(dir, f))).map((f) => `${f}: missing`);
  let pages = 0;
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith(".html")) continue;
    const file = path.join(e.parentPath, e.name);
    pages++;
    problems.push(...pageProblems(path.relative(dir, file).split(path.sep).join("/"), fs.readFileSync(file, "utf8")));
  }
  if (pages === 0) problems.push(`${dir}: no pages`);
  return { pages, problems };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { pages, problems } = checkSite(process.argv[2] ?? "dist");
  for (const p of problems.slice(0, 50)) console.error(`::error::${p}`);
  console.log(`NYS Design System: ${pages} pages checked, ${problems.length} problems`);
  if (problems.length) process.exit(1);
}
