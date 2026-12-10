// Collection descriptors for multi-type text translation.
// Keeps "topics" as the default collection while supporting UI strings,
// verses/tafsir, hadith/duas, and structured articles.

/**
 * @typedef {"line" | "text" | "markdown"} FieldType
 * @typedef {"ontology" | "quran_ayah" | "hadith" | "article" | "ui_key"} ContextKind
 *
 * @typedef {Object} FieldSpec
 * @property {string} key
 * @property {string} label
 * @property {FieldType} type
 * @property {number} [maxLen]
 * @property {boolean} [required]
 * @property {boolean} [checkPlaceholders]
 *
 * @typedef {Object} CollectionConfig
 * @property {string} id
 * @property {string} name
 * @property {string} sourceLang
 * @property {ContextKind} contextKind
 * @property {FieldSpec[]} fields
 */

/** @type {CollectionConfig} */
export const TOPICS_COLLECTION = {
  id: "topics",
  name: "Quranic Topics",
  sourceLang: "en",
  contextKind: "ontology",
  fields: [
    { key: "title", label: "Title", type: "line", maxLen: 150, required: true },
    { key: "short_description", label: "Short description", type: "text", maxLen: 500 },
    { key: "description", label: "Description", type: "text", maxLen: 2000 },
  ],
};

/** Built-in templates for future text types. */
/** @type {Record<string, CollectionConfig>} */
export const COLLECTION_TEMPLATES = {
  topics: TOPICS_COLLECTION,
  ui_strings: {
    id: "ui_strings",
    name: "UI Strings",
    sourceLang: "en",
    contextKind: "ui_key",
    fields: [{ key: "value", label: "Translation", type: "text", maxLen: 500, required: true, checkPlaceholders: true }],
  },
  tafsir: {
    id: "tafsir",
    name: "Verses & Tafsir",
    sourceLang: "en",
    contextKind: "quran_ayah",
    fields: [{ key: "body", label: "Commentary", type: "markdown", maxLen: 10000, required: true }],
  },
  hadith_duas: {
    id: "hadith_duas",
    name: "Hadith & Duas",
    sourceLang: "ar",
    contextKind: "hadith",
    fields: [
      { key: "title", label: "Title", type: "line", maxLen: 200, required: true },
      { key: "translation", label: "Translation", type: "text", maxLen: 4000, required: true },
      { key: "note", label: "Reference / Note", type: "text", maxLen: 1000 },
    ],
  },
  articles: {
    id: "articles",
    name: "Articles & Guides",
    sourceLang: "en",
    contextKind: "article",
    fields: [
      { key: "title", label: "Title", type: "line", maxLen: 200, required: true },
      { key: "summary", label: "Summary", type: "text", maxLen: 600 },
      { key: "body", label: "Body (Markdown)", type: "markdown", maxLen: 20000, required: true },
    ],
  },
};

/**
 * Extract placeholder tokens like {count}, %s, %1$s from a string.
 * @param {string} s
 * @returns {string[]}
 */
export function extractPlaceholders(s) {
  if (!s) return [];
  const matches = s.match(/\{[a-zA-Z0-9_]+\}|%(?:\d+\$)?[sdifux]/g);
  return matches ? [...new Set(matches)].sort() : [];
}

/**
 * Compare placeholders between source and translated strings.
 * @param {string} source
 * @param {string} target
 * @returns {{ missing: string[], extra: string[] }}
 */
export function checkPlaceholders(source, target) {
  const src = new Set(extractPlaceholders(source));
  const tgt = new Set(extractPlaceholders(target));
  const missing = [...src].filter((p) => !tgt.has(p));
  const extra = [...tgt].filter((p) => !src.has(p));
  return { missing, extra };
}
