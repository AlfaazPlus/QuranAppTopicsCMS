import { useEffect, useState } from "react";
import { type CollectionBundle } from "./collections";
import { CollectionsDashboard, LanguagesDashboard } from "./Dashboard";
import { type Index } from "./data";
import { Editor } from "./Editor";
import { useRoute } from "./route";
import { ShareModal } from "./ShareModal";
import { loadInitialIndex } from "./source";
import { StoreProvider, useStore } from "./store";

export default function App() {
  const [idx, setIdx] = useState<Index | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadInitialIndex().then(
      (r) => setIdx(r.idx),
      (e) => setError(String(e.message ?? e)),
    );
  }, []);

  if (error) return <div className="boot error">{error}</div>;
  if (!idx) return <div className="boot">Loading...</div>;
  return (
    <StoreProvider idx={idx}>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { route, go } = useRoute();
  const { ready, entryCount, lang } = useStore();
  const [bundles] = useState<Record<string, CollectionBundle>>({});
  const [sharing, setSharing] = useState(false);

  if (!ready) return <div className="boot">Loading...</div>;

  const colId = route.params.get("col") ?? "topics";
  const urlLang = route.params.get("lang");
  const itemKey = route.params.get("item");
  const activeBundle = colId !== "topics" ? bundles[colId] : undefined;
  const colName = activeBundle ? activeBundle.config.name : "Quranic Topics";

  return (
    <div className="app">
      <header className="header">
        <button className="brand link" style={{ textDecoration: "none" }} onClick={() => go("dashboard")}>
          <img src="favicon.svg" alt="" width={22} height={22} />
          <span>QuranApp Translate</span>
        </button>

        <div className="spacer" />

        {entryCount > 0 && (
          <button className="primary" onClick={() => setSharing(true)}>
            Share ({entryCount})
          </button>
        )}
      </header>

      <div className="content">
        {route.page === "dashboard" && (
          <CollectionsDashboard
            bundles={Object.values(bundles)}
            onOpenCollection={(id) => go("languages", { col: id })}
          />
        )}

        {route.page === "languages" && (
          <LanguagesDashboard
            collectionId={colId}
            collectionName={colName}
            bundle={activeBundle}
            onBack={() => go("dashboard")}
            onSelectLanguage={(code) => go("translate", { col: colId, lang: code })}
          />
        )}

        {route.page === "translate" && (
          <Editor
            collectionId={colId}
            bundle={activeBundle}
            itemKey={itemKey}
            onPickItem={(id) => go("translate", { col: colId, lang: urlLang ?? lang ?? undefined, item: id ?? undefined })}
            onBackToLanguages={() => go("languages", { col: colId })}
          />
        )}
      </div>

      {sharing && <ShareModal onClose={() => setSharing(false)} />}
    </div>
  );
}
