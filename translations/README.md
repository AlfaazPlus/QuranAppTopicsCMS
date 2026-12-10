# Translations & Sync Guide

One file per language: `translations/<lang>.json` (e.g. `ur.json`, `ar.json`, `pt-BR.json`).

## How Users Contribute
1. Open the translation web app (`web/`).
2. Pick a collection (e.g. **Quranic Topics**) and a language.
3. Translate entries (drafts are auto-saved in the browser's IndexedDB).
4. Click **Share** to download `<lang>.json` and send it to the maintainer.

## How Published Translations Stay in Sync

The CMS supports **two** ways translations are delivered to **QuranApp**:

1. **On-demand translation packs (`translations/*.json`)** — recommended for keeping app size small.
2. **Bundled in `topics.db`** — merged directly into SQLite.

Both stay in sync in the CMS automatically through `npm run snapshot` (and `npm run build:site`):

```bash
# 1. Place or update accepted translation files in translations/<lang>.json
# 2. Validate them against topics.db
npm run validate

# 3. Rebuild the CMS snapshot + published packs
npm run snapshot
#    - Generates web/public/topics.json from topics.db (source texts + DB localizations)
#    - Copies translations/*.json -> web/public/published/<lang>.json
#    - Writes web/public/published/index.json

# 4. Build the static site (web/dist/)
npm run web:build
```

At runtime, the CMS fetches `./published/index.json` and `./published/<lang>.json`:
- Any entry present in `translations/<lang>.json` (or `topics.db`) appears in the CMS as **Published**.
- Language progress bars on the dashboard reflect both **Published** entries and local **Drafts**.
- Translators can click **Edit published** on any entry to propose an update.

### Optional: Merging into `topics.db`
If you also want to bake a language directly into `topics.db` (`db_path.txt`):

```bash
npm run merge translations/<lang>.json
npm run snapshot
```
