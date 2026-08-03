#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const argv = process.argv.slice(2);
const jsonMode = argv.includes("--json");
const strictMode = argv.includes("--strict");
const tagIndex = argv.indexOf("--tag");
const explicitTag = tagIndex >= 0 ? argv[tagIndex + 1] || "" : "";
const envTag =
  String(process.env.GITHUB_REF_TYPE || "") === "tag"
    ? String(process.env.GITHUB_REF_NAME || "")
    : "";
const tag = explicitTag || envTag;

const results = [];

function add(status, id, message, details = {}) {
  results.push({ status, id, message, ...details });
}

function readText(relativePath) {
  try {
    return fs.readFileSync(path.join(root, relativePath), "utf8");
  } catch (error) {
    add("fail", `read:${relativePath}`, `Не удалось прочитать ${relativePath}.`, {
      error: error?.message || String(error),
    });
    return "";
  }
}

function readJson(relativePath) {
  const text = readText(relativePath);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    add("fail", `json:${relativePath}`, `Некорректный JSON в ${relativePath}.`, {
      error: error?.message || String(error),
    });
    return null;
  }
}

const pkg = readJson("package.json");
const lock = readJson("package-lock.json");
const changelog = readJson("assets/changelog.json");
const workflow = readText(".github/workflows/release.yml");
const guide = readText("RELEASE_GUIDE.md");

if (pkg) {
  const version = String(pkg.version || "");
  const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
  add(
    semver.test(version) ? "pass" : "fail",
    "package:semver",
    semver.test(version)
      ? `Версия package.json корректна: ${version}.`
      : `Некорректная версия package.json: ${version || "не задана"}.`,
  );

  if (tag) {
    add(
      tag === `v${version}` ? "pass" : "fail",
      "release:tag",
      tag === `v${version}`
        ? `Тег ${tag} соответствует package.json.`
        : `Тег ${tag} не соответствует package.json ${version}.`,
      { expected: `v${version}` },
    );
  }

  const releaseNotes = `release-history/read_version${version}RELEASE.md`;
  add(
    fs.existsSync(path.join(root, releaseNotes)) ? "pass" : "fail",
    "release:notes",
    fs.existsSync(path.join(root, releaseNotes))
      ? `Release notes найдены: ${releaseNotes}.`
      : `Нет release notes: ${releaseNotes}.`,
  );

  if (changelog) {
    add(
      changelog.latest === version ? "pass" : "fail",
      "release:changelog-latest",
      changelog.latest === version
        ? `Changelog latest совпадает с ${version}.`
        : `Changelog latest=${changelog.latest || "не задан"}, package=${version}.`,
    );
    const item = Array.isArray(changelog.items)
      ? changelog.items.find((entry) => entry?.version === version)
      : null;
    add(
      item ? "pass" : "fail",
      "release:changelog-entry",
      item
        ? `В changelog есть запись для ${version}.`
        : `В changelog нет записи для ${version}.`,
    );
  }

  if (lock) {
    const lockVersion = lock.packages?.[""]?.version || lock.version;
    add(
      lockVersion === version ? "pass" : "warn",
      "package:lock-version",
      lockVersion === version
        ? `package-lock.json синхронизирован с ${version}.`
        : `package-lock.json содержит ${lockVersion || "неизвестную версию"}, package.json — ${version}.`,
      { remediation: "Выполни npm install и закоммить package-lock.json перед релизом." },
    );
  }

  const publish = JSON.stringify(pkg.build?.publish || []);
  add(
    publish.includes("Onmaynec") && publish.includes("NightVault")
      ? "pass"
      : "fail",
    "release:repository",
    publish.includes("Onmaynec") && publish.includes("NightVault")
      ? "electron-builder публикует в Onmaynec/NightVault."
      : "Проверь build.publish в package.json.",
  );
}

add(
  !/package version must be \d+\.\d+\.\d+/i.test(workflow) &&
    !/p\.version\s*!==\s*["']\d+\.\d+\.\d+["']/i.test(workflow)
    ? "pass"
    : "fail",
  "workflow:no-hardcoded-version",
  "Release workflow не должен содержать жёстко прошитую версию.",
);

add(
  workflow.includes("scripts/release-integrity.js")
    ? "pass"
    : "fail",
  "workflow:self-check",
  workflow.includes("scripts/release-integrity.js")
    ? "Workflow запускает release integrity check."
    : "Workflow не запускает scripts/release-integrity.js.",
);

add(
  workflow.includes("--publish never") &&
    workflow.includes("softprops/action-gh-release") &&
    workflow.includes("dist/*.exe") &&
    workflow.includes("dist/*.blockmap")
    ? "pass"
    : "fail",
  "workflow:artifacts",
  "Workflow должен собирать без автопубликации builder и загружать release assets явно.",
);

add(
  !/git tag -f|git push[^\n]*--force/i.test(guide)
    ? "pass"
    : "warn",
  "guide:no-force-tags",
  !/git tag -f|git push[^\n]*--force/i.test(guide)
    ? "Release guide не рекомендует force-push тегов."
    : "Release guide всё ещё содержит принудительную перезапись тегов.",
);

const counts = results.reduce(
  (summary, item) => {
    summary[item.status] += 1;
    return summary;
  },
  { pass: 0, warn: 0, fail: 0 },
);
const ok = counts.fail === 0 && (!strictMode || counts.warn === 0);
const report = {
  ok,
  strict: strictMode,
  tag: tag || null,
  generatedAt: new Date().toISOString(),
  counts,
  results,
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  for (const item of results) {
    const prefix = item.status === "pass" ? "OK" : item.status === "warn" ? "WARN" : "FAIL";
    const writer = item.status === "fail" ? console.error : item.status === "warn" ? console.warn : console.log;
    writer(`${prefix} release-integrity: ${item.message}`);
  }
  console.log(
    `Release integrity: ${counts.pass} OK, ${counts.warn} warnings, ${counts.fail} failures.`,
  );
}

if (!ok) process.exitCode = 1;
