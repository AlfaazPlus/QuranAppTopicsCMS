import { useMemo, useRef, useState } from "react";
import type { CollectionBundle } from "./collections";
import { COMMON_LANGUAGES, type LangInfo } from "./languages";
import { statusOf, useStore } from "./store";

export function CollectionsDashboard({
  bundles,
  onOpenCollection,
}: {
  bundles: CollectionBundle[];
  onOpenCollection: (id: string) => void;
}) {
  const { idx } = useStore();
  const topicCount = useMemo(() => idx.snap.topics.filter((t) => t.slug).length, [idx]);

  return (
    <div className="dash">
      <div className="dash-head">
        <div>
          <h1>Collections</h1>
          <p className="muted">Choose a synced text collection to translate.</p>
        </div>
      </div>

      <div className="card-grid">
        <button className="col-card" onClick={() => onOpenCollection("topics")}>
          <div className="col-card-top">
            <strong>Quranic Topics</strong>
            <span className="pill">en</span>
          </div>
          <div className="muted small">{topicCount.toLocaleString()} entries · title, short description</div>
          <div className="col-card-cta">Select language →</div>
        </button>

        {bundles.map((b) => (
          <button key={b.config.id} className="col-card" onClick={() => onOpenCollection(b.config.id)}>
            <div className="col-card-top">
              <strong>{b.config.name}</strong>
              <span className="pill">{b.config.sourceLang}</span>
            </div>
            <div className="muted small">
              {b.units.length.toLocaleString()} entries · {b.config.fields.map((f) => f.label.toLowerCase()).join(", ")}
            </div>
            <div className="col-card-cta">Select language →</div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function LanguagesDashboard({
  collectionId,
  collectionName,
  bundle,
  onSelectLanguage,
  onBack,
}: {
  collectionId: string;
  collectionName: string;
  bundle?: CollectionBundle;
  onSelectLanguage: (langCode: string) => void;
  onBack: () => void;
}) {
  const { idx, languages, draft, published, setLang, addLanguage, importText } = useStore();
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const total = bundle ? bundle.units.length : idx.snap.topics.filter((t) => t.slug).length;
  const activeMap = useMemo(() => new Map(languages.map((l) => [l.code, l])), [languages]);

  const allLanguages = useMemo(() => {
    const map = new Map<string, LangInfo>();
    for (const l of COMMON_LANGUAGES) map.set(l.code, l);
    for (const l of languages) if (!map.has(l.code)) map.set(l.code, l);
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [languages]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return allLanguages;
    return allLanguages.filter(
      (l) =>
        l.name.toLowerCase().includes(needle) ||
        l.code.toLowerCase().includes(needle) ||
        (l.native ?? "").toLowerCase().includes(needle),
    );
  }, [allLanguages, q]);

  const openLang = (info: LangInfo) => {
    if (!activeMap.has(info.code)) addLanguage(info);
    else setLang(info.code);
    onSelectLanguage(info.code);
  };

  const countForTopicLang = (code: string) => {
    if (collectionId !== "topics") return 0;
    let done = 0;
    const d = draft?.lang === code ? draft : undefined;
    const pub = published[code]?.translations;
    for (const t of idx.snap.topics) {
      if (!t.slug) continue;
      if (statusOf(t, code, d) !== "none" || pub?.[t.slug]?.title) done++;
    }
    return done;
  };

  return (
    <div className="dash">
      <div className="crumbs">
        <button className="link" onClick={onBack}>
          Collections
        </button>
        <span>/</span>
        <span>{collectionName}</span>
      </div>

      <div className="dash-head">
        <div>
          <h1>{collectionName}</h1>
          <p className="muted">{allLanguages.length} languages available. Pick one to translate.</p>
        </div>
        <div className="row" style={{ margin: 0 }}>
          <input
            style={{ width: 200 }}
            placeholder="Filter languages..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {collectionId === "topics" && (
            <button onClick={() => fileRef.current?.click()}>Import .json</button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const res = importText(await f.text(), "merge");
              setMsg(res.message);
              if (fileRef.current) fileRef.current.value = "";
            }}
          />
        </div>
      </div>

      {msg && <div className="note info">{msg}</div>}

      <div className="lang-list">
        {filtered.map((l) => {
          const done = countForTopicLang(l.code);
          const pct = total ? Math.round((done / total) * 100) : 0;
          return (
            <button key={l.code} className="lang-row" onClick={() => openLang(l)}>
              <div className="lang-row-main">
                <strong>{l.name}</strong>
                {l.native && l.native !== l.name && (
                  <span className="muted small" dir={l.dir}>
                    {l.native}
                  </span>
                )}
                <code className="small">{l.code}</code>
              </div>
              {collectionId === "topics" ? (
                <div className="lang-row-prog">
                  <div className="bar" style={{ width: 120 }}>
                    <span className="seg-draft" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="muted small">
                    {done} / {total}
                  </span>
                </div>
              ) : (
                <span className="muted small">Translate →</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
