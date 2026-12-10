import type { Index, Lens, Topic } from "./data";

const LENS_ORDER: Lens[] = ["thematic", "ontology", "parent"];

function union(maps: Map<number, number[]>[], id: number): number[] {
  const seen = new Set<number>();
  for (const m of maps) for (const x of m.get(id) ?? []) seen.add(x);
  return [...seen];
}

/** Topics this topic sits under, across all hierarchies (deduplicated). */
export function parentsOf(idx: Index, id: number): Topic[] {
  return union(LENS_ORDER.map((l) => idx.parents[l]), id)
    .map((x) => idx.byId.get(x))
    .filter((t): t is Topic => !!t);
}

/** Sub-topics of this topic, across all hierarchies (deduplicated, by title). */
export function childrenOf(idx: Index, id: number): Topic[] {
  return union(LENS_ORDER.map((l) => idx.children[l]), id)
    .map((x) => idx.byId.get(x))
    .filter((t): t is Topic => !!t)
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function relatedOf(idx: Index, id: number): Topic[] {
  return (idx.related.get(id) ?? []).map((x) => idx.byId.get(x)).filter((t): t is Topic => !!t);
}

/** Parents grouped with the lens that links them. */
export function parentsByLens(idx: Index, id: number): { lens: Lens; topic: Topic }[] {
  const out: { lens: Lens; topic: Topic }[] = [];
  const seen = new Set<number>();
  for (const lens of LENS_ORDER) {
    for (const pid of idx.parents[lens].get(id) ?? []) {
      if (seen.has(pid)) continue;
      const topic = idx.byId.get(pid);
      if (topic) {
        seen.add(pid);
        out.push({ lens, topic });
      }
    }
  }
  return out;
}

/** Sibling topics sharing a parent with this topic (excluding itself, deduplicated). */
export function siblingsOf(idx: Index, id: number): Topic[] {
  const seen = new Set<number>([id]);
  const out: Topic[] = [];
  for (const lens of LENS_ORDER) {
    for (const pid of idx.parents[lens].get(id) ?? []) {
      for (const cid of idx.children[lens].get(pid) ?? []) {
        if (seen.has(cid)) continue;
        seen.add(cid);
        const t = idx.byId.get(cid);
        if (t) out.push(t);
      }
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

/** Top-down tree ordering (parents before children) for hierarchy-first translation. */
export function treeOrderTopics(idx: Index): { topic: Topic; depth: number }[] {
  const visited = new Set<number>();
  const result: { topic: Topic; depth: number }[] = [];

  const visit = (id: number, depth: number) => {
    if (visited.has(id)) return;
    visited.add(id);
    const topic = idx.byId.get(id);
    if (!topic) return;
    if (topic.slug) result.push({ topic, depth });
    // Visit children in parent-index first so sub-phrases stay grouped with their keyword, then thematic/ontology.
    const childIds = union([idx.children.parent, idx.children.thematic, idx.children.ontology], id);
    for (const cid of childIds) visit(cid, depth + 1);
  };

  for (const lens of ["parent", "thematic", "ontology"] as Lens[]) {
    for (const rid of idx.roots[lens]) visit(rid, 0);
  }
  const rest = idx.snap.topics
    .filter((t) => t.slug && !visited.has(t.id))
    .sort((a, b) => b.ayahs - a.ayahs || a.title.localeCompare(b.title));
  for (const t of rest) result.push({ topic: t, depth: 0 });

  return result;
}

/** One readable breadcrumb path from the top down to (not including) the topic. */
export function breadcrumb(idx: Index, id: number): Topic[] {
  const chain: Topic[] = [];
  const seen = new Set<number>([id]);
  let cur = id;
  for (let i = 0; i < 8; i++) {
    const next = parentsOf(idx, cur).find((p) => !seen.has(p.id));
    if (!next) break;
    seen.add(next.id);
    chain.unshift(next);
    cur = next.id;
  }
  return chain;
}

export const ROOT_GROUPS: { lens: Lens; title: string; blurb: string }[] = [
  { lens: "thematic", title: "Themes", blurb: "" },
  { lens: "ontology", title: "Kinds of things", blurb: "" },
  { lens: "parent", title: "Keyword index", blurb: "Phrases grouped under a keyword." },
];
