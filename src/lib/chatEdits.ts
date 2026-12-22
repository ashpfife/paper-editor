// Carries out the changes a paper's chat asks for, to that paper; and the ones to
// the app that Inky asks for too (src/lib/inky.ts). The server has checked their
// shape (server/chatTools.ts); here they're checked against the paper, made,
// described in a line for the writer, and given a way back.

import type { Editor } from "@tiptap/core";
import type { ChatCall, ParagraphPlan } from "../../shared/api";
import { isMode, modeOf, type Feature, type WritingMode } from "../../shared/modes";
import { MAX_SOURCE_CHARS, normalizeForMatch, quoteInText, type DigestEdits } from "../../shared/sources";
import { styleOf, type CiteStyle } from "../../shared/cite";
import type { CommandId, Doc, PaperFormat, PlanEntry, Settings, Source } from "../types";
import { CantWrite, formatPage, writeInPage, type FormatChange, type PageChange } from "../editor/chatWrite";
import { normalizePlan } from "../editor/paragraphs";
import { COMMANDS, validateSettings } from "../commands/registry";
import { commandLines, type ActionId } from "./actions";
import { getMe } from "./me";
import { DOC_FONTS, SPACINGS, type View } from "./view";
import { LOOK_KEYS, lookOf, manyOf, PANEL_PARTS, panelOrder, withKind, type Kinds, type PanelPart } from "./kinds";
import type { CallResult } from "./useChats";

/** What changes to the app itself need from it. */
export type AppEnv = {
  view(): View;
  setView(fn: (v: View) => View): void;
  kinds(): Kinds;
  setKinds(k: Kinds): void;
  settings(): Settings;
  setSettings(s: Settings): void;
  run(id: ActionId): void;
  /** Remembers how to undo a change. It returns why it can't, if it can't. */
  onUndo(id: string, undo: () => string | null): void;
};

/** What changes to a paper need as well. */
export type EditEnv = AppEnv & {
  doc(): Doc | null;
  editor(): Editor | null;
  patchDoc(fn: (d: Doc) => Doc): void;
  /** Saves the paper, and checks the requirements against it again. */
  saved(): void;
  /** Works out the requirements in a new assignment. */
  readAssignment(text: string): void;
  sources(): Source[];
  editSource(id: string, edits: DigestEdits | undefined, digest?: Source["digest"]): Promise<void>;
  format(): PaperFormat;
  setFormat(f: PaperFormat): void;
  /** Keeps the page as it is in Earlier versions. */
  keepVersion(): Promise<void>;
  /** Hands something to Inky. Returns why it couldn't, or null. */
  askInky(request: string): string | null;
  /** This message came from Inky, so it isn't handed back. */
  passedOn: boolean;
};

/** The app, described for a paper's chat: how the page looks, and every command with its keys. */
export function describeApp(s: Settings, v: View, mode: WritingMode | undefined, citeStyle: CiteStyle): string {
  return [
    `The page now: font ${v.font}, text_size ${v.textSize}, line_spacing ${v.spacing}, indent_first_lines ${v.indentAll}. Citation style: ${citeStyle}. Kind of writing: ${modeOf(mode).label}.`,
    `The app's assistant is called ${getMe().name}.`,
    `The command key is "${s.trigger}": typed in the page and then a letter, it runs a command. ${s.trigger}${s.trigger} types the character itself.`,
    "Everything the app can do, with its keys, for when they ask how. All of it is in the command palette, Ctrl+/ :",
    ...commandLines(s),
  ].join("\n");
}

const pick = <T extends object, K extends keyof T>(o: T, keys: K[]): Pick<T, K> => Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
export const list = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Requirements keep their ids (and so their progress) when their words stay the same. */
export function mergeRequirements(old: Doc["setup"]["requirements"], next: string[]): Doc["setup"]["requirements"] {
  const texts = [...new Set(next.map((t) => t.trim()).filter(Boolean))];
  const byText = new Map(old.map((r) => [r.text, r.id]));
  let n = Math.max(0, ...old.map((r) => Number(/^r(\d+)$/.exec(r.id)?.[1] ?? 0)));
  return texts.map((text) => ({ id: byText.get(text) ?? `r${++n}`, text }));
}

