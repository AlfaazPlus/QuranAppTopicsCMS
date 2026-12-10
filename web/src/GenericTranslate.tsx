import { useEffect, useMemo, useState } from "react";
import { get, set } from "idb-keyval";
import { checkPlaceholders } from "@shared/collections.js";
import { normalizeFile, validateFieldValue } from "@shared/translations.js";
import type { CollectionBundle, TextUnit } from "./collections";
import { MarkdownPreview } from "./MarkdownPreview";
import { useStore } from "./store";

type GenericDraft = Record<string, Record<string, string>>;

export function GenericTranslate({ bundle, onBackToTopics }: { bundle: CollectionBundle; onBackToTopics: () => void }) {
  const { lang, draft } = useStore();
  const [entries, setEntries] = useState<GenericDraft>({});
  const [selectedId, setSelectedId] = useState<string | null>(bundle.units[0]?.id ?? null);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"todo" | "done" | "all">("todo");
  const [previewField, setPreviewField] = useState<Record<string, boolean>>({});

  const storageKey = lang ? `collection:${bundle.config.id}:${lang}` : null;

  useEffect(() => {
    if (!storageKey) return;
    void get<GenericDraft>(storageKey).then((d) => setEntries(d ?? {}));
  }, [storageKey]);

  const persist = (next: GenericDraft) => {
    setEntries(next);
    if (storageKey) void set(storageKey, next);
  };

  const isDone = (u: TextUnit) => {
    const e = entries[u.id];
    const req = bundle.config.fields.find((f) => f.required)?.key ?? bundle.config.fields[0]?.key;
    return !!(e && req && e[req]?.trim()) || !!(lang && u.loc?.[lang]);
  };

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return bundle.units.filter((u) => {
      if (u.id === selectedId) return true;
      if (needle) {
        const hay = `${u.id} ${Object.values(u.source).join(" ")}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      const done = isDone(u);
      if (tab === "todo") return !done;
      if (tab === "done") return done;
      return true;
    });
  }, [bundle.units, entries, lang, q, tab, selectedId]);

  const current = bundle.units.find((u) => u.id === selectedId) ?? visible[0] ?? null;
  const pos = current ? visible.findIndex((u) => u.id === current.id) : -1;
  const prev = pos > 0 ? visible[pos - 1] : null;
  const next = pos >= 0 && pos < visible.length - 1 ? visible[pos + 1] : null;
  const doneCount = bundle.units.filter(isDone).length;
  const pct = bundle.units.length ? Math.round((doneCount / bundle.units.length) * 100) : 0;

  if (!lang || !draft) {
    return (
      <div className="empty">
        <p>Select or add a language first in Quranic Topics, then switch back to {bundle.config.name}.</p>
        <button className="primary" onClick={onBackToTopics}>
          Go to Topics
        </button>
      </div>
    );
  }

  const updateField = (unit: TextUnit, key: string, value: string) => {
    const cur = { ...(entries[unit.id] ?? {}), [key]: value, src: unit.h };
    const hasText = bundle.config.fields.some((f) => cur[f.key]?.trim());
    const nextMap = { ...entries };
    if (!hasText) delete nextMap[unit.id];
    else nextMap[unit.id] = cur;
    persist(nextMap);
  };

  const exportJson = () => {
    const normalized = normalizeFile(
      { schema: 1, lang, name: draft.name, dir: draft.dir, collection: bundle.config.id, translations: entries },
      bundle.config.fields,
    );
    const blob = new Blob([JSON.stringify(normalized, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bundle.config.id}-${lang}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="translate">
      <aside className="queue">
        <div className="queue-head">
          <div className="row" style={{ margin: "0 0 8px", justifyContent: "space-between" }}>
            <strong className="small">{bundle.config.name}</strong>
            <button className="link small" onClick={exportJson} disabled={!Object.keys(entries).length}>
              Export JSON
            </button>
          </div>
          <div className="progress-line">
            <b>{pct}%</b> translated
            <span className="muted">
              {doneCount} / {bundle.units.length}
            </span>
          </div>
          <div className="bar">
            <span className="seg-draft" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="tabs-row" role="tablist">
          {(["todo", "done", "all"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
              {t === "todo" ? "To do" : t === "done" ? "Done" : "All"}
            </button>
          ))}
        </div>

        <div className="queue-tools">
          <input placeholder="Search..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        <ul className="queue-list">
          {visible.slice(0, 400).map((u) => {
            const firstKey = bundle.config.fields[0]?.key ?? "title";
            const label = u.source[firstKey] || u.id;
            return (
              <li key={u.id}>
                <button className={current?.id === u.id ? "selected" : ""} onClick={() => setSelectedId(u.id)}>
                  <span className="q-title">{label}</span>
                  <span className={`q-status ${isDone(u) ? "st-draft" : "st-none"}`}>{isDone(u) ? "\u2713" : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <main className="bench">
        {current ? (
          <div
            className="workbench"
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && next) {
                e.preventDefault();
                setSelectedId(next.id);
              }
            }}
          >
            <div className="bench-bar">
              <div className="nav-btns">
                <button disabled={!prev} onClick={() => prev && setSelectedId(prev.id)}>
                  Previous
                </button>
                <span className="pos">{pos >= 0 ? `${pos + 1} / ${visible.length}` : ""}</span>
                <button className="primary" disabled={!next} onClick={() => next && setSelectedId(next.id)} title="Ctrl+Enter">
                  Next
                </button>
              </div>
              <code className="small">{current.id}</code>
            </div>

            {(current.meta?.arabic || current.meta?.reference || current.meta?.note) && (
              <div className="topic-meta">
                {current.meta.arabic && (
                  <div dir="rtl" style={{ fontSize: "1.25em", marginBottom: 4 }}>
                    {current.meta.arabic}
                  </div>
                )}
                {current.meta.reference && <div className="muted small">Ref: {current.meta.reference}</div>}
                {current.meta.note && <div className="muted small">{current.meta.note}</div>}
              </div>
            )}

            <div className="compare">
              <div className="col-head en">Source ({bundle.config.sourceLang})</div>
              <div className="col-head tr">{draft.name}</div>
              {bundle.config.fields.map((f) => {
                const src = current.source[f.key] ?? "";
                const val = entries[current.id]?.[f.key] ?? "";
                const qa = val ? validateFieldValue(val, f) : { errors: [], warnings: [] };
                const ph = val && f.checkPlaceholders ? checkPlaceholders(src, val) : { missing: [], extra: [] };
                const isPreview = !!previewField[f.key];
                return (
                  <div className="compare-row" key={f.key}>
                    <div className="src">
                      <div className="label">{f.label}</div>
                      <div className="text">
                        {f.type === "markdown" && src ? <MarkdownPreview text={src} /> : src || <i className="muted">Empty</i>}
                      </div>
                    </div>
                    <div className="dst">
                      <div className="label">
                        {f.label}
                        {f.required ? <span className="req"> required</span> : <span className="req"> optional</span>}
                        {f.maxLen && (
                          <small className={val.length >= f.maxLen ? "over" : val.length > f.maxLen * 0.8 ? "warn" : ""}>
                            {` ${val.length}/${f.maxLen}`}
                          </small>
                        )}
                        {f.type === "markdown" && (
                          <button
                            type="button"
                            className="link small"
                            style={{ marginLeft: 8 }}
                            onClick={() => setPreviewField((p) => ({ ...p, [f.key]: !p[f.key] }))}
                          >
                            {isPreview ? "Edit" : "Preview"}
                          </button>
                        )}
                      </div>
                      {isPreview ? (
                        <div className="md-box">
                          <MarkdownPreview text={val} dir={draft.dir} />
                        </div>
                      ) : f.type === "line" ? (
                        <input
                          className="big"
                          dir={draft.dir}
                          lang={lang}
                          value={val}
                          maxLength={f.maxLen}
                          placeholder={`Translate to ${draft.name}`}
                          onChange={(e) => updateField(current, f.key, e.target.value)}
                        />
                      ) : (
                        <textarea
                          dir={draft.dir}
                          lang={lang}
                          rows={f.type === "markdown" ? 8 : 4}
                          value={val}
                          maxLength={f.maxLen}
                          placeholder={`Translate to ${draft.name}`}
                          onChange={(e) => updateField(current, f.key, e.target.value)}
                        />
                      )}
                      {qa.errors.map((e) => (
                        <div key={e} className="qa-msg error">{e}</div>
                      ))}
                      {qa.warnings.map((w) => (
                        <div key={w} className="qa-msg warn">{w}</div>
                      ))}
                      {ph.missing.length > 0 && <div className="qa-msg warn">Missing placeholder: {ph.missing.join(", ")}</div>}
                      {ph.extra.length > 0 && <div className="qa-msg warn">Unexpected placeholder: {ph.extra.join(", ")}</div>}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bench-foot">
              <span className="muted">Saved automatically · Ctrl+Enter next</span>
            </div>
          </div>
        ) : (
          <div className="empty">
            <h2>No items</h2>
          </div>
        )}
      </main>
    </div>
  );
}
