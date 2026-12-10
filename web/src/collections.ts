import { COLLECTION_TEMPLATES, TOPICS_COLLECTION } from "@shared/collections.js";

export type FieldType = "line" | "text" | "markdown";
export type ContextKind = "ontology" | "quran_ayah" | "hadith" | "article" | "ui_key";

export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  maxLen?: number;
  required?: boolean;
  checkPlaceholders?: boolean;
}

export interface CollectionConfig {
  id: string;
  name: string;
  sourceLang: string;
  contextKind: ContextKind;
  fields: FieldSpec[];
}

export interface TextUnit {
  id: string;
  source: Record<string, string>;
  h: string;
  meta?: {
    subtitle?: string;
    arabic?: string;
    reference?: string;
    note?: string;
    tags?: string[];
  };
  loc?: Record<string, Record<string, string>>;
}

export interface CollectionBundle {
  config: CollectionConfig;
  units: TextUnit[];
}

export const TOPICS_CONFIG = TOPICS_COLLECTION as CollectionConfig;
export const TEMPLATES = COLLECTION_TEMPLATES as Record<string, CollectionConfig>;

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function hashSource(source: Record<string, string>, fields: FieldSpec[]): string {
  return fnv1a(fields.map((f) => source[f.key] ?? "").join("\u0000"));
}

export function parseCollectionBundle(text: string): { ok: true; bundle: CollectionBundle } | { ok: false; error: string } {
  let raw: any;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (e) {
    return { ok: false, error: `Invalid JSON: ${(e as Error).message}` };
  }
  if (!raw || typeof raw !== "object" || !raw.config || !Array.isArray(raw.units)) {
    return { ok: false, error: 'Expected { "config": { id, name, fields, ... }, "units": [...] }' };
  }
  const cfg = raw.config as CollectionConfig;
  if (!cfg.id || !cfg.name || !Array.isArray(cfg.fields) || cfg.fields.length === 0) {
    return { ok: false, error: "Collection config requires id, name, and at least one field." };
  }
  const units: TextUnit[] = [];
  for (const u of raw.units) {
    if (!u || typeof u.id !== "string" || !u.source || typeof u.source !== "object") continue;
    units.push({
      id: u.id,
      source: u.source,
      h: typeof u.h === "string" ? u.h : hashSource(u.source, cfg.fields),
      meta: u.meta,
      loc: u.loc,
    });
  }
  if (!units.length) return { ok: false, error: "No valid text units found in collection." };
  return { ok: true, bundle: { config: cfg, units } };
}