type PlanChange = { action: "change" | "add" | "remove"; paragraph: number } & Partial<Omit<ParagraphPlan, "section">> & { section?: { title: string; role?: ParagraphPlan["type"] } | null };

/** Changes to a plan, with every number meaning the plan as it was. */
export function changePlan(plan: PlanEntry[], changes: PlanChange[], fallback: ParagraphPlan["type"]): PlanEntry[] {
  const out: (PlanEntry | null)[] = [...plan];
  const adds: { at: number; entry: PlanEntry }[] = [];
  for (const c of changes) {
    const at = c.paragraph - 1;
    const section = (e: { type: ParagraphPlan["type"]; section?: PlanEntry["section"] }) =>
      c.section === undefined ? e.section : c.section === null ? undefined : { title: c.section.title, role: c.section.role ?? e.section?.role ?? e.type };
    if (c.action === "add") {
      const type = c.type ?? fallback;
      adds.push({ at: Math.min(at, plan.length), entry: { id: crypto.randomUUID(), type, idea: c.idea ?? "", goal: c.goal ?? "", info: c.info ?? "", section: section({ type }) } });
      continue;
    }
    const e = out[at];
    if (!e) throw new CantWrite(`The plan has no paragraph ${c.paragraph}; it has ${plan.length}.`);
    if (c.action === "remove") {
      out[at] = null;
      // A section's title moves to its next paragraph.
      const next = out[at + 1];
      if (e.section && next && !next.section) out[at + 1] = { ...next, section: e.section };
    } else out[at] = { ...e, ...Object.fromEntries((["type", "idea", "goal", "info"] as const).flatMap((k) => (c[k] === undefined ? [] : [[k, c[k]]]))), section: section({ ...e, type: c.type ?? e.type }) };
  }
  const result: PlanEntry[] = [];
  for (let i = 0; i <= plan.length; i++) {
    result.push(...adds.filter((a) => a.at === i).map((a) => a.entry));
    if (out[i]) result.push(out[i]!);
  }
  return result;
}

const PART_LABEL: Record<Feature, string> = { assignment: "assignment", thesis: "thesis", plan: "plan", sources: "sources" };

/** Makes one change. Anything that can't be done comes back as words for the model. */
export async function runCall(call: ChatCall, env: EditEnv): Promise<CallResult> {
  try {
    return await run(call, env);
  } catch (e) {
    if (e instanceof CantWrite) return { result: `Not done: ${e.message}`, failed: true };
    throw e;
  }
}

/** A finished change: what the writer sees, what the model is told, and the way back. */
export const doneWith =
  (env: AppEnv) =>
  (text: string, result: string, undo?: () => string | null, see?: ActionId): CallResult => {
    const id = crypto.randomUUID();
    if (undo) env.onUndo(id, undo);
    return { result, change: { id, text, ...(see ? { see } : {}) } };
  };

