import { useMemo } from "react";
import { normalizeFile } from "@shared/translations.js";
import { useStore } from "./store";

export function ShareModal({ onClose }: { onClose: () => void }) {
  const { draft, exportFile } = useStore();

  const normalized = useMemo(() => (draft ? normalizeFile(draft) : null), [draft]);
  if (!draft || !normalized) return null;

  const count = Object.keys(normalized.translations).length;

  return (
    <div className="modal" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Share {draft.name}</h3>
        <p className="muted">
          <b>{count}</b> {count === 1 ? "entry" : "entries"} ready. Download the file to send it via any chat or email.
        </p>

        <button
          className="primary"
          disabled={count === 0}
          onClick={() => {
            exportFile();
            onClose();
          }}
        >
          Download {draft.lang}.json
        </button>

        <div className="row end">
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
