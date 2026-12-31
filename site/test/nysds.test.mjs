// Every page is built on the NYS Design System, from files copied unchanged from npm (#124). Offline.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFixtureSite, htmlFiles } from "./fixture.mjs";
import { checkSite, pageProblems } from "../check-nysds.mjs";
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
  const { pages, problems } = checkSite(out);
  assert.equal(pages, htmlFiles(out).length);
  assert.deepEqual(problems, []);
});

test("a page without NYSDS, in the wrong order, or with a State header is a problem", () => {
  const good = fs.readFileSync(path.join(out, "about/index.html"), "utf8");
  const line = (name) => good.split("\n").find((l) => l.includes(name));
  const [nysds, site] = [line("nysds-full.min.css"), line("site.css")];
  assert.equal(pageProblems("about/index.html", good).length, 0);
  assert.equal(pageProblems("about/index.html", good.replace(nysds, "")).length, 1);
  assert.equal(pageProblems("about/index.html", good.replace(nysds, "@").replace(site, nysds).replace("@", site)).length, 1);
  assert.equal(pageProblems("about/index.html", good.replace("<body>", "<body><nys-unavheader>")).length, 1);
  assert.equal(pageProblems("about/index.html", good.replace("<body>", '<body data-theme="health">')).length, 1);
  assert.equal(pageProblems("about/index.html", good.replace("</head>", '<script src="https://cdn.jsdelivr.net/npm/@nysds/components"></script></head>')).length, 1);
});