async function run(call: ChatCall, env: EditEnv): Promise<CallResult> {
  const doc = env.doc();
  if (!doc) throw new CantWrite("No paper is open.");
  const done = doneWith(env);
  /** Puts these parts of the paper back, if it's still the one that's open. */
  const back = (keys: (keyof Doc)[]) => {
    const old = pick(structuredClone(pick(doc, keys)) as Doc, keys);
    return () => {
      if (env.doc()?.id !== doc.id) return "Open that paper first.";
      env.patchDoc((d) => ({ ...d, ...old }));
      env.saved();
      return null;
    };
  };

  switch (call.name) {
    case "update_setup": {
      const p = call.input as { assignment?: string; thesis?: string; points?: string[]; requirements?: string[]; kind?: string; parts?: Partial<Record<Feature, boolean>> };
      const undo = back(["setup", "mode", "features", "coverage"]);
      const m = modeOf(isMode(p.kind) ? p.kind : doc.mode);
      const did: string[] = [];
      const setup = { ...doc.setup };
      const reread = p.assignment !== undefined && p.assignment.trim() !== setup.assignment;
      if (reread) {
        setup.assignment = p.assignment!.trim();
        did.push(m.assignment.label.toLowerCase());
        if (!p.requirements) setup.requirements = [];
      }
      if (p.thesis !== undefined && p.thesis.trim() !== setup.thesis) {
        setup.thesis = p.thesis.trim();
        did.push(m.thesis.short);
      }
      if (p.points) {
        setup.points = p.points.map((x) => x.trim()).filter(Boolean);
        did.push(m.points.label.toLowerCase());
      }
      if (p.requirements) {
        setup.requirements = mergeRequirements(doc.setup.requirements, p.requirements);
        did.push("requirements");
      }
      if (isMode(p.kind) && p.kind !== modeOf(doc.mode).id) did.push(`kind of writing, now ${m.label.toLowerCase()}`);
      const parts = Object.entries(p.parts ?? {}) as [Feature, boolean][];
      if (parts.length) did.push(`parts (${parts.map(([f, on]) => `${PART_LABEL[f]} ${on ? "on" : "off"}`).join(", ")})`);
      if (!did.length) throw new CantWrite("That's how it is already.");
      const ids = new Set(setup.requirements.map((r) => r.id));
      env.patchDoc((d) => ({
        ...d,
        setup,
        ...(isMode(p.kind) ? { mode: p.kind === "essay" ? undefined : p.kind } : {}),
        ...(parts.length ? { features: { ...d.features, ...p.parts } } : {}),
        coverage: { ...d.coverage, requirements: Object.fromEntries(Object.entries(d.coverage.requirements).filter(([id]) => ids.has(id))) },
      }));
      if (reread && setup.assignment && !p.requirements) env.readAssignment(setup.assignment);
      env.saved();
      return done(`Changed the ${list(did)}`, "Done.", undo, "setup");
    }

    case "edit_plan": {
      const p = call.input as { changes?: PlanChange[]; replace_all?: Partial<ParagraphPlan>[] };
      const plan = doc.plan ?? [];
      const roles = modeOf(doc.mode).roles;
      const body = roles.includes("body") ? "body" : doc.mode === "story" ? "scene" : roles[0];
      const undo = back(["plan"]);
      let next: PlanEntry[];
      let text: string;
      if (p.replace_all) {
        next = normalizePlan(p.replace_all.map((x) => ({ type: body, idea: "", goal: "", info: "", ...x, section: x.section ? { ...x.section, role: x.section.role ?? x.type ?? body } : undefined })));
        text = plan.length ? `Rewrote the plan: ${plural(next.length, "paragraph")}` : `Made a plan: ${plural(next.length, "paragraph")}`;
      } else {
        const changes = p.changes ?? [];
        if (!changes.length) throw new CantWrite("There were no changes to make.");
        next = changePlan(plan, changes, body);
        const count = (a: string) => changes.filter((c) => c.action === a);
        const say = (verb: string, all: PlanChange[]) => (all.length ? [all.length === 1 ? `${verb} paragraph ${all[0].paragraph}` : `${verb} ${plural(all.length, "paragraph")}`] : []);
        const words = list([...say("changed", count("change")), ...say("added", count("add")), ...say("removed", count("remove"))]);
        text = `In the plan: ${words}`;
      }
      env.patchDoc((d) => ({ ...d, plan: next }));
      env.saved();
      return done(text, `Done. The plan now has ${plural(next.length, "paragraph")}.`, undo, "plan");
    }

    case "edit_source": {
      const p = call.input as {
        source: string;
        summary?: string;
        look_for?: string;
        remove_points?: number[];
        add_points?: { text: string; quote: string; page?: number | null; stance?: "supports" | "challenges" | "context"; outline_point?: number | null }[];
      };
      const n = Number(/^S?(\d+)$/i.exec(p.source.trim())?.[1]);
      const src = env.sources()[n - 1];
      if (!src) throw new CantWrite(`There is no source ${p.source}.`);
      if (!src.digest) throw new CantWrite(`${p.source} hasn't been read yet, or has nothing to read.`);
      const old = { edits: src.edits, digest: src.digest };
      // Without the full text, only the quotes taken from it can be checked against.
      const known = src.partial ? [...(src.pool?.passages ?? []), ...src.digest.points].map((q) => q.quote).join("\n") : null;
      const text = known !== null ? normalizeForMatch(known) : src.text ? normalizeForMatch(src.text.slice(0, MAX_SOURCE_CHARS)) : null;
      for (const q of p.add_points ?? []) if (text !== null && !quoteInText(q.quote, text)) throw new CantWrite(`"${q.quote.slice(0, 80)}" isn't in ${p.source} word for word. Copy it exactly.`);
      const gone = (p.remove_points ?? []).map((i) => {
        const point = src.digest!.points[i - 1];
        if (!point) throw new CantWrite(`${p.source} has no point ${i}.`);
        return point.quote;
      });
      const dropped = new Set(gone.map(normalizeForMatch));
      const added = (p.add_points ?? []).map((q) => ({
        text: q.text.trim(),
        quote: q.quote.trim(),
        page: q.page ?? null,
        supports: q.outline_point && q.outline_point <= doc.setup.points.length ? q.outline_point - 1 : null,
        stance: q.stance ?? ("context" as const),
      }));
      const edits: DigestEdits = {
        ...src.edits,
        ...(p.summary ? { summary: p.summary.trim() } : {}),
        ...(p.look_for !== undefined ? { focus: p.look_for.trim() || undefined } : {}),
        added: [...added, ...(src.edits?.added ?? []).filter((x) => !dropped.has(normalizeForMatch(x.quote)))],
        dropped: [...(src.edits?.dropped ?? []).filter((x) => !added.some((a) => normalizeForMatch(a.quote) === normalizeForMatch(x))), ...gone],
      };
      const did = [
        ...(added.length ? [`added ${plural(added.length, "point")}`] : []),
        ...(gone.length ? [`removed ${plural(gone.length, "point")}`] : []),
        ...(p.summary ? ["changed the summary"] : []),
        ...(p.look_for ? [`looking for “${p.look_for.slice(0, 60)}”`] : p.look_for === "" ? ["back to your thesis"] : []),
      ];
      if (!did.length) throw new CantWrite("There was nothing to change.");
      await env.editSource(src.id, edits);
      return done(
        `${src.name}: ${list(did)}`,
        p.look_for ? "Done. Inkling is picking its points again; that takes a few seconds, and you won't see them in this reply." : "Done.",
        () => (env.doc()?.id === doc.id ? (void env.editSource(src.id, old.edits, old.digest), null) : "Open that paper first."),
        "sources",
      );
    }

    case "write_in_page":
    case "format_page": {
      const ed = env.editor();
      if (!ed || ed.isDestroyed) throw new CantWrite("The page isn't open.");
      const sources = env.sources();
      const act = () =>
        call.name === "format_page"
          ? formatPage(ed, call.input as FormatChange)
          : writeInPage(ed, (call.input as { changes: PageChange[] }).changes, (label) => sources[Number(label.slice(1)) - 1]?.id);
      await env.keepVersion();
      if (ed.isDestroyed || env.doc()?.id !== doc.id) throw new CantWrite("The paper was closed.");
      const { undo } = act();
      let text = "Formatted the page";
      if (call.name === "write_in_page") {
        const { changes } = call.input as { changes: PageChange[] };
        const words = changes.reduce((n, c) => n + c.text.split(/\s+/).filter(Boolean).length, 0);
        const only = changes.length === 1 ? changes[0] : null;
        text = only?.where === "replace" ? (only.text.trim() ? "Changed the page in one place" : "Took something out of the page") : only ? `Wrote ${plural(words, "word")} in the page` : `Changed the page in ${changes.length} places`;
      }
      return done(text, "Done. The page has changed, so copy from what you wrote if you need to change it again.", () => (undo() ? null : "That part of the page has changed since. The page from before it is in Earlier versions."));
    }

    case "paper_format": {
      const p = call.input as Partial<Pick<PaperFormat, "style" | "author" | "instructor" | "course" | "school" | "date">> & { heading_or_title_page?: boolean; page_numbers?: boolean };
      const old = doc.format;
      const { heading_or_title_page: front, page_numbers: pageNumbers, ...rest } = p;
      if (!Object.keys(p).length) throw new CantWrite("There was nothing to change.");
      env.setFormat({ ...env.format(), ...rest, ...(front === undefined ? {} : { front }), ...(pageNumbers === undefined ? {} : { pageNumbers }) });
      const label = p.style ? `Set the paper to ${styleOf(p.style).label}` : "Changed the paper's format";
      return done(label, "Done.", () => {
        if (env.doc()?.id !== doc.id) return "Open that paper first.";
        env.patchDoc((d) => ({ ...d, format: old }));
        env.saved();
        return null;
      }, "paper-format");
    }

    case "page_look": {
      const { font, text_size, line_spacing, indent_first_lines, only_this_kind } = call.input as SettingsChange;
      return changeSettings({ font, text_size, line_spacing, indent_first_lines, only_this_kind }, env, modeOf(doc.mode).id, "The page");
    }

    case "ask_inky": {
      const { request } = call.input as { request: string };
      const { name } = getMe();
      if (env.passedOn) throw new CantWrite(`This message came from ${name}, so don't hand it back. Do what you can in this paper, and tell the student the rest.`);
      const why = env.askInky(request.trim());
      if (why) throw new CantWrite(why);
      return done(`Asked ${name}: “${request.trim().slice(0, 80)}”`, `Done: ${name} is on it, in its own window. You won't see the answer.`);
    }
  }
  throw new CantWrite(`There is no tool called ${call.name}.`);
}

