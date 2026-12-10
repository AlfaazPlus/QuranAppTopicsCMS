import { useState } from "react";
import { hashSource, TEMPLATES, type CollectionBundle, type TextUnit } from "./collections";

const TEMPLATE_KEYS = ["ui_strings", "tafsir", "hadith_duas", "articles"] as const;

export function NewCollectionModal({
  onCreate,
  onClose,
}: {
  onCreate: (bundle: CollectionBundle) => void;
  onClose: () => void;
}) {
  const [templateKey, setTemplateKey] = useState<(typeof TEMPLATE_KEYS)[number]>("ui_strings");
  const [name, setName] = useState("");
  const [firstId, setFirstId] = useState("");
  const [firstValues, setFirstValues] = useState<Record<string, string>>({});

  const tpl = TEMPLATES[templateKey];
  const colId = (name || tpl.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

  const canCreate =
    !!firstId.trim() &&
    tpl.fields.every((f) => !f.required || !!firstValues[f.key]?.trim());

  const create = () => {
    if (!canCreate) return;
    const config = { ...tpl, id: colId || tpl.id, name: name.trim() || tpl.name };
    const source: Record<string, string> = {};
    for (const f of config.fields) {
      if (firstValues[f.key]?.trim()) source[f.key] = firstValues[f.key].trim();
    }
    const unit: TextUnit = {
      id: firstId.trim(),
      source,
      h: hashSource(source, config.fields),
    };
    onCreate({ config, units: [unit] });
    onClose();
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="dialog wide" onClick={(e) => e.stopPropagation()}>
        <h3>New text collection</h3>
        <label>
          Type
          <select
            value={templateKey}
            onChange={(e) => {
              setTemplateKey(e.target.value as (typeof TEMPLATE_KEYS)[number]);
              setFirstValues({});
            }}
          >
            {TEMPLATE_KEYS.map((k) => (
              <option key={k} value={k}>
                {TEMPLATES[k].name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Collection name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tpl.name} />
        </label>

        <h4>First entry</h4>
        <label>
          Key / ID
          <input value={firstId} onChange={(e) => setFirstId(e.target.value)} placeholder="e.g. home.welcome or 2:255" />
        </label>
        {tpl.fields.map((f) => (
          <label key={f.key}>
            {f.label} {f.required ? "*" : ""}
            {f.type === "line" ? (
              <input
                value={firstValues[f.key] ?? ""}
                onChange={(e) => setFirstValues((p) => ({ ...p, [f.key]: e.target.value }))}
              />
            ) : (
              <textarea
                rows={3}
                value={firstValues[f.key] ?? ""}
                onChange={(e) => setFirstValues((p) => ({ ...p, [f.key]: e.target.value }))}
              />
            )}
          </label>
        ))}

        <div className="row end">
          <button className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!canCreate} onClick={create}>
            Create collection
          </button>
        </div>
      </div>
    </div>
  );
}
