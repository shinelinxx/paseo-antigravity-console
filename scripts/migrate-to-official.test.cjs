"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const SCRIPT = path.resolve(__dirname, "migrate-to-official.cjs");

function runScript(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

test("dry-run, apply, idempotency, and rollback preserve compatible data", () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ag-migrate-test-"));
  try {
    const dataDir = path.join(tmpHome, "plugin-data", "antigravity-accounts");
    fs.mkdirSync(dataDir, { recursive: true });

    const original = {
      version: 1,
      defaultAccountId: "default",
      order: ["default", "a11111111"],
      routing: "balanced",
      systemWeight: 5,
      fallback: { enabled: true, retries: 2, strategy: "weighted", preemptiveThreshold: 0 },
      accounts: {
        a11111111: { id: "a11111111", label: "Work", weight: 2, fallbackEnabled: true },
      },
    };
    const accountsPath = path.join(dataDir, "accounts.json");
    const historyPath = path.join(dataDir, "conversation-accounts.json");
    const originalText = `${JSON.stringify(original, null, 2)}\n`;
    fs.writeFileSync(accountsPath, originalText, { mode: 0o600 });
    fs.writeFileSync(historyPath, '{"conv_1":"default"}\n', { mode: 0o600 });

    // 1. Dry-run makes zero changes
    const dry = runScript(["--home", tmpHome]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /Dry-run only/);
    assert.equal(fs.readFileSync(accountsPath, "utf8"), originalText);

    // 2. Apply adapts only fork-only fields and creates backup
    const applied = runScript(["--home", tmpHome, "--apply"]);
    assert.equal(applied.status, 0, applied.stderr);
    const match = applied.stdout.match(/Backup saved: (.+)/);
    assert.ok(match, "expected backup path in output");
    const backupPath = match[1].trim();
    assert.equal(fs.readFileSync(backupPath, "utf8"), originalText);

    const updated = JSON.parse(fs.readFileSync(accountsPath, "utf8"));
    assert.equal("routing" in updated, false);
    assert.equal("systemWeight" in updated, false);
    assert.equal("weight" in updated.accounts.a11111111, false);
    assert.equal(updated.fallback.strategy, "order");
    assert.equal(updated.defaultAccountId, "default");
    assert.deepEqual(updated.order, ["default", "a11111111"]);
    assert.equal(updated.accounts.a11111111.label, "Work");
    assert.equal(fs.readFileSync(historyPath, "utf8"), '{"conv_1":"default"}\n');

    // 3. Re-running after apply is a no-op
    const second = runScript(["--home", tmpHome, "--apply"]);
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /Already compatible/);

    // 4. Rollback restores exact original accounts.json
    const rolled = runScript(["--home", tmpHome, "--rollback", backupPath]);
    assert.equal(rolled.status, 0, rolled.stderr);
    assert.equal(fs.readFileSync(accountsPath, "utf8"), originalText);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});