export type SettingsChange = {
  theme?: View["theme"];
  font?: View["font"];
  text_size?: number;
  line_spacing?: View["spacing"];
  indent_first_lines?: boolean;
  zoom?: number;
  show_as_sheet?: boolean;
  show_toolbar?: boolean;
  show_side_panel?: boolean;
  spell_check?: boolean;
  ai_proofreading?: View["aiCheck"];
  english?: View["dialect"];
  kind?: WritingMode;
  only_this_kind?: boolean;
  side_panel_order?: PanelPart[];
  side_panel_hide?: PanelPart[];
  side_panel_show?: PanelPart[];
};

/** `open`: the kind of the open paper, if one is. `what` starts the line about it. */
export function changeSettings(p: SettingsChange, env: AppEnv, open: WritingMode | undefined, what = "Settings"): CallResult {
  const old = { view: env.view(), kinds: env.kinds(), settings: env.settings() };
  const mode = p.kind ?? open;
  const forKind = p.only_this_kind || p.kind !== undefined;
  // Another kind than the open paper's: its look is changed where it's kept, not on the page.
  const away = forKind && mode !== open ? mode : undefined;
  const from: View = away ? { ...old.view, ...old.kinds[away]?.look } : old.view;
  const look: Partial<View> = {};
  const did: string[] = [];
  const set = <K extends keyof View>(k: K, v: View[K] | undefined, say: string) => {
    if (v === undefined || v === from[k]) return;
    look[k] = v;
    did.push(say);
  };
  set("theme", p.theme, p.theme === "system" ? "theme follows your computer" : `${p.theme} theme`);
  set("font", p.font, `font ${DOC_FONTS.find((f) => f.id === p.font)?.label}`);
  set("textSize", p.text_size, `text size ${p.text_size} px`);
  set("spacing", p.line_spacing, `${SPACINGS.find((s) => s.id === p.line_spacing)?.label.replace(/ \(.*/, "").toLowerCase()} spacing`);
  set("indentAll", p.indent_first_lines, `first lines ${p.indent_first_lines ? "" : "not "}indented`);
  set("zoom", p.zoom, `zoom ${Math.round((p.zoom ?? 1) * 100)}%`);
  set("sheet", p.show_as_sheet, p.show_as_sheet ? "page shown as a sheet" : "page without a sheet");
  set("toolbar", p.show_toolbar, `toolbar ${p.show_toolbar ? "shown" : "hidden"}`);
  set("check", p.spell_check, `spelling check ${p.spell_check ? "on" : "off"}`);
  set("aiCheck", p.ai_proofreading, `AI proofreading ${{ off: "off", suggest: "suggests fixes", fix: "fixes clear mistakes" }[p.ai_proofreading ?? "off"]}`);
  set("dialect", p.english, "language of the spelling check");
  let kinds = old.kinds;
  const ofLook = (Object.keys(look) as (keyof View)[]).filter((k) => (LOOK_KEYS as readonly string[]).includes(k));
  if (p.only_this_kind && !mode) throw new CantWrite("Say which kind of writing it's for.");
  if (forKind && mode && ofLook.length) {
    if (away) {
      kinds = withKind(kinds, away, { look: lookOf({ ...from, ...look }) });
      ofLook.forEach((k) => delete look[k]);
    } else if (!kinds[mode]?.look) kinds = withKind(kinds, mode, { look: lookOf(old.view) });
    did.push(`only for ${manyOf(mode)}`);
  }
  if (p.side_panel_order || p.side_panel_hide || p.side_panel_show) {
    if (!mode) throw new CantWrite("Say which kind of writing it's for: each has its own side panel.");
    const order = [...new Set([...(p.side_panel_order ?? []), ...panelOrder(kinds, mode)])];
    const hidden = new Set([...(kinds[mode]?.hidden ?? []), ...(p.side_panel_hide ?? [])]);
    p.side_panel_show?.forEach((x) => hidden.delete(x));
    kinds = withKind(kinds, mode, { panel: order, hidden: [...hidden] });
    const name = (id: PanelPart) => PANEL_PARTS.find((x) => x.id === id)!.label(modeOf(mode)).toLowerCase();
    if (p.side_panel_order) did.push(`side panel starts with ${name(p.side_panel_order[0] ?? order[0])}`);
    if (p.side_panel_hide?.length) did.push(`${list(p.side_panel_hide.map(name))} hidden in the side panel`);
    if (p.side_panel_show?.length) did.push(`${list(p.side_panel_show.map(name))} shown in the side panel`);
  }
  const panel = p.show_side_panel !== undefined && p.show_side_panel !== old.settings.panelOpen;
  if (panel) did.push(`side panel ${p.show_side_panel ? "shown" : "hidden"}`);
  if (!did.length) throw new CantWrite("It's set like that already.");
  if (kinds !== old.kinds) env.setKinds(kinds);
  if (Object.keys(look).length) env.setView((v) => ({ ...v, ...look }));
  if (panel) env.setSettings({ ...env.settings(), panelOpen: p.show_side_panel! });
  return doneWith(env)(
    `${what}: ${did.join(", ")}`,
    "Done.",
    () => {
      // Only what this changed goes back.
      env.setKinds(old.kinds);
      env.setView((v) => ({ ...v, ...pick(old.view, Object.keys(look) as (keyof View)[]) }));
      if (panel) env.setSettings({ ...env.settings(), panelOpen: old.settings.panelOpen });
      return null;
    },
    what === "Settings" ? "settings" : undefined,
  );
}

