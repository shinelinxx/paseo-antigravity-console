#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const PLUGIN_ID = "antigravity-accounts";

function parseArgs(argv) {
  const opts = {
    home: process.env.PASEO_HOME || path.join(os.homedir(), ".paseo"),
    apply: false,
    rollback: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--home" && argv[i + 1]) opts.home = argv[++i];
    else if (arg === "--rollback" && argv[i + 1]) opts.rollback = argv[++i];
    else throw new Error(`Unknown or incomplete option: ${arg}`);
  }
  if (opts.apply && opts.rollback) {
    throw new Error("Cannot combine --apply and --rollback.");
  }
  return opts;
}

function adaptAccounts(raw) {
  const next = JSON.parse(JSON.stringify(raw));
  const changes = [];

  if ("routing" in next) {
    delete next.routing;
    changes.push("remove top-level `routing`");
  }
  if ("systemWeight" in next) {
    delete next.systemWeight;
    changes.push("remove top-level `systemWeight`");
  }
  if (next.fallback && typeof next.fallback === "object" && next.fallback.strategy === "weighted") {
    next.fallback.strategy = "order";
    changes.push('map `fallback.strategy`: "weighted" -> "order"');
  }
  if (next.accounts && typeof next.accounts === "object") {
    let strippedWeights = 0;
    for (const acc of Object.values(next.accounts)) {
      if (acc && typeof acc === "object" && "weight" in acc) {
        delete acc.weight;
        strippedWeights += 1;
      }
    }
    if (strippedWeights > 0) {
      changes.push(`remove \`weight\` from ${strippedWeights} account(s)`);
    }
  }

  return { next, changes };
}

function writeAtomic(filePath, content) {
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      "Usage: node scripts/migrate-to-official.cjs [--apply | --rollback <backup>] [--home <PASEO_HOME>]",
      "",
      "Default (no flags): read-only preview of fork-only fields in accounts.json.",
      "  --apply               Back up accounts.json and strip fork-only fields.",
      "  --rollback <backup>   Restore accounts.json from a backup file.",
      "  --home <path>         Override PASEO_HOME (default: $PASEO_HOME or ~/.paseo).",
    ].join("\n"));
    return;
  }

  const dataDir = path.join(opts.home, "plugin-data", PLUGIN_ID);
  const accountsPath = path.join(dataDir, "accounts.json");

  if (opts.rollback) {
    const backupPath = path.resolve(opts.rollback);
    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file not found: ${backupPath}`);
    }
    const content = fs.readFileSync(backupPath, "utf8");
    JSON.parse(content); // verify valid JSON before restoring
    writeAtomic(accountsPath, content);
    console.log(`Restored ${accountsPath} from ${backupPath}`);
    return;
  }

  if (!fs.existsSync(accountsPath)) {
    throw new Error(`accounts.json not found at ${accountsPath}`);
  }

  const rawText = fs.readFileSync(accountsPath, "utf8");
  const parsed = JSON.parse(rawText);
  const { next, changes } = adaptAccounts(parsed);

  console.log(`Target: ${accountsPath}`);
  if (changes.length === 0) {
    console.log("Already compatible with official Kel077/paseo-antigravity-console (no changes needed).");
    return;
  }

  console.log("Changes:");
  for (const item of changes) console.log(`  - ${item}`);

  if (!opts.apply) {
    console.log("\nDry-run only (no files modified). Re-run with --apply to save.");
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(dataDir, `accounts.json.fork-backup-${stamp}`);
  fs.writeFileSync(backupPath, rawText, { mode: 0o600 });
  writeAtomic(accountsPath, `${JSON.stringify(next, null, 2)}\n`);

  console.log(`\nBackup saved: ${backupPath}`);
  console.log("Updated accounts.json for official version.");
  console.log(`To revert: node scripts/migrate-to-official.cjs --rollback "${backupPath}"`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

module.exports = { adaptAccounts };
