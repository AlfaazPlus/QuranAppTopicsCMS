import { useMemo, useRef, useState } from "react";
import { normalizeFile, validateTranslationFile } from "@shared/translations.js";
import { useStore, type DraftEntry, type DraftFile } from "./store";

type Kind = "new" | "update" | "unchanged";
type Filter = "changes" | "new" | "update" | "stale" | "all";

interface ReviewItem {
  slug: string;
  enTitle: string;
  enShort?: string;
  current?: { title?: string; short?: string };
  proposed: DraftEntry;
  kind: Kind;
  stale: boolean;
}

export function Review() {
  const { idx, importText, draft, published, entryCount } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<DraftFile | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("changes");
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState("");
  const [dragging, setDragging] = useState(false);

  const topicsBySlug = useMemo(() => new Map([...idx.bySlug].map(([s, t]) => [s, { h: t.h }])), [idx]);

  const currentFor = (slug: string, langCode: string) => {
    const topic = idx.bySlug.get(slug);
    const app = topic?.loc?.[langCode];
    if (app) return { title: app.title, short: app.short };
    const pub = published[langCode]?.translations?.[slug];
    if (pub?.title) return { title: pub.title, short: pub.short_description };
    return undefined;
  };

  const loadJson = (text: string) => {
    setNotice(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch (e) {
      setIncoming(null);
      setErrors([`Invalid JSON: ${(e as Error).message}`]);
      return;
    }
    const res = validateTranslationFile(parsed, { topicsBySlug });
    if (res.errors.length) {
      setIncoming(null);
      setErrors(res.errors);
      return;
    }
    const file = normalizeFile(parsed) as DraftFile;
    setErrors([]);
    setIncoming(file);

    const initial = new Set<string>();
    for (const [slug, entry] of Object.entries(file.translations)) {
      const cur = currentFor(slug, file.lang);
      const same = cur && cur.title === entry.title && (cur.short ?? "") === (entry.short_description ?? "");
      if (!same) initial.add(slug);
    }
    setAccepted(initial);
  };

  const items = useMemo<ReviewItem[]>(() => {
    if (!incoming) return [];
    const out: ReviewItem[] = [];
    for (const [slug, proposed] of Object.entries(incoming.translations)) {
      const topic = idx.bySlug.get(slug);
      if (!topic) continue;
      const cur = currentFor(slug, incoming.lang);
      const same = cur && cur.title === proposed.title && (cur.short ?? "") === (proposed.short_description ?? "");
      const kind: Kind = !cur ? "new" : same ? "unchanged" : "update";
      const stale = !!proposed.src && proposed.src !== topic.h;
      out.push({
        slug,
        enTitle: topic.title,
        enShort: topic.short,
        current: cur,
        proposed,
        kind,
        stale,
      });
    }
    return out;
  }, [incoming, idx, published]);

  const counts = useMemo(() => {
    let n = 0, u = 0, s = 0, un = 0;
    for (const it of items) {
      if (it.kind === "new") n++;
      else if (it.kind === "update") u++;
      else un++;
      if (it.stale) s++;
    }
    return { new: n, update: u, stale: s, unchanged: un, changes: n + u };
  }, [items]);

  const visible = useMemo(() => {
    return items.filter((it) => {
      if (filter === "changes") return it.kind !== "unchanged";
      if (filter === "new") return it.kind === "new";
      if (filter === "update") return it.kind === "update";
      if (filter === "stale") return it.stale;
      return true;
    });
  }, [items, filter]);

  const buildAcceptedFile = (): DraftFile | null => {
    if (!incoming) return null;
    const translations: Record<string, DraftEntry> = {};
    for (const slug of accepted) {
      if (incoming.translations[slug]) translations[slug] = incoming.translations[slug];
    }
    return normalizeFile({ ...incoming, translations }) as DraftFile;
  };

  const exportAccepted = () => {
    const out = buildAcceptedFile();
    if (!out) return;
    const blob = new Blob([JSON.stringify(out, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${out.lang}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${Object.keys(out.translations).length} accepted entries to ${out.lang}.json.`);
  };

  const mergeIntoDraft = () => {
    const out = buildAcceptedFile();
    if (!out) return;
    const res = importText(JSON.stringify(out), "merge");
    setNotice(res.message);
  };

  const toggle = (slug: string) => {
    setAccepted((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  return (
    <div className="page review-page">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <h1>Review translations</h1>
          <p className="muted" style={{ margin: 0 }}>
            Inspect a contributor&apos;s <code>.json</code> file side-by-side before merging.
          </p>
        </div>
        <div className="row" style={{ margin: 0 }}>
          <button className="primary" onClick={() => fileRef.current?.click()}>
            Open .json file
          </button>
          <button onClick={() => setPasteOpen((v) => !v)}>{pasteOpen ? "Hide paste" : "Paste JSON"}</button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) loadJson(await f.text());
              if (fileRef.current) fileRef.current.value = "";
            }}
          />
        </div>
      </div>

      {pasteOpen && (
        <div className="review-paste">
          <textarea
            rows={5}
            value={rawPaste}
            onChange={(e) => setRawPaste(e.target.value)}
            placeholder="Paste contributor JSON here..."
          />
          <div className="row end">
            <button
              className="primary"
              disabled={!rawPaste.trim()}
              onClick={() => {
                loadJson(rawPaste);
                setPasteOpen(false);
              }}
            >
              Load pasted JSON
            </button>
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <div className="note warn">
          <div>
            Could not load file:
            <ul>
              {errors.slice(0, 8).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {notice && <div className="note info">{notice}</div>}

      {!incoming && (
        <div
          className={`review-drop ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) loadJson(await f.text());
          }}
        >
          <strong>Drop a contributor&apos;s <code>.json</code> file here</strong>
          <p className="muted small" style={{ margin: "6px 0 14px" }}>
            1. Contributor translates &amp; clicks <b>Share</b> · 2. Drop or paste their file here to diff against published text · 3. Export accepted entries for <code>translations/</code>.
          </p>
          <div className="row" style={{ justifyContent: "center", margin: 0 }}>
            <button className="primary" onClick={() => fileRef.current?.click()}>
              Choose .json file
            </button>
            {draft && entryCount > 0 && (
              <button onClick={() => loadJson(JSON.stringify(normalizeFile(draft)))}>
                Preview my {draft.name} draft ({entryCount})
              </button>
            )}
          </div>
        </div>
      )}

      {incoming && (
        <>
          <div className="review-bar">
            <div>
              <b>{incoming.name}</b> (<code>{incoming.lang}</code>) · {items.length} entries ·{" "}
              <span className="muted">{accepted.size} accepted</span>
            </div>
            <div className="row" style={{ margin: 0 }}>
              <button className="link small" onClick={() => setAccepted(new Set(visible.map((v) => v.slug)))}>
                Select visible
              </button>
              <button className="link small" onClick={() => setAccepted(new Set())}>
                Clear
              </button>
              <button disabled={accepted.size === 0} onClick={mergeIntoDraft}>
                Merge into draft
              </button>
              <button className="primary" disabled={accepted.size === 0} onClick={exportAccepted}>
                Export accepted ({accepted.size})
              </button>
            </div>
          </div>

          <div className="tabs-row" style={{ marginBottom: 14 }}>
            <button className={filter === "changes" ? "active" : ""} onClick={() => setFilter("changes")}>
              Changes <small>{counts.changes}</small>
            </button>
            <button className={filter === "new" ? "active" : ""} onClick={() => setFilter("new")}>
              New <small>{counts.new}</small>
            </button>
            <button className={filter === "update" ? "active" : ""} onClick={() => setFilter("update")}>
              Updates <small>{counts.update}</small>
            </button>
            {counts.stale > 0 && (
              <button className={filter === "stale" ? "active" : ""} onClick={() => setFilter("stale")}>
                Stale <small>{counts.stale}</small>
              </button>
            )}
            <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
              All <small>{items.length}</small>
            </button>
          </div>

          {visible.length === 0 ? (
            <div className="muted pad">No entries match this filter.</div>
          ) : (
            <div className="review-list">
              {visible.map((it) => {
                const checked = accepted.has(it.slug);
                return (
                  <label key={it.slug} className={`review-card ${checked ? "checked" : ""}`}>
                    <div className="review-card-head">
                      <input type="checkbox" checked={checked} onChange={() => toggle(it.slug)} />
                      <b>{it.enTitle}</b>
                      <code className="small">{it.slug}</code>
                      <span className={`pill pill-${it.kind === "new" ? "draft" : it.kind === "update" ? "app" : "none"}`}>
                        {it.kind}
                      </span>
                      {it.stale && <span className="pill pill-stale">stale</span>}
                    </div>
                    <div className="review-cols">
                      <div>
                        <div className="muted small">English</div>
                        <div>{it.enTitle}</div>
                        {it.enShort && <div className="muted small">{it.enShort}</div>}
                      </div>
                      <div>
                        <div className="muted small">Current ({incoming.lang})</div>
                        {it.current ? (
                          <div dir={incoming.dir}>
                            <div>{it.current.title}</div>
                            {it.current.short && <div className="muted small">{it.current.short}</div>}
                          </div>
                        ) : (
                          <i className="muted small">None</i>
                        )}
                      </div>
                      <div>
                        <div className="muted small">Proposed</div>
                        <div dir={incoming.dir}>
                          <div>
                            <b>{it.proposed.title}</b>
                          </div>
                          {it.proposed.short_description && <div className="muted small">{it.proposed.short_description}</div>}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
