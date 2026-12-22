// Features the writer wishes for and problems they found, by hand or written
// down by Inky. Kept on this computer. Nothing is sent from here: posting opens
// a filled-in form on GitHub, which the writer looks over and submits.

import { useSyncExternalStore } from "react";
import { APP_VERSION, IS_DESKTOP } from "./desktop";

export type FeatureRequest = {
  id: string;
  title: string;
  details: string;
  at: number;
  /** When its form was last opened on GitHub. Whether it was submitted there isn't known. */
  openedAt?: number;
};

const KEY = "inkling.requests";
export const ISSUES_URL = "https://github.com/ashpfife/paper-editor/issues";
/** GitHub refuses addresses much longer than this. */
const MAX_URL = 7000;

export function cleanRequests(raw: unknown): FeatureRequest[] {
  return (Array.isArray(raw) ? raw : []).flatMap((r) =>
    r && typeof r.id === "string" && typeof r.title === "string" && r.title.trim()
      ? [{ id: r.id, title: r.title, details: typeof r.details === "string" ? r.details : "", at: Number(r.at) || 0, ...(Number(r.openedAt) ? { openedAt: Number(r.openedAt) } : {}) }]
      : [],
  );
}
function load(): FeatureRequest[] {
  try {
    return cleanRequests(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return [];
  }
}

let list: FeatureRequest[] = typeof localStorage === "undefined" ? [] : load();
const listeners = new Set<() => void>();
const set = (next: FeatureRequest[]) => {
  list = next;
  localStorage.setItem(KEY, JSON.stringify(list));
  listeners.forEach((f) => f());
};

export const getRequests = () => list;
export function addRequest(title: string, details: string): FeatureRequest {
  const r = { id: crypto.randomUUID(), title: title.replace(/\s+/g, " ").trim().slice(0, 100), details: details.trim(), at: Date.now() };
  set([r, ...list]);
  return r;
}
export const patchRequest = (id: string, patch: Partial<Omit<FeatureRequest, "id">>) => set(list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
/** Takes one out; call what it returns to put it back. */
export function removeRequest(id: string): () => void {
  const gone = list.find((r) => r.id === id);
  set(list.filter((r) => r.id !== id));
  return () => void (gone && set([...list, gone].sort((a, b) => b.at - a.at)));
}
export const useRequests = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getRequests,
    getRequests,
  );

export const requestText = (r: Pick<FeatureRequest, "details">) => `${r.details || "(no details)"}\n\nInkling ${APP_VERSION}, ${IS_DESKTOP ? "desktop app" : "in a browser"}`;

/** GitHub's form for a new issue, filled in. Long details are cut to fit an address. */
export function issueUrl(r: Pick<FeatureRequest, "title" | "details">): string {
  const url = (details: string) => `${ISSUES_URL}/new?${new URLSearchParams({ title: r.title, body: requestText({ details }) })}`;
  let chars = [...r.details];
  while (url(chars.join("")).length > MAX_URL) chars = chars.slice(0, Math.floor(chars.length * 0.8));
  return url(chars.length < [...r.details].length ? `${chars.join("")}…` : r.details);
}
