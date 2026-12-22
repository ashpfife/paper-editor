// What Inky, the assistant outside the papers, can see and do. It sees a line
// about each paper: title, kind, length and headings, never the writing itself.
// It changes the app; what's in a paper it hands to that paper's own chat.

import type { ChatCall } from "../../shared/api";
import { featuresOf, isMode, modeOf, type WritingMode } from "../../shared/modes";
import { wordCount } from "../../shared/rules";
import type { Doc, Settings } from "../types";
import { CantWrite } from "../editor/chatWrite";
import { COMMANDS } from "../commands/registry";
import { ACTION_BY_ID, commandLines, NEEDS_NO_PAPER, type ActionId } from "./actions";
import { changeSettings, changeShortcut, doneWith, list, type AppEnv, type SettingsChange } from "./chatEdits";
import { textBlocks } from "./docText";
import { manyOf, panelOrder, type Kinds } from "./kinds";
import { getMe, named, setMe, type Me } from "./me";
import { addRequest, getRequests, removeRequest } from "./requests";
import type { CallResult } from "./useChats";
import type { View } from "./view";

/** Commands Inky may run: none that delete, replace the app, or need the writer's own click. */
const OFF_LIMITS = new Set<ActionId>(["inky", "new", "open-file", "update-now", "chat", "palette", "undo", "redo", "proof-fix-all", "image", "link", "unlink"]);
export const canRun = (id: string): id is ActionId => Object.hasOwn(ACTION_BY_ID, id) && !OFF_LIMITS.has(id as ActionId) && ACTION_BY_ID[id as ActionId].group !== "Format";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const short = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** A line for each paper, newest first, labelled P1, P2… `ids` are in the same order. */
export function describePapers(docs: Doc[], openId: string | undefined): { text: string; ids: string[] } {
  const shown = docs.slice(0, 200);
  const lines = shown.map((d, i) => {
    const blocks = textBlocks(d.content);
    const words = wordCount(blocks.map((b) => b.text).join("\n\n"));
    // The first heading is the title already.
    const headings = blocks.filter((b, at) => b.kind === "heading" && at > 0).slice(0, 12);
    const has = [d.setup.thesis.trim() ? `a ${modeOf(d.mode).thesis.short}` : "", d.plan?.length ? "a plan" : ""].filter(Boolean);
    return [
      // A paper with no heading is named by its first line, which is the writer's text: only a glimpse of it.
      `P${i + 1} "${short(d.title || "Untitled", blocks[0]?.kind === "heading" ? 100 : 48)}"`,
      modeOf(d.mode).label.toLowerCase(),
      `${words}${d.setup.wordTarget ? ` of ${d.setup.wordTarget}` : ""} words`,
      `started ${day(d.createdAt)}, last changed ${day(d.updatedAt)}`,
      ...(has.length ? [`has ${list(has)}`] : []),
      ...(headings.length ? [`headings: ${headings.map((h) => short(h.text, 60)).join("; ")}`] : []),
      ...(d.id === openId ? ["open now"] : []),
    ].join(" · ");
  });
  if (docs.length > shown.length) lines.push(`(and ${docs.length - shown.length} older ones)`);
  return { text: lines.join("\n"), ids: shown.map((d) => d.id) };
}

/** The app as it is now, for Inky: settings, commands and keys, and Inky itself. */
export function describeForInky(s: Settings, v: View, kinds: Kinds, open: Doc | null, me: Me): string {
  const mode = open ? modeOf(open.mode).id : undefined;
  const own = (Object.keys(kinds) as WritingMode[]).filter((k) => kinds[k]?.look).map(manyOf);
  const asked = getRequests().slice(0, 20);
  return [
    `Today is ${day(Date.now())}.`,
    `Settings now: theme ${v.theme}, font ${v.font}, text_size ${v.textSize}, line_spacing ${v.spacing}, indent_first_lines ${v.indentAll}, zoom ${v.zoom}, show_as_sheet ${v.sheet}, show_toolbar ${v.toolbar}, show_side_panel ${s.panelOpen}, spell_check ${v.check}, ai_proofreading ${v.aiCheck}, english ${v.dialect}.`,
    ...(own.length ? [`With a look of their own: ${list(own)}.`] : []),
    mode
      ? `The open paper is ${modeOf(mode).label.toLowerCase()} (kind "${mode}"). Side panel order: ${panelOrder(kinds, mode).join(", ")}.${kinds[mode]?.hidden ? ` Hidden: ${kinds[mode]!.hidden!.join(", ")}.` : ""} It uses: ${Object.entries(featuresOf(open!)).flatMap(([f, on]) => (on ? [f] : [])).join(", ")}.`
      : "No paper is open.",
    `You: called ${me.name}, ink ${me.ink}, wear ${me.wear}, animations ${me.lively}, show_in_corner ${me.shown}.`,
    ...(asked.length ? [`Requests written down already: ${asked.map((r) => `"${short(r.title, 80)}"`).join(", ")}.`] : []),
    `The command key is "${s.trigger}": typed in the page and then a letter, it runs a command. ${s.trigger}${s.trigger} types the character itself. Letters now: ${COMMANDS.map((c) => `${c.id} ${s.keys[c.id]}`).join(", ")}.`,
    "Everything the app can do, with its keys (Ctrl shortcuts are fixed; commands with an [id] can be run with run_command). All of it is in the command palette, Ctrl+/ :",
    ...commandLines(s, canRun),
  ].join("\n");
}