export function changeShortcut(p: { command_key?: string; command?: CommandId; letter?: string }, env: AppEnv): CallResult {
  const old = env.settings();
  if (!p.command_key && !(p.command && p.letter)) throw new CantWrite("Give the new command key, or a command and its new letter.");
  const next: Settings = { ...old, trigger: p.command_key ?? old.trigger, keys: { ...old.keys } };
  let swapped = "";
  if (p.command && p.letter) {
    const letter = p.letter.toLowerCase();
    // The command that had the letter takes the one this gives up.
    const other = COMMANDS.find((c) => c.id !== p.command && next.keys[c.id] === letter);
    if (other) {
      next.keys[other.id] = old.keys[p.command];
      swapped = `, and ${other.hint} is ${next.trigger}${next.keys[other.id]}`;
    }
    next.keys[p.command] = letter;
  }
  const wrong = validateSettings(next);
  if (wrong) throw new CantWrite(wrong);
  env.setSettings(next);
  const said = p.command && p.letter ? `${COMMANDS.find((c) => c.id === p.command)!.hint} is now ${next.trigger}${next.keys[p.command]}${swapped}` : `the command key is now ${next.trigger}`;
  return doneWith(env)(`Shortcuts: ${said}`, `Done: ${said}.`, () => (env.setSettings({ ...env.settings(), trigger: old.trigger, keys: old.keys }), null), "settings");
}
