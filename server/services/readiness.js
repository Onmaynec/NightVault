"use strict";

const fs = require("fs");

function count(value) {
  return Object.keys(value || {}).length;
}

function loopbackHost(host) {
  const value = String(host || "").trim().toLowerCase();
  return ["127.0.0.1", "localhost", "::1"].includes(value);
}

function check(status, label, details = {}, remediation = "") {
  return {
    ok: status !== "fail",
    status,
    label,
    ...details,
    ...(remediation ? { remediation } : {}),
  };
}

function canWriteDirectory(directory) {
  if (!directory) return false;
  try {
    fs.accessSync(directory, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function collectReadinessReport(db, config, options = {}) {
  const users = count(db.users);
  const chats = count(db.chats);
  const files = count(db.files);
  const contacts = Object.values(db.contacts || {}).reduce(
    (sum, book) => sum + Object.keys(book || {}).length,
    0,
  );
  const securityEvents = Array.isArray(db.securityEvents)
    ? db.securityEvents.length
    : 0;

  const host = String(config.host || "127.0.0.1");
  const tlsCertConfigured = Boolean(config.tlsCertPath);
  const tlsKeyConfigured = Boolean(config.tlsKeyPath);
  const tlsPairComplete = tlsCertConfigured && tlsKeyConfigured;
  const tlsPairConsistent = tlsCertConfigured === tlsKeyConfigured;
  const isLocal = loopbackHost(host);
  const corsOrigins = Array.isArray(config.corsOrigins)
    ? config.corsOrigins
    : [];
  const runtimeWritable = canWriteDirectory(config.dataDir);

  const checks = {
    version: /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(
      String(config.version || ""),
    )
      ? check("pass", "Версия приложения определена", { value: config.version })
      : check(
          "fail",
          "Версия приложения не определена или имеет неверный формат",
          { value: config.version || "" },
          "Проверь поле version в package.json.",
        ),
    database:
      Number(db.schemaVersion || 0) >= 11 && db.featureFlags?.sqliteReady
        ? check("pass", "SQLite-схема и feature flags готовы", {
            schemaVersion: db.schemaVersion || 0,
            sqliteReady: true,
          })
        : check(
            "fail",
            "SQLite-схема или feature flags не готовы",
            {
              schemaVersion: db.schemaVersion || 0,
              sqliteReady: Boolean(db.featureFlags?.sqliteReady),
            },
            "Запусти миграции и fresh DB smoke-test.",
          ),
    runtime: runtimeWritable
      ? check("pass", "Runtime-каталог доступен для записи", {
          ...(options.private ? { dataDir: config.dataDir } : {}),
        })
      : check(
          "fail",
          "Runtime-каталог недоступен для записи",
          { ...(options.private ? { dataDir: config.dataDir } : {}) },
          "Проверь NIGHTVAULT_DATA_DIR и права файловой системы.",
        ),
    contacts: db.contacts
      ? check("pass", "Контакты доступны как отдельная подсистема", {
          entries: contacts,
        })
      : check("fail", "Подсистема контактов не инициализирована"),
    files: db.files
      ? check("pass", "Файловый индекс доступен", { files })
      : check("fail", "Файловый индекс не инициализирован"),
    securityLog: Array.isArray(db.securityEvents)
      ? check("pass", "Журнал безопасности доступен", {
          events: securityEvents,
        })
      : check("fail", "Журнал безопасности не инициализирован"),
    tlsPair: tlsPairConsistent
      ? check(
          tlsPairComplete ? "pass" : "warn",
          tlsPairComplete
            ? "TLS-сертификат и ключ настроены"
            : "TLS не настроен",
          {
            configured: tlsPairComplete,
            ...(options.private && tlsPairComplete
              ? {
                  certPath: config.tlsCertPath,
                  keyPath: config.tlsKeyPath,
                }
              : {}),
          },
          tlsPairComplete
            ? ""
            : "Для публичного или недоверенного транспорта настрой TLS.",
        )
      : check(
          "fail",
          "TLS настроен частично",
          {
            certificateConfigured: tlsCertConfigured,
            keyConfigured: tlsKeyConfigured,
          },
          "NIGHTVAULT_TLS_CERT и NIGHTVAULT_TLS_KEY должны быть заданы вместе.",
        ),
    transport:
      isLocal || tlsPairComplete
        ? check("pass", "Транспорт безопасен для выбранного режима", {
            host,
            local: isLocal,
            tls: tlsPairComplete,
          })
        : check(
            "fail",
            "Сервер открыт не на loopback и работает без TLS",
            { host, local: false, tls: false },
            "Ограничь NIGHTVAULT_HOST или настрой TLS.",
          ),
    cors:
      corsOrigins.includes("*") || (!isLocal && corsOrigins.length === 0)
        ? check(
            "warn",
            "CORS требует усиления",
            { origins: corsOrigins },
            "Укажи точные origins через NIGHTVAULT_CORS_ORIGINS.",
          )
        : check("pass", "CORS ограничен", { origins: corsOrigins }),
    e2ee: db.featureFlags?.e2eeReady
      ? check("pass", "E2EE key layer активен", {
          devices: Object.values(db.users || {}).reduce(
            (sum, user) => sum + Object.keys(user.e2eeDevices || {}).length,
            0,
          ),
        })
      : check(
          "fail",
          "E2EE key layer не готов",
          {},
          "Проверь миграции и инициализацию E2EE feature flags.",
        ),
    syncEngine: db.featureFlags?.syncEngineReady
      ? check("pass", "Sync engine активен", {
          events: Array.isArray(db.syncEvents) ? db.syncEvents.length : 0,
        })
      : check(
          "fail",
          "Sync engine не готов",
          {},
          "Проверь инициализацию sync engine и feature flags.",
        ),
  };

  const values = Object.values(checks);
  const failed = values.filter((item) => item.status === "fail").length;
  const warnings = values.filter((item) => item.status === "warn").length;

  return {
    ok: failed === 0,
    degraded: failed === 0 && warnings > 0,
    failed,
    warnings,
    version: config.version,
    generatedAt: Date.now(),
    counters: { users, chats, files, contacts, securityEvents },
    checks,
    exposePrivate: Boolean(options.private),
  };
}

module.exports = { collectReadinessReport };
