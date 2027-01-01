#!/usr/bin/env node
/**
 * CLI entry point for @betanyc/nyc-council-mcp v2
 *
 * Subcommands:
 *   serve   — start the MCP server (default if no subcommand given)
 *   index   — build or update the local SQLite index from jehiah/nyc_legislation archive
 *   press   — save the City Council's press releases in that index, or bring them up to date
 */

import { existsSync } from "fs";
import { resolve } from "path";
import { parseArgs } from "util";

const [, , subcommand, ...rest] = process.argv;

// Default to 'serve' when invoked via `npx @betanyc/nyc-council-mcp` with no args,
// or when used as an MCP server (no subcommand)
const cmd = subcommand === "index" || subcommand === "press" ? subcommand : "serve";

if (cmd === "serve") {
  const { startServer } = await import("./server.js");
  await startServer();
} else if (cmd === "press") {
  // --- press subcommand (#147) ---
  let flags: { db?: string; full?: boolean; help?: boolean };
  try {
    flags = parseArgs({
      args: rest,
      options: { db: { type: "string" }, full: { type: "boolean" }, help: { type: "boolean", short: "h" } },
    }).values;
    if (flags.db?.trim() === "") throw new Error("--db needs a path.");
  } catch (err) {
    // Such as --db with no path after it, or a flag this command does not have.
    console.error(`Error: ${(err as Error).message}\nRun: npx @betanyc/nyc-council-mcp press --help`);
    process.exit(1);
  }
  const dbPath = resolve(flags.db ?? (process.env.LEGISTAR_DB_PATH || "./legistar.db"));
  if (flags.help) {
    console.log(`
nyc-council-mcp press — save the City Council's press releases in the local index

Usage:
  npx @betanyc/nyc-council-mcp press [options]

Options:
  --db <path>         The index to add them to (default: $LEGISTAR_DB_PATH or ./legistar.db)
  --full              Read every release again (default: only what is new or changed)
  --help              Show this help

Build the index first (nyc-council-mcp index --help). The first read takes about 5 minutes, because
the Council's site asks for 10 seconds between requests. After that, run it once a day.
`);
    process.exit(0);
  }
  if (!existsSync(dbPath)) {
    console.error(`Error: No index at ${dbPath}. Build it first: npx @betanyc/nyc-council-mcp index --help`);
    process.exit(1);
  }
  const { openDatabase } = await import("./db/indexer.js");
  const { readPress } = await import("./press.js");
  try {
    const db = openDatabase(dbPath);
    const r = await readPress(db, { full: flags.full, log: console.error });
    db.close();
    console.log(`Press releases: read=${r.read} new=${r.added} held=${r.held} requests=${r.requests}`);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)} Any releases saved before are unchanged.`);
    process.exit(1);
  }
} else {
  // --- index subcommand ---
  // Parse flags: --archive <path> --db <path> --full --verbose
  const args = [subcommand, ...rest]; // subcommand might be a flag if `index` was explicit
  // re-parse from rest since subcommand === "index"
  const indexArgs = rest;

  function flag(name: string): string | null {
    const idx = indexArgs.indexOf(name);
    return idx !== -1 && idx + 1 < indexArgs.length ? indexArgs[idx + 1] : null;
  }

  function boolFlag(name: string): boolean {
    return indexArgs.includes(name);
  }

  if (boolFlag("--help") || boolFlag("-h")) {
    console.log(`
nyc-council-mcp index — build or update the local SQLite index

Usage:
  npx @betanyc/nyc-council-mcp index --archive <path> [options]

Options:
  --archive <path>    Path to jehiah/nyc_legislation clone (required)
  --db <path>         SQLite output path (default: $LEGISTAR_DB_PATH or ./legistar.db)
  --full              Full rebuild (default: incremental — only new/changed files)
  --verbose           Print progress to stderr
  --help              Show this help

First-time setup:
  # 1. Clone the archive (~700 MB, one-time)
  git clone --depth 1 https://github.com/jehiah/nyc_legislation.git ~/legistar/nyc_legislation

  # 2. Build the index (~80s)
  npx @betanyc/nyc-council-mcp index --archive ~/legistar/nyc_legislation --db ~/legistar/legistar.db --verbose

  # 3. Add to your MCP config (~/.claude.json):
  #    "LEGISTAR_DB_PATH": "/Users/you/legistar/legistar.db"

Keeping your index fresh:
  cd ~/legistar/nyc_legislation && git pull
  npx @betanyc/nyc-council-mcp index --archive ~/legistar/nyc_legislation --db ~/legistar/legistar.db
  npx @betanyc/nyc-council-mcp press --db ~/legistar/legistar.db   # the Council's press releases

Automated daily updates (launchd / cron):
  # Add to crontab: daily at 6am
  0 6 * * * cd ~/legistar/nyc_legislation && git pull && npx @betanyc/nyc-council-mcp index --archive ~/legistar/nyc_legislation --db ~/legistar/legistar.db
`);
    process.exit(0);
  }

  const archivePath = flag("--archive");
  const dbPath = flag("--db") ?? process.env.LEGISTAR_DB_PATH ?? "./legistar.db";
  const full = boolFlag("--full");
  const verbose = boolFlag("--verbose");

  if (!archivePath) {
    console.error("Error: --archive <path> is required.\n");
    console.error("Run: npx @betanyc/nyc-council-mcp index --help");
    process.exit(1);
  }

  const resolvedArchive = resolve(archivePath);
  if (!existsSync(resolvedArchive)) {
    console.error(`Error: Archive path does not exist: ${resolvedArchive}`);
    console.error(
      "\nClone the archive first:\n  git clone --depth 1 https://github.com/jehiah/nyc_legislation.git " +
        archivePath
    );
    process.exit(1);
  }

  const resolvedDb = resolve(dbPath);

  if (verbose || true) {
    // Always print basic info — users need feedback for an 80s operation
    console.error(`Archive: ${resolvedArchive}`);
    console.error(`Database: ${resolvedDb}`);
    console.error(`Mode: ${full ? "full rebuild" : "incremental"}`);
  }

  const { buildIndex } = await import("./db/indexer.js");

  const start = Date.now();
  let stats: Awaited<ReturnType<typeof buildIndex>>;
  try {
    stats = await buildIndex({
      archiveRoot: resolvedArchive,
      dbPath: resolvedDb,
      full,
      verbose,
    });
  } catch (err) {
    // e.g. an archive path that matches no JSON files (issue #12): fail loud
    // with a non-zero exit instead of reporting an empty index as success.
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  console.log(
    `Indexed: bills=${stats.bills} events=${stats.events} people=${stats.people} ` +
      `votes=${stats.votes} history=${stats.matterHistory} ` +
      `skipped=${stats.skipped} errors=${stats.errors} (${elapsed}s)`
  );
  // What was read can exceed what is stored (a matter in two archive files).
  const { indexTotals } = await import("./db/indexer.js");
  const t = indexTotals(resolvedDb);
  console.log(
    `Index now holds: bills=${t.bills} events=${t.events} people=${t.people} ` +
      `votes=${t.votes} history=${t.history} terms=${t.terms}`
  );
}
