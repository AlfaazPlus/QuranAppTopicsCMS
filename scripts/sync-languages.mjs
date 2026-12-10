// Additive sync of web/src/languages.ts from QuranApp composeResources values-* dirs.
// Codes come from values-* folders; native names prefer AppLanguageOptions.kt when present.
// Adds missing language codes; never removes or rewrites existing local entries.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./lib/db.mjs";

export const UPSTREAM_VALUES_API =
  "https://api.github.com/repos/AlfaazPlus/QuranApp/contents/shared/src/commonMain/composeResources?ref=master";

export const UPSTREAM_OPTIONS_URL =
  "https://raw.githubusercontent.com/AlfaazPlus/QuranApp/master/shared/src/commonMain/kotlin/com/quranapp/android/locale/AppLanguageOptions.kt";

const LANGUAGES_PATH = path.join(ROOT, "web", "src", "languages.ts");

/** Language codes that use RTL script direction. */
const RTL = new Set(["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"]);

const SKIP_DIRS = new Set(["night"]);
const SKIP_CODES = new Set(["default", "en"]);

const OPTION_RE = /AppLanguageOption\(\s*"([^"]+)"\s*,\s*"([^"]*)"/g;
const ENTRY_RE =
  /L\(\s*"([^"]+)"\s*,\s*"((?:\\.|[^"\\])*)"\s*,\s*"((?:\\.|[^"\\])*)"(?:\s*,\s*"(ltr|rtl)")?\s*\)/g;

/**
 * Android resource qualifiers → BCP 47 tags used by the CMS / AppLanguageOptions.
 * @param {string} qualifier  e.g. "zh-rCN", "id", "in"
 */
export function normalizeQualifier(qualifier) {
  let q = qualifier.trim();
  if (!q || SKIP_DIRS.has(q)) return null;
  // values-zh-rCN → zh-CN
  q = q.replace(/-r/g, "-");
  // Legacy Android Indonesian
  if (q === "in") q = "id";
  if (SKIP_CODES.has(q)) return null;
  return q;
}

/**
 * @param {{ name: string, type?: string }[]} entries  GitHub contents API rows
 * @returns {string[]} normalized language codes, sorted uniquely
 */
export function parseValuesDirs(entries) {
  const codes = new Set();
  for (const e of entries) {
    if (e.type && e.type !== "dir") continue;
    const m = String(e.name || "").match(/^values-(.+)$/);
    if (!m) continue;
    const code = normalizeQualifier(m[1]);
    if (code) codes.add(code);
  }
  return [...codes].sort((a, b) => a.localeCompare(b));
}

/**
 * @param {string} source
 * @returns {Map<string, string>} code → native name
 */
export function parseUpstreamOptions(source) {
  const out = new Map();
  for (const m of source.matchAll(OPTION_RE)) {
    const code = m[1];
    if (SKIP_CODES.has(code)) continue;
    out.set(code, m[2]);
  }
  return out;
}

/**
 * @param {string} source
 * @returns {{ code: string, name: string, native: string, dir: "ltr" | "rtl" }[]}
 */
export function parseLocalLanguages(source) {
  const out = [];
  for (const m of source.matchAll(ENTRY_RE)) {
    out.push({
      code: m[1],
      name: m[2],
      native: m[3],
      dir: m[4] === "rtl" ? "rtl" : "ltr",
    });
  }
  return out;
}

/**
 * @param {string} code
 * @param {"en" | string} locale
 */
export function displayName(code, locale = "en") {
  try {
    const dn = new Intl.DisplayNames([locale], { type: "language" });
    const name = dn.of(code);
    if (name && name !== code) return name;
  } catch {
    // Invalid / unknown tag — fall through.
  }
  return code;
}

export function englishName(code) {
  return displayName(code, "en");
}

/**
 * Prefer AppLanguageOptions native; else the language's self-name via Intl.
 * @param {string} code
 * @param {Map<string, string>} optionNatives
 */
export function nativeName(code, optionNatives) {
  return optionNatives.get(code) || displayName(code, code);
}

/**
 * @param {string} code
 * @returns {"ltr" | "rtl"}
 */
export function dirFor(code) {
  const base = code.split("-")[0].toLowerCase();
  return RTL.has(base) ? "rtl" : "ltr";
}

/**
 * @param {{ code: string, name: string, native: string, dir: "ltr" | "rtl" }[]} langs
 */
export function formatLanguagesTs(langs) {
  const lines = langs.map((l) => {
    const args =
      l.dir === "rtl"
        ? `"${l.code}", "${l.name}", "${l.native}", "rtl"`
        : `"${l.code}", "${l.name}", "${l.native}"`;
    return `  L(${args}),`;
  });

  return `export interface LangInfo {
  code: string;
  name: string;
  dir: "ltr" | "rtl";
  native?: string;
}

// Mirrors QuranApp composeResources values-* (+ AppLanguageOptions.kt for native names).
// English is the source text, so it is omitted.
const L = (code: string, name: string, native: string, dir: "ltr" | "rtl" = "ltr"): LangInfo => ({ code, name, native, dir });

export const COMMON_LANGUAGES: LangInfo[] = [
${lines.join("\n")}
];
`;
}

/**
 * @param {{ code: string, name: string, native: string, dir: "ltr" | "rtl" }[]} local
 * @param {{ code: string, native: string }[]} upstream
 */
export function mergeLanguages(local, upstream) {
  const byCode = new Map(local.map((l) => [l.code, l]));
  const added = [];

  for (const u of upstream) {
    if (byCode.has(u.code)) continue;
    const entry = {
      code: u.code,
      name: englishName(u.code),
      native: u.native,
      dir: dirFor(u.code),
    };
    byCode.set(u.code, entry);
    added.push(u.code);
  }

  const merged = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
  return { merged, added };
}

function writeOutput(changed) {
  const out = process.env.GITHUB_OUTPUT;
  if (!out) return;
  fs.appendFileSync(out, `changed=${changed}\n`);
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "ontology-explorer-sync-languages",
    },
  });
  if (!res.ok) {
    throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  const [entries, optionsRes] = await Promise.all([
    fetchJson(UPSTREAM_VALUES_API),
    fetch(UPSTREAM_OPTIONS_URL),
  ]);

  if (!Array.isArray(entries)) {
    console.error("Unexpected GitHub contents response for composeResources.");
    process.exit(1);
  }
  if (!optionsRes.ok) {
    console.error(`GET ${UPSTREAM_OPTIONS_URL} failed: HTTP ${optionsRes.status}`);
    process.exit(1);
  }

  const codes = parseValuesDirs(entries);
  if (!codes.length) {
    console.error("Found 0 values-* language dirs upstream; aborting.");
    process.exit(1);
  }

  const optionNatives = parseUpstreamOptions(await optionsRes.text());
  const upstream = codes.map((code) => ({
    code,
    native: nativeName(code, optionNatives),
  }));

  const localSource = fs.readFileSync(LANGUAGES_PATH, "utf8");
  const local = parseLocalLanguages(localSource);
  if (!local.length) {
    console.error(`Parsed 0 languages from ${LANGUAGES_PATH}; aborting.`);
    process.exit(1);
  }

  const { merged, added } = mergeLanguages(local, upstream);
  const next = formatLanguagesTs(merged);
  const changed = next !== localSource;

  if (changed) {
    fs.writeFileSync(LANGUAGES_PATH, next);
    console.log(`added=${added.join(",") || "(reorder/format only)"}\n  wrote ${LANGUAGES_PATH}`);
  } else {
    console.log(`unchanged (${codes.length} upstream values-* langs)`);
  }

  writeOutput(changed);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await main();
