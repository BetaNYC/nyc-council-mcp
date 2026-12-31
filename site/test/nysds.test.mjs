// Every page is built on the NYS Design System, from files copied unchanged from npm (#124). Offline.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFixtureSite, htmlFiles } from "./fixture.mjs";
import { NYSDS_VERSION } from "../lib/render.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/nysds", NYSDS_VERSION);
const { out, tmp } = buildFixtureSite();
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("the hosted NYSDS files match their recorded sha256, and every one is recorded", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "nysds.json"), "utf8"));
  assert.equal(manifest.version, NYSDS_VERSION);
  assert.deepEqual(Object.keys(manifest.files).sort(), fs.readdirSync(DIR).filter((f) => !["README.md", "nysds.json"].includes(f)).sort());
  for (const [name, sha256] of Object.entries(manifest.files)) {
    assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(DIR, name))).digest("hex"), sha256, `${name} was changed`);
  }
});

test("every page loads NYSDS, then BetaNYC's styles, then the NYSDS script, and no State header, footer or theme", () => {
  const want = [`assets/nysds/${NYSDS_VERSION}/nysds-full.min.css`, "assets/site.css", `assets/nysds/${NYSDS_VERSION}/nysds.js`];
  for (const page of htmlFiles(out)) {
    const html = fs.readFileSync(path.join(out, page), "utf8");
    const refs = [...html.matchAll(/<(?:link rel="stylesheet" href|script src)="([^"]+)"/g)]
      .map((m) => m[1])
      .filter((ref) => !/^https?:/.test(ref))
      // 404.html is served at any depth, so its links start at the site's root.
      .map((ref) => (ref.startsWith("/") ? ref.slice(1) : path.posix.join(path.posix.dirname(page), ref)));
    assert.deepEqual(refs.filter((ref) => want.includes(ref)), want, page);
    for (const ref of want) assert.ok(fs.existsSync(path.join(out, ref)), ref);
    assert.doesNotMatch(html, /<nys-(unav|global)(header|footer)/, page);
  }
});
