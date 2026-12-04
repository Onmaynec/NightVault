#!/usr/bin/env node
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.resolve(__dirname, "..");
const args = new Set(process.argv.slice(2));
const jsonMode = args.has("--json");
const strictMode = args.has("--strict");
const quietMode = args.has("--quiet");

const requiredFiles = [
  ".github/workflows/release.yml",
  "src/main.js",
  "src/preload.js",
  "src/admin.html",
  "src/admin.css",
  "src/admin-preload.js",
  "src/admin-renderer.js",
  "src/index.html",
  "src/boot-check.js",
  "src/renderer.js",
  "src/renderer/core.js",
  "src/renderer/api.js",
  "src/renderer/messages.js",
  "src/renderer/backup.js",
  "src/renderer/contacts.js",
  "src/renderer/diagnostics.js",
  "src/renderer/actions.js",
  "src/style.css",
  "server/server.js",
  "server/lib/config.js",
  "server/lib/security.js",
  "server/lib/store.js",
  "server/lib/validation.js",
  "server/services/security-events.js",
  "server/services/privacy.js",
  "server/services/upload-policy.js",
  "server/services/messages.js",
  "server/services/chat-export.js",
  "server/services/contacts.js",
  "server/services/readiness.js",
  "server/routes/README.js",
  "scripts/release-integrity.js",
  "tests/server.test.js",
  "tests/security-features.test.js",
  "tests/readiness.test.js",
  "docs/OPERATIONAL_READINESS.md",
  "assets/icon.png",
  "assets/icon.ico",
  "assets/changelog.json",
  "package.json",
  "package-lock.json",
  "README.md",
  "RELEASE_GUIDE.md",
  "SECURITY.md",
];

const results = [];

function add(status, id, message, details = {}) {
  results.push({ status, id, message, ...details });
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

function parseVersion(value) {
  const match = String(value || "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return match.slice(1).map(Number);
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] > right[index]) return 1;
    if (left[index] < right[index]) return -1;
  }
  return 0;
}

function loopbackHost(host) {
  const value = String(host || "").trim().toLowerCase();
  return ["127.0.0.1", "localhost", "::1"].includes(value);
}

function resolveRuntimeDir() {
  if (process.env.NIGHTVAULT_DATA_DIR) {
    return path.resolve(process.env.NIGHTVAULT_DATA_DIR);
  }
  const base =
    process.env.NIGHTVAULT_APPDATA_DIR ||
    process.env.APPDATA ||
    process.env.LOCALAPPDATA ||
    process.env.USERPROFILE ||
    root;
  return path.join(base, "NightVault", "server");
}

function checkWritableDirectory(directory) {
  try {
    fs.mkdirSync(directory, { recursive: true });
    const probe = path.join(
      directory,
      `.nightvault-doctor-${process.pid}-${Date.now()}.tmp`,
    );
    fs.writeFileSync(probe, "ok", { mode: 0o600 });
    fs.rmSync(probe, { force: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  }
}

function loadJson(relativePath) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, relativePath), "utf8"));
  } catch (error) {
    add("fail", `json:${relativePath}`, `Не удалось прочитать ${relativePath}.`, {
      error: error?.message || String(error),
    });
    return null;
  }
}

for (const file of requiredFiles) {
  const present = exists(file);
  add(
    present ? "pass" : "fail",
    `file:${file}`,
    present ? `Файл найден: ${file}` : `Отсутствует обязательный файл: ${file}`,
  );
}

const pkg = loadJson("package.json");
const lock = loadJson("package-lock.json");
const changelog = loadJson("assets/changelog.json");

