// Inky: the assistant's name and looks, as the writer set them. Kept on this
// computer. Everything that shows or names the assistant reads it from here.

import { useSyncExternalStore } from "react";

export const INKS = [
  { id: "blue", label: "Blue" },
  { id: "violet", label: "Violet" },
  { id: "green", label: "Green" },
  { id: "berry", label: "Berry" },
  { id: "charcoal", label: "Charcoal" },
] as const;
export const WEARS = [
  { id: "none", label: "Nothing" },
  { id: "glasses", label: "Glasses" },
  { id: "beret", label: "Beret" },
  { id: "scarf", label: "Scarf" },
  { id: "bow", label: "Bow tie" },
] as const;

export type Ink = (typeof INKS)[number]["id"];
export type Wear = (typeof WEARS)[number]["id"];
export type Me = {
  name: string;
  ink: Ink;
  wear: Wear;
  /** The little animations. */
  lively: boolean;
  /** Shown in the corner. When off, it's still in the command palette. */
  shown: boolean;
};

export const DEFAULT_ME: Me = { name: "Inky", ink: "blue", wear: "none", lively: true, shown: true };
export const MAX_NAME = 20;
const KEY = "inkling.me";

/** A name fit to show: one line, not too long; "Inky" when there's nothing left. */
export function cleanName(s: unknown): string {
  const t = typeof s === "string" ? [...s.replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, MAX_NAME).join("").trim() : "";
  return t || DEFAULT_ME.name;
}

export function cleanMe(raw: unknown): Me {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Me>;
  return {
    name: cleanName(r.name),
    ink: INKS.find((x) => x.id === r.ink)?.id ?? DEFAULT_ME.ink,
    wear: WEARS.find((x) => x.id === r.wear)?.id ?? DEFAULT_ME.wear,
    lively: r.lively !== false,
    shown: r.shown !== false,
  };
}

function load(): Me {
  try {
    return cleanMe(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_ME;
  }
}

let me: Me = typeof localStorage === "undefined" ? DEFAULT_ME : load();
const listeners = new Set<() => void>();

export const getMe = () => me;
export function setMe(patch: Partial<Me>): void {
  me = cleanMe({ ...me, ...patch });
  localStorage.setItem(KEY, JSON.stringify(me));
  listeners.forEach((f) => f());
}
export const useMe = (): Me =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getMe,
    getMe,
  );

/** Text that names the assistant, with the name it has now. */
export const named = (text: string): string => (me.name === DEFAULT_ME.name ? text : text.replace(/\bInky\b/g, () => me.name));
