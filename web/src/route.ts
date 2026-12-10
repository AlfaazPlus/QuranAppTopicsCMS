import { useCallback, useEffect, useState } from "react";

export type Page = "dashboard" | "languages" | "translate";

export interface Route {
  page: Page;
  params: URLSearchParams;
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const page: Page = path === "languages" || path === "translate" ? path : "dashboard";
  return { page, params: new URLSearchParams(query) };
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const h = () => setRoute(parse());
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  const go = useCallback((page: Page, params: Record<string, string | undefined> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    window.location.hash = page === "dashboard" && !s ? "/" : `/${page}${s ? `?${s}` : ""}`;
  }, []);
  return { route, go };
}
