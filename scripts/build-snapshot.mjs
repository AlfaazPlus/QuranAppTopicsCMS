// Generates web/public/topics.json (read-only snapshot) from topics.db (source of truth).
//
// Usage:
//   node scripts/build-snapshot.mjs                       # local DB from --db / TOPICS_DB / db_path.txt
//   node scripts/build-snapshot.mjs --db path/topics.db
//   node scripts/build-snapshot.mjs --upstream            # download the upstream QuranApp DB
//   node scripts/build-snapshot.mjs --url <raw .db url>   # download a specific DB (fork/branch)
//   --out <file>   output path (default web/public/topics.json)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, parseArgs, resolveDbPath, openDb } from "./lib/db.mjs";
import { buildSnapshot, normalizeEtag, toRawUrl, UPSTREAM_DB_URL } from "../shared/snapshot.js";

const { opts } = parseArgs(process.argv.slice(2));
const outPath = path.resolve(typeof opts.out === "string" ? opts.out : path.join(ROOT, "web", "public", "topics.json"));

let dbPath;
let source;
let upstreamEtag = "";
let cleanup = () => {};

const url = typeof opts.url === "string" ? toRawUrl(opts.url) : opts.upstream ? UPSTREAM_DB_URL : null;
if (url) {
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`Download failed: HTTP ${res.status}`);
    process.exit(1);
  }
  upstreamEtag = normalizeEtag(res.headers.get("etag"));
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 15).toString("latin1") !== "SQLite format 3") {
    console.error("Downloaded file is not a SQLite database.");
    process.exit(1);
  }
  dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "topics-")), "topics.db");
  fs.writeFileSync(dbPath, buf);
  source = url;
  cleanup = () => fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
} else {
  dbPath = resolveDbPath(opts);
  source = path.basename(dbPath);
}

const dbSha256 = crypto.createHash("sha256").update(fs.readFileSync(dbPath)).digest("hex").slice(0, 16);
const db = openDb(dbPath);
let snapshot;
try {
  snapshot = buildSnapshot((sql) => db.prepare(sql).all(), {
    source,
    dbFile: path.basename(source),
    dbSha256,
    ...(upstreamEtag ? { upstreamEtag } : {}),
  });
} finally {
  db.close();
  cleanup();
}

const missingSlug = snapshot.topics.filter((t) => !t.slug);
if (missingSlug.length) console.warn(`Warning: ${missingSlug.length} topics have no slug and cannot receive translations`);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(snapshot));
console.log(
  `Wrote ${outPath}\n  source: ${source} (sha ${dbSha256}${upstreamEtag ? `, etag ${upstreamEtag}` : ""})\n  topics: ${snapshot.topics.length}, edges: ${Object.entries(snapshot.edges)
    .map(([k, v]) => `${k}=${v.length}`)
    .join(" ")}`,
);

// Sync translations/*.json into web/public/published/ so on-demand translations are visible in the CMS.
const trDir = path.join(ROOT, "translations");
const pubDir = path.join(ROOT, "web", "public", "published");
fs.mkdirSync(pubDir, { recursive: true });
const pubLangs = [];
if (fs.existsSync(trDir)) {
  for (const name of fs.readdirSync(trDir).sort()) {
    if (!name.endsWith(".json")) continue;
    const code = name.slice(0, -5);
    fs.copyFileSync(path.join(trDir, name), path.join(pubDir, name));
    pubLangs.push(code);
  }
}
fs.writeFileSync(path.join(pubDir, "index.json"), JSON.stringify(pubLangs));
console.log(`Synced ${pubLangs.length} published translation pack(s) to web/public/published/`);
