import { useEffect, useMemo, useRef, useState } from "react";
import { get, set } from "idb-keyval";
import { checkPlaceholders, extractPlaceholders } from "@shared/collections.js";
import { normalizeFile, validateFieldValue } from "@shared/translations.js";
import { TOPICS_CONFIG, type CollectionBundle, type CollectionConfig, type TextUnit } from "./collections";
import { MarkdownPreview } from "./MarkdownPreview";
import { breadcrumb, childrenOf, parentsByLens, relatedOf, siblingsOf } from "./relations";
import { RichText } from "./RichText";
import { statusOf, useStore, type Field } from "./store";

type StatusFilter = "todo" | "review" | "draft" | "published" | "all";

interface EditorItem {
  id: string;
  title: string;
  path?: { id: string; title: string }[];
  source: Record<string, string>;
  appValues?: Record<string, string>;
  status: "draft" | "stale" | "app" | "none";
  rawTopic?: ReturnType<typeof useStore>["idx"]["snap"]["topics"][number];
  rawUnit?: TextUnit;
}

export function Editor({
  collectionId,
  bundle,
  itemKey,
  onPickItem,
  onBackToLanguages,
}: {
  collectionId: string;
  bundle?: CollectionBundle;
  itemKey: string | null;
  onPickItem: (id: string | null) => void;
  onBackToLanguages: () => void;
}) {
  const { idx, lang, draft, setField, removeEntry, published } = useStore();
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("todo");
  const [typeFilter, setTypeFilter] = useState("");
  const [genericEntries, setGenericEntries] = useState<Record<string, Record<string, string>>>({});
  const [previewField, setPreviewField] = useState<Record<string, boolean>>({});
  const [activeId, setActiveId] = useState<string | null>(itemKey);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (itemKey) setActiveId(itemKey);
  }, [itemKey]);

  const isTopics = collectionId === "topics" || !bundle;
  const config: CollectionConfig = isTopics
    ? { ...TOPICS_CONFIG, fields: TOPICS_CONFIG.fields.slice(0, 2) }
    : bundle.config;

  const storageKey = !isTopics && lang ? `collection:${config.id}:${lang}` : null;
  useEffect(() => {
    if (!storageKey) return;
    void get<Record<string, Record<string, string>>>(storageKey).then((d) => setGenericEntries(d ?? {}));
  }, [storageKey]);

  const pubForLang = lang ? published[lang]?.translations : undefined;

  const allItems = useMemo<EditorItem[]>(() => {
    if (!lang) return [];
    if (isTopics) {
      return idx.snap.topics
        .filter((t) => t.slug)
        .sort((a, b) => b.ayahs - a.ayahs || a.title.localeCompare(b.title))
        .map((t) => {
          const slug = t.slug as string;
          const pub = pubForLang?.[slug];
          const app = t.loc?.[lang];
          const baseStatus = statusOf(t, lang, draft);
          const status = baseStatus === "none" && pub?.title ? "app" : baseStatus;
          const existing = app
            ? { title: app.title, short_description: app.short ?? "" }
            : pub?.title
              ? { title: pub.title, short_description: pub.short_description ?? "" }
              : undefined;
          const chain = breadcrumb(idx, t.id)
            .filter((p) => p.slug)
            .map((p) => ({ id: p.slug as string, title: p.title }));
          return {
            id: slug,
            title: t.title,
            path: chain.length ? chain : undefined,
            source: { title: t.title, short_description: t.short ?? "" },
            appValues: existing,
            status,
            rawTopic: t,
          };
        });
    }
    return bundle!.units.map((u) => {
      const e = genericEntries[u.id];
      const req = config.fields.find((f) => f.required)?.key ?? config.fields[0]?.key;
      const hasDraft = !!(e && req && e[req]?.trim());
      const app = u.loc?.[lang];
      const status = hasDraft ? (e.src && e.src !== u.h ? "stale" : "draft") : app ? "app" : "none";
      const firstKey = config.fields[0]?.key ?? "title";
      return {
        id: u.id,
        title: u.source[firstKey] || u.id,
        source: u.source,
        appValues: app,
        status,
        rawUnit: u,
      };
    });
  }, [isTopics, idx, lang, draft, pubForLang, bundle, genericEntries, config.fields]);

  const topicTypes = useMemo(
    () => (isTopics ? [...new Set(idx.snap.topics.map((t) => t.type))].sort() : []),
    [isTopics, idx],
  );

  const counts = useMemo(() => {
    let todo = 0, stale = 0, draftCount = 0, publishedCount = 0;
    for (const it of allItems) {
      if (it.status === "none") todo++;
      else if (it.status === "stale") stale++;
      else if (it.status === "draft") draftCount++;
      else if (it.status === "app") publishedCount++;
    }
    return {
      todo,
      stale,
      draft: draftCount,
      published: publishedCount,
      done: draftCount + publishedCount,
      total: allItems.length,
    };
  }, [allItems]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return allItems.filter((it) => {
      // Always keep the currently open item in place while editing so typing never jumps to the next item.
      if (activeId && it.id === activeId) return true;
      if (isTopics && typeFilter && it.rawTopic?.type !== typeFilter) return false;
      if (needle && !it.title.toLowerCase().includes(needle) && !it.id.toLowerCase().includes(needle)) return false;
      if (statusFilter === "todo") return it.status === "none" || it.status === "stale";
      if (statusFilter === "review") return it.status === "stale";
      if (statusFilter === "draft") return it.status === "draft";
      if (statusFilter === "published") return it.status === "app";
      return true;
    });
  }, [allItems, activeId, isTopics, typeFilter, q, statusFilter]);

  // Pin the first visible item as activeId when none is selected yet.
  useEffect(() => {
    if (!activeId && visible[0]) {
      setActiveId(visible[0].id);
    }
  }, [activeId, visible]);

  const current = (activeId ? allItems.find((i) => i.id === activeId) : null) ?? visible[0] ?? null;
  const pos = current ? visible.findIndex((i) => i.id === current.id) : -1;
  const prev = pos > 0 ? visible[pos - 1] : null;
  const next = pos >= 0 && pos < visible.length - 1 ? visible[pos + 1] : null;

  const selectItem = (id: string) => {
    setActiveId(id);
    onPickItem(id);
  };

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>("[data-current='true']");
    el?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);

  if (!lang || !draft) {
    return (
      <div className="empty">
        <p>No language selected.</p>
        <button className="primary" onClick={onBackToLanguages}>
          Choose a language
        </button>
      </div>
    );
  }

  const getValues = (it: EditorItem): Record<string, string> => {
    if (isTopics) return (draft.translations[it.id] as Record<string, string>) ?? {};
    return genericEntries[it.id] ?? {};
  };

  const updateValue = (it: EditorItem, key: string, value: string) => {
    if (isTopics && it.rawTopic) {
      setField(it.rawTopic, key as Field, value);
      return;
    }
    if (!it.rawUnit || !storageKey) return;
    const cur = { ...(genericEntries[it.id] ?? {}), [key]: value, src: it.rawUnit.h };
    const hasText = config.fields.some((f) => cur[f.key]?.trim());
    const nextMap = { ...genericEntries };
    if (!hasText) delete nextMap[it.id];
    else nextMap[it.id] = cur;
    setGenericEntries(nextMap);
    void set(storageKey, nextMap);
  };

  const clearEntry = (it: EditorItem) => {
    if (isTopics) {
      removeEntry(it.id);
      return;
    }
    if (!storageKey) return;
    const nextMap = { ...genericEntries };
    delete nextMap[it.id];
    setGenericEntries(nextMap);
    void set(storageKey, nextMap);
  };

  const exportGeneric = () => {
    const normalized = normalizeFile(
      { schema: 1, lang, name: draft.name, dir: draft.dir, collection: config.id, translations: genericEntries },
      config.fields,
    );
    const blob = new Blob([JSON.stringify(normalized, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${config.id}-${lang}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const pct = counts.total ? Math.round((counts.done / counts.total) * 100) : 0;
  const curValues = current ? getValues(current) : {};
  const hasDraftEntry = current
    ? isTopics
      ? !!draft.translations[current.id]
      : !!genericEntries[current.id]
    : false;

  const statusLabel = (s: EditorItem["status"]) =>
    s === "none" ? "Untranslated" : s === "stale" ? "Needs review" : s === "app" ? "Published" : "Draft";

  const getTopicTr = (slug: string | null | undefined): string => {
    if (!slug) return "";
    return (
      draft.translations[slug]?.title?.trim() ||
      idx.bySlug.get(slug)?.loc?.[lang]?.title?.trim() ||
      pubForLang?.[slug]?.title?.trim() ||
      ""
    );
  };

  const topicCtx = useMemo(() => {
    const t = current?.rawTopic;
    if (!t) return null;
    const parents = parentsByLens(idx, t.id);
    const siblings = siblingsOf(idx, t.id);
    const children = childrenOf(idx, t.id);
    const related = relatedOf(idx, t.id);
    const indexParent = parents.find((p) => p.lens === "parent")?.topic ?? null;
    const needsContext =
      !!indexParent ||
      /^[a-z]/.test(t.title) ||
      (!t.short && (parents.length > 0 || siblings.length > 0));
    return { parents, siblings, children, related, indexParent, needsContext };
  }, [idx, current?.rawTopic]);

  return (
    <div className="translate">
      <aside className="queue">
        <div className="queue-head">
          <div className="row" style={{ margin: "0 0 8px", justifyContent: "space-between" }}>
            <button className="link small" onClick={onBackToLanguages}>
              ← {config.name} · {draft.name}
            </button>
            {!isTopics && (
              <button className="link small" onClick={exportGeneric} disabled={!Object.keys(genericEntries).length}>
                Export .json
              </button>
            )}
          </div>
          <div className="progress-line">
            <b>{pct}%</b>
            <span className="muted small">
              {counts.done} / {counts.total}
            </span>
          </div>
          <div className="bar">
            <span className="seg-draft" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="queue-tools">
          <input placeholder="Filter..." value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} aria-label="Filter by status">
            <option value="todo">To do ({counts.todo + counts.stale})</option>
            {counts.stale > 0 && <option value="review">Review ({counts.stale})</option>}
            <option value="draft">Draft ({counts.draft})</option>
            <option value="published">Published ({counts.published})</option>
            <option value="all">All ({counts.total})</option>
          </select>
          {isTopics && (
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by type">
              <option value="">Type</option>
              {topicTypes.map((t) => (
                <option key={t} value={t}>
                  {t.replace("_", " ")}
                </option>
              ))}
            </select>
          )}
        </div>

        <ul className="queue-list" ref={listRef}>
          {visible.slice(0, 400).map((it) => {
            const isCurrent = current?.id === it.id;
            return (
              <li key={it.id}>
                <button className={isCurrent ? "selected" : ""} data-current={isCurrent} onClick={() => selectItem(it.id)}>
                  <span className="q-title">{it.title}</span>
                  {it.status !== "none" && (
                    <span className={`q-badge st-${it.status}`}>
                      {it.status === "stale" ? "Review" : it.status === "app" ? "Published" : "Draft"}
                    </span>
                  )}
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
            key={`${lang}:${current.id}`}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && next) {
                e.preventDefault();
                selectItem(next.id);
              } else if (e.altKey && e.key === "ArrowDown" && next) {
                e.preventDefault();
                selectItem(next.id);
              } else if (e.altKey && e.key === "ArrowUp" && prev) {
                e.preventDefault();
                selectItem(prev.id);
              }
            }}
          >
            <div className="cms-entry-head">
              <div style={{ width: "100%" }}>
                <div className="row" style={{ margin: 0, justifyContent: "space-between" }}>
                  <div className="cms-entry-meta">
                    <span className={`pill pill-${current.status}`}>{statusLabel(current.status)}</span>
                    {current.path && (
                      <span className="muted small path-trail">
                        {current.path.map((p, i) => {
                          const ptr = getTopicTr(p.id);
                          return (
                            <span key={p.id}>
                              {i > 0 && <span className="sep"> › </span>}
                              <button type="button" className="link small" onClick={() => selectItem(p.id)} title="Open parent topic">
                                {p.title}
                              </button>
                              {ptr ? (
                                <span className="trail-tr" dir={draft.dir}> ({ptr})</span>
                              ) : (
                                <span className="trail-miss"> (missing)</span>
                              )}
                            </span>
                          );
                        })}
                        <span className="sep"> › </span>
                        <b>{current.title}</b>
                      </span>
                    )}
                  </div>
                  <span className="muted small">Auto-saved</span>
                </div>
                <h2 style={{ margin: "6px 0 0", fontSize: "1.25rem" }}>{current.title}</h2>
                {current.rawTopic?.desc && (
                  <p className="muted small" style={{ margin: "6px 0 0", lineHeight: 1.5 }}>
                    <RichText text={current.rawTopic.desc} onTopic={selectItem} />
                  </p>
                )}
              </div>
            </div>

            {current.status === "stale" && (
              <div className="note warn">Source text changed since this was translated. Review and edit to confirm.</div>
            )}
            {current.appValues && !hasDraftEntry && (
              <div className="note info">
                <span>
                  Published ({draft.name}): <b dir={draft.dir}>{current.appValues[config.fields[0].key]}</b>
                </span>
                <button
                  onClick={() => {
                    for (const f of config.fields) {
                      const v = current.appValues?.[f.key];
                      if (v) updateValue(current, f.key, v);
                    }
                  }}
                >
                  Edit published
                </button>
              </div>
            )}

            <div className="compare">
              <div className="col-head en">Source ({config.sourceLang})</div>
              <div className="col-head tr">{draft.name} ({lang})</div>
              {config.fields.map((f, idxField) => {
                const src = current.source[f.key] ?? "";
                const val = curValues[f.key] ?? "";
                const qa = val ? validateFieldValue(val, f) : { errors: [], warnings: [] };
                const ph = val && f.checkPlaceholders ? checkPlaceholders(src, val) : { missing: [], extra: [] };
                const isPreview = !!previewField[f.key];
                const rowsN = Math.min(10, Math.max(3, Math.ceil((src.length || 100) / 70)));

                return (
                  <div className="compare-row" key={f.key}>
                    <div className={`src ${f.type === "line" ? "big" : ""}`}>
                      <div className="label">{f.label}</div>
                      <div className="text">
                        {f.type === "markdown" && src ? (
                          <MarkdownPreview text={src} />
                        ) : isTopics && src ? (
                          <RichText text={src} onTopic={selectItem} />
                        ) : src ? (
                          src
                        ) : (
                          <i className="muted">Empty</i>
                        )}
                      </div>
                      {f.checkPlaceholders &&
                        (() => {
                          const tokens = extractPlaceholders(src);
                          if (!tokens.length) return null;
                          return (
                            <div className="ph-chips">
                              {tokens.map((tok) => (
                                <button
                                  key={tok}
                                  type="button"
                                  className="ph-chip"
                                  title="Click to insert placeholder"
                                  onClick={() => updateValue(current, f.key, `${val}${val && !val.endsWith(" ") ? " " : ""}${tok}`)}
                                >
                                  {tok}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                    </div>
                    <div className="dst">
                      <div className="label">
                        {f.label}
                        {f.required && <span className="req"> *</span>}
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
                          autoFocus={idxField === 0}
                          maxLength={f.maxLen}
                          placeholder={`Translate to ${draft.name}`}
                          onChange={(e) => updateValue(current, f.key, e.target.value)}
                        />
                      ) : (
                        <textarea
                          dir={draft.dir}
                          lang={lang}
                          rows={rowsN}
                          value={val}
                          maxLength={f.maxLen}
                          placeholder={`Translate to ${draft.name}`}
                          onChange={(e) => updateValue(current, f.key, e.target.value)}
                        />
                      )}
                      {qa.errors.map((e) => (
                        <div key={e} className="qa-msg error">{e}</div>
                      ))}
                      {f.key === "title" && topicCtx?.indexParent && (
                        <div className="index-preview muted small" dir={draft.dir}>
                          <span>In index: </span>
                          <b>{getTopicTr(topicCtx.indexParent.slug) || topicCtx.indexParent.title}</b>
                          <span> › {val || "…"}</span>
                        </div>
                      )}
                      {qa.warnings.map((w) => (
                        <div key={w} className="qa-msg warn">{w}</div>
                      ))}
                      {ph.missing.length > 0 && <div className="qa-msg warn">Missing: {ph.missing.join(", ")}</div>}
                      {ph.extra.length > 0 && <div className="qa-msg warn">Extra: {ph.extra.join(", ")}</div>}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bench-foot">
              <div className="bench-actions">
                <button type="button" disabled={!prev} onClick={() => prev && selectItem(prev.id)}>
                  Previous
                </button>
                <span className="pos">{pos >= 0 ? `${pos + 1} / ${visible.length}` : ""}</span>
                <button
                  type="button"
                  className="primary"
                  disabled={!next}
                  onClick={() => next && selectItem(next.id)}
                  title="Ctrl+Enter"
                >
                  Save &amp; Next
                </button>
              </div>
              <div className="bench-actions">
                <button
                  type="button"
                  onClick={() => {
                    for (const f of config.fields) {
                      const s = current.source[f.key];
                      if (s && !curValues[f.key]) updateValue(current, f.key, s);
                    }
                  }}
                >
                  Copy source
                </button>
                {hasDraftEntry && (
                  <button type="button" className="ghost danger" onClick={() => clearEntry(current)}>
                    Clear
                  </button>
                )}
              </div>
            </div>

            {topicCtx &&
              (topicCtx.parents.length > 0 ||
                topicCtx.siblings.length > 0 ||
                topicCtx.children.length > 0 ||
                topicCtx.related.length > 0) && (
                <details className="subtopics ctx-details" open={topicCtx.needsContext}>
                  <summary>
                    Context
                    {current.rawTopic?.type ? ` · ${current.rawTopic.type.replace("_", " ")}` : ""}
                    {topicCtx.siblings.length > 0 ? ` · ${topicCtx.siblings.length} sibling${topicCtx.siblings.length === 1 ? "" : "s"}` : ""}
                    {topicCtx.children.length > 0 ? ` · ${topicCtx.children.length} subtopic${topicCtx.children.length === 1 ? "" : "s"}` : ""}
                    {topicCtx.related.length > 0 ? ` · ${topicCtx.related.length} related` : ""}
                  </summary>
                  <div className="ctx-groups">
                    {topicCtx.parents.length > 0 && (
                      <div className="ctx-row">
                        <span className="ctx-label">Under</span>
                        <div className="sub-chips">
                          {topicCtx.parents.map(({ lens, topic: p }) => {
                            const tr = getTopicTr(p.slug);
                            return (
                              <button
                                key={`${lens}:${p.id}`}
                                type="button"
                                className="ctx-chip"
                                disabled={!p.slug}
                                onClick={() => p.slug && selectItem(p.slug)}
                                title={`${lens} parent`}
                              >
                                <small className="ctx-lens">{lens === "parent" ? "index" : lens}</small>
                                <span>{p.title}</span>
                                {tr && <span className="ctx-tr" dir={draft.dir}>{tr}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {topicCtx.siblings.length > 0 && (
                      <div className="ctx-row">
                        <span className="ctx-label">Siblings</span>
                        <div className="sub-chips">
                          {topicCtx.siblings.slice(0, 12).map((s) => {
                            const tr = getTopicTr(s.slug);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                className="ctx-chip"
                                disabled={!s.slug}
                                onClick={() => s.slug && selectItem(s.slug)}
                              >
                                <span>{s.title}</span>
                                {tr && <span className="ctx-tr" dir={draft.dir}>{tr}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {topicCtx.children.length > 0 && (
                      <div className="ctx-row">
                        <span className="ctx-label">Subtopics</span>
                        <div className="sub-chips">
                          {topicCtx.children.slice(0, 12).map((c) => {
                            const tr = getTopicTr(c.slug);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                className="ctx-chip"
                                disabled={!c.slug}
                                onClick={() => c.slug && selectItem(c.slug)}
                              >
                                <span>{c.title}</span>
                                {tr && <span className="ctx-tr" dir={draft.dir}>{tr}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {topicCtx.related.length > 0 && (
                      <div className="ctx-row">
                        <span className="ctx-label">Related</span>
                        <div className="sub-chips">
                          {topicCtx.related.slice(0, 10).map((r) => {
                            const tr = getTopicTr(r.slug);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                className="ctx-chip"
                                disabled={!r.slug}
                                onClick={() => r.slug && selectItem(r.slug)}
                              >
                                <span>{r.title}</span>
                                {tr && <span className="ctx-tr" dir={draft.dir}>{tr}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </details>
              )}
          </div>
        ) : (
          <div className="empty">
            <h2>All done</h2>
            <p className="muted">Nothing left in this tab.</p>
          </div>
        )}
      </main>
    </div>
  );
}