export type InkyEnv = AppEnv & {
  openDoc(): Doc | null;
  /** The papers' ids, in the order Inky was told of them. */
  papers(): string[];
  openPaper(id: string): Promise<boolean>;
  newPaper(p: { mode?: WritingMode; assignment?: string; thesis?: string }): Promise<void>;
  /** Sends a request to a paper's own chat. Resolves to why it couldn't, or null. */
  askPaper(id: string, request: string): Promise<string | null>;
  /** This message came from a paper's chat, so it isn't sent back to one. */
  passedOn: boolean;
};

export async function runInkyCall(call: ChatCall, env: InkyEnv): Promise<CallResult> {
  try {
    return await run(call, env);
  } catch (e) {
    if (e instanceof CantWrite) return { result: `Not done: ${e.message}`, failed: true };
    throw e;
  }
}

async function run(call: ChatCall, env: InkyEnv): Promise<CallResult> {
  const done = doneWith(env);
  const open = env.openDoc();
  const paper = (label: string | undefined) => {
    if (label === undefined) {
      if (!open) throw new CantWrite("No paper is open. Say which paper.");
      return open.id;
    }
    const id = env.papers()[Number(/^P?(\d+)$/i.exec(label.trim())?.[1]) - 1];
    if (!id) throw new CantWrite(`There is no paper ${label}.`);
    return id;
  };

  switch (call.name) {
    case "change_settings":
      return changeSettings(call.input as SettingsChange, env, open ? modeOf(open.mode).id : undefined);
    case "change_shortcut":
      return changeShortcut(call.input as Parameters<typeof changeShortcut>[0], env);
    case "run_command": {
      const { id } = call.input as { id: string };
      if (!canRun(id)) throw new CantWrite(Object.hasOwn(ACTION_BY_ID, id) ? "The student has to do that one themselves. Tell them how." : `There is no command ${id}.`);
      if (!open && !NEEDS_NO_PAPER.has(id)) throw new CantWrite("That one needs a paper open. Open one first.");
      env.run(id);
      return done(named(ACTION_BY_ID[id].label), "Done: it's on their screen.");
    }
    case "open_paper": {
      const id = paper((call.input as { paper: string }).paper);
      if (!(await env.openPaper(id))) throw new CantWrite("That paper isn't there any more.");
      return done(`Opened “${short(env.openDoc()?.title || "Untitled", 60)}”`, "Done: it's open.");
    }
    case "new_paper": {
      const p = call.input as { kind?: string; assignment?: string; thesis?: string };
      await env.newPaper({ mode: isMode(p.kind) ? p.kind : undefined, assignment: p.assignment?.trim(), thesis: p.thesis?.trim() });
      return done("Started a new paper", "Done: its setup is on their screen to look over. It's saved when they press Start writing.");
    }
    case "ask_paper_chat": {
      const p = call.input as { paper?: string; request: string };
      if (env.passedOn) throw new CantWrite("This request came from a paper's chat, so don't send it back there. Do what you can, and tell the student the rest.");
      const why = await env.askPaper(paper(p.paper), p.request.trim());
      if (why) throw new CantWrite(why);
      return done(`Asked this paper's chat: “${short(p.request, 80)}”`, "Done: the paper is open and its chat is answering there. You won't see the answer.");
    }
    case "change_inky": {
      const p = call.input as { name?: string; ink?: Me["ink"]; wear?: Me["wear"]; animations?: boolean; show_in_corner?: boolean };
      const old = getMe();
      setMe({
        ...(p.name === undefined ? {} : { name: p.name }),
        ...(p.ink ? { ink: p.ink } : {}),
        ...(p.wear ? { wear: p.wear } : {}),
        ...(p.animations === undefined ? {} : { lively: p.animations }),
        ...(p.show_in_corner === undefined ? {} : { shown: p.show_in_corner }),
      });
      const now = getMe();
      const did = [
        ...(now.name !== old.name ? [`now called ${now.name}`] : []),
        ...(now.ink !== old.ink ? [`${now.ink} ink`] : []),
        ...(now.wear !== old.wear ? [now.wear === "none" ? "wearing nothing extra" : now.wear === "glasses" ? "wearing glasses" : `wearing a ${now.wear === "bow" ? "bow tie" : now.wear}`] : []),
        ...(now.lively !== old.lively ? [`animations ${now.lively ? "on" : "off"}`] : []),
        ...(now.shown !== old.shown ? [now.shown ? "shown in the corner" : "out of the corner"] : []),
      ];
      if (!did.length) throw new CantWrite("It's like that already.");
      return done(`${old.name}: ${did.join(", ")}`, "Done.", () => (setMe(old), null), "inky-look");
    }
    case "request_feature": {
      const p = call.input as { title: string; details: string };
      const r = addRequest(p.title, p.details);
      return done(
        `Wrote down a request: “${r.title}”`,
        "Done: it's in their list. It hasn't been sent; they can look it over and post it with See, under your reply.",
        () => (removeRequest(r.id), null),
        "requests",
      );
    }
  }
  throw new CantWrite(`There is no tool called ${call.name}.`);
}