if (pkg) {
  const packageVersion = parseVersion(pkg.version);
  add(
    packageVersion ? "pass" : "fail",
    "package:version",
    packageVersion
      ? `Версия package.json корректна: ${pkg.version}`
      : `Некорректная версия package.json: ${pkg.version || "не задана"}`,
  );

  const currentNode = parseVersion(process.versions.node);
  const requiredNode = parseVersion(String(pkg.engines?.node || "").replace(/^[^\d]*/, ""));
  const nodeOk = Boolean(
    currentNode && requiredNode && compareVersions(currentNode, requiredNode) >= 0,
  );
  add(
    nodeOk ? "pass" : "fail",
    "runtime:node",
    nodeOk
      ? `Node.js ${process.versions.node} соответствует ${pkg.engines?.node}.`
      : `Node.js ${process.versions.node} не соответствует ${pkg.engines?.node || "требованиям проекта"}.`,
  );

  if (lock) {
    const lockVersion = lock.packages?.[""]?.version || lock.version;
    add(
      lockVersion === pkg.version ? "pass" : "warn",
      "package:lock-version",
      lockVersion === pkg.version
        ? `package-lock.json синхронизирован с ${pkg.version}.`
        : `package-lock.json содержит ${lockVersion || "неизвестную версию"}, а package.json — ${pkg.version}.`,
      { remediation: "Выполни npm install и закоммить обновлённый package-lock.json." },
    );
  }

  if (changelog) {
    add(
      changelog.latest === pkg.version ? "pass" : "warn",
      "release:changelog",
      changelog.latest === pkg.version
        ? `Changelog указывает актуальную версию ${pkg.version}.`
        : `Changelog latest=${changelog.latest || "не задан"}, package=${pkg.version}.`,
    );
  }
}

const runtimeDir = resolveRuntimeDir();
const writable = checkWritableDirectory(runtimeDir);
add(
  writable.ok ? "pass" : "fail",
  "runtime:data-dir",
  writable.ok
    ? "Runtime-каталог доступен для записи."
    : "Runtime-каталог недоступен для записи.",
  {
    path: runtimeDir,
    ...(writable.error ? { error: writable.error } : {}),
  },
);

const host = process.env.NIGHTVAULT_HOST || "127.0.0.1";
const tlsCert = process.env.NIGHTVAULT_TLS_CERT || "";
const tlsKey = process.env.NIGHTVAULT_TLS_KEY || "";
const tlsPairComplete = Boolean(tlsCert && tlsKey);
const tlsPairMissingHalf = Boolean(tlsCert) !== Boolean(tlsKey);

if (tlsPairMissingHalf) {
  add(
    "fail",
    "transport:tls-pair",
    "TLS настроен частично: сертификат и ключ должны быть заданы вместе.",
  );
} else if (tlsPairComplete) {
  const missing = [tlsCert, tlsKey].filter((file) => !fs.existsSync(file));
  add(
    missing.length ? "fail" : "pass",
    "transport:tls-files",
    missing.length
      ? "TLS-файлы не найдены."
      : "TLS-сертификат и ключ найдены.",
    missing.length ? { missing } : {},
  );
} else {
  add(
    loopbackHost(host) ? "pass" : "warn",
    "transport:exposure",
    loopbackHost(host)
      ? `Сервер ограничен локальным адресом ${host}.`
      : `Сервер слушает ${host} без TLS. Для LAN/VPN это допустимо только в доверенной сети.`,
    {
      remediation: "Настрой NIGHTVAULT_TLS_CERT/NIGHTVAULT_TLS_KEY или ограничь NIGHTVAULT_HOST.",
    },
  );
}

const origins = String(process.env.NIGHTVAULT_CORS_ORIGINS || "null")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
add(
  origins.includes("*") ? "warn" : "pass",
  "transport:cors",
  origins.includes("*")
    ? "CORS разрешён для любого origin."
    : `CORS ограничен: ${origins.join(", ") || "нет origins"}.`,
  origins.includes("*")
    ? { remediation: "Укажи точные origins через NIGHTVAULT_CORS_ORIGINS." }
    : {},
);

add(
  os.freemem() >= 256 * 1024 * 1024 ? "pass" : "warn",
  "runtime:memory",
  `Свободная память: ${Math.round(os.freemem() / 1024 / 1024)} MB.`,
);

const counts = results.reduce(
  (summary, item) => {
    summary[item.status] += 1;
    return summary;
  },
  { pass: 0, warn: 0, fail: 0 },
);

const report = {
  ok: counts.fail === 0 && (!strictMode || counts.warn === 0),
  strict: strictMode,
  generatedAt: new Date().toISOString(),
  platform: process.platform,
  arch: process.arch,
  node: process.versions.node,
  root,
  runtimeDir,
  counts,
  results,
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else if (!quietMode) {
  for (const item of results) {
    const prefix = item.status === "pass" ? "OK" : item.status === "warn" ? "WARN" : "FAIL";
    const stream = item.status === "fail" ? console.error : item.status === "warn" ? console.warn : console.log;
    stream(`${prefix} doctor: ${item.message}`);
  }
  console.log(
    `NightVault doctor: ${counts.pass} OK, ${counts.warn} warnings, ${counts.fail} failures.`,
  );
}

if (!report.ok) process.exitCode = 1;
