"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { collectReadinessReport } = require("../server/services/readiness");

function healthyDb() {
  return {
    schemaVersion: 11,
    featureFlags: {
      sqliteReady: true,
      e2eeReady: true,
      syncEngineReady: true,
    },
    users: {
      alice: { e2eeDevices: { laptop: {} } },
    },
    chats: {},
    files: {},
    contacts: { alice: {} },
    securityEvents: [],
    syncEvents: [],
  };
}

function localConfig(dataDir) {
  return {
    version: "1.4.7",
    dataDir,
    host: "127.0.0.1",
    tlsCertPath: "",
    tlsKeyPath: "",
    corsOrigins: ["null"],
  };
}

test("readiness reports a healthy local installation without stale labels", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nightvault-ready-"));
  try {
    const report = collectReadinessReport(healthyDb(), localConfig(dataDir));
    assert.equal(report.ok, true);
    assert.equal(report.failed, 0);
    assert.equal(report.checks.database.status, "pass");
    assert.doesNotMatch(report.checks.database.label, /1\.1\.2/);
    assert.equal(report.checks.runtime.status, "pass");
    assert.equal(report.checks.transport.status, "pass");
    assert.equal(report.checks.tlsPair.status, "warn");
    assert.equal(report.degraded, true);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("readiness fails for public transport without TLS", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nightvault-public-"));
  try {
    const config = {
      ...localConfig(dataDir),
      host: "0.0.0.0",
      corsOrigins: [],
    };
    const report = collectReadinessReport(healthyDb(), config);
    assert.equal(report.ok, false);
    assert.equal(report.checks.transport.status, "fail");
    assert.equal(report.checks.cors.status, "warn");
    assert.ok(report.failed >= 1);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("readiness detects incomplete TLS configuration", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nightvault-tls-"));
  try {
    const config = {
      ...localConfig(dataDir),
      host: "0.0.0.0",
      tlsCertPath: path.join(dataDir, "server.crt"),
      tlsKeyPath: "",
    };
    const report = collectReadinessReport(healthyDb(), config);
    assert.equal(report.checks.tlsPair.status, "fail");
    assert.equal(report.ok, false);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("private paths are exposed only for private readiness reports", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nightvault-private-"));
  try {
    const publicReport = collectReadinessReport(
      healthyDb(),
      localConfig(dataDir),
    );
    const privateReport = collectReadinessReport(
      healthyDb(),
      localConfig(dataDir),
      { private: true },
    );
    assert.equal(publicReport.checks.runtime.dataDir, undefined);
    assert.equal(privateReport.checks.runtime.dataDir, dataDir);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
