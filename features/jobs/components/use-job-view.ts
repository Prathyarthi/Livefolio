"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  jobFilterParams,
  jobViewQuery,
  parseJobFilters,
  parseJobSort,
  type JobFilters,
  type JobSort,
} from "@/features/jobs/lib/job-filters";

export type JobView = "board" | "list";

/**
 * Filters, sorting, page and view, kept in the URL. That way they survive
 * switching views and reloading, and a link shows someone else the same thing.
 */
export function useJobView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  const state = useMemo(() => {
    const params = Object.fromEntries(new URLSearchParams(query));
    return {
      filters: parseJobFilters(params),
      /** What a saved view would remember of this page. */
      viewQuery: jobViewQuery(params),
      view: (params.view === "list" ? "list" : "board") as JobView,
      page: Math.max(1, Number.parseInt(params.page ?? "", 10) || 1),
      ...parseJobSort(params),
    };
  }, [query]);

  const write = useCallback(
    (change: (params: URLSearchParams) => URLSearchParams | void) => {
      // Read the address bar, not the last render, so quick changes add up.
      const params = new URLSearchParams(window.location.search);
      const next = (change(params) ?? params).toString();
      window.history.replaceState(null, "", next ? `${pathname}?${next}` : pathname);
    },
    [pathname],
  );

  const setFilters = useCallback(
    (changes: Partial<JobFilters>) =>
      write((params) => {
        const filters = parseJobFilters(Object.fromEntries(params));
        const next = jobFilterParams({ ...filters, ...changes });
        for (const key of ["view", "sort", "dir"]) {
          const value = params.get(key);
          if (value) next.set(key, value);
        }
        return next;
      }),
    [write],
  );

  const setView = useCallback(
    (view: JobView) =>
      write((params) => {
        params.delete("page");
        if (view === "list") params.set("view", view);
        else params.delete("view");
      }),
    [write],
  );

  const setSort = useCallback(
    (sort: JobSort, dir: "asc" | "desc") =>
      write((params) => {
        params.delete("page");
        params.set("sort", sort);
        params.set("dir", dir);
      }),
    [write],
  );

  const setPage = useCallback(
    (page: number) =>
      write((params) => {
        if (page > 1) params.set("page", String(page));
        else params.delete("page");
      }),
    [write],
  );

  const openView = useCallback(
    (saved: string) => write(() => new URLSearchParams(saved)),
    [write],
  );

  return { ...state, setFilters, setView, setSort, setPage, openView };
}
