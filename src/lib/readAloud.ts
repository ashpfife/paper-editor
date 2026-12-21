// Reads the draft aloud, a sentence at a time, so you hear what the eye skips.
// Only voices that run on this computer are used: the browser's "online" ones
// would send the paper to someone else's server.

import type { Editor } from "@tiptap/core";
import { toast } from "./toast";
import { reviseBlocks, spotlight } from "../editor/spotlight";
import { CITE, sentencesOf, type Sentence } from "./revise";

export type ReadState = { on: boolean; paused: boolean; rate: number };
export const RATES = [0.8, 1, 1.25, 1.5, 2];
const RATE_KEY = "inkling.readRate";

const savedRate = () => {
  const n = Number(localStorage.getItem(RATE_KEY));
  return RATES.includes(n) ? n : 1;
};
let state: ReadState = { on: false, paused: false, rate: savedRate() };
const listeners = new Set<() => void>();
const set = (patch: Partial<ReadState>) => {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
};
export const readAloudState = () => state;
export const onReadAloud = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

const synth = () => (typeof window !== "undefined" ? window.speechSynthesis : undefined);

/** The computer's voices; they can take a moment to load the first time. */
async function localVoice(lang: string): Promise<SpeechSynthesisVoice | null> {
  const s = synth();
  if (!s) return null;
  if (!s.getVoices().length)
    await new Promise<void>((done) => {
      const t = setTimeout(done, 1500);
      s.addEventListener("voiceschanged", () => (clearTimeout(t), done()), { once: true });
    });
  const local = s.getVoices().filter((v) => v.localService);
  const en = local.filter((v) => v.lang.toLowerCase().startsWith("en"));
  return en.find((v) => v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase()) ?? en.find((v) => v.default) ?? en[0] ?? local[0] ?? null;
}

let run = 0;
let current: { editor: Editor; voice: SpeechSynthesisVoice } | null = null;

const sentencesFrom = (editor: Editor, pos: number): Sentence[] =>
  reviseBlocks(editor.state.doc, { quotes: true }).flatMap(sentencesOf).filter((s) => s.to > pos && /[\p{L}\p{N}]/u.test(s.text));

/** Starts at the sentence the cursor is in (or the top, from the end). Resolves to why it can't, or null. */
export async function readAloud(editor: Editor, lang: string): Promise<string | null> {
  stopReading();
  const my = ++run;
  const voice = await localVoice(lang);
  if (my !== run) return null;
  if (!voice) return "This computer has no voice of its own to read with. Add one in its speech settings.";
  const start = editor.state.selection.from;
  const next = sentencesFrom(editor, start)[0] ?? sentencesFrom(editor, 0)[0];
  if (!next) return "There's nothing to read yet.";
  current = { editor, voice };
  set({ on: true, paused: false });
  speak(next, my);
  return null;
}

function speak(s: Sentence, my: number) {
  if (!current || my !== run || current.editor.isDestroyed) return stopReading();
  const { editor, voice } = current;
  spotlight(editor.view, [{ from: s.from, to: s.to }], "reading");
  const at = editor.view.domAtPos(s.from).node;
  (at instanceof Element ? at : at.parentElement)?.scrollIntoView({ block: "center", behavior: "smooth" });
  const u = new SpeechSynthesisUtterance(s.text.replaceAll(CITE, " "));
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = state.rate;
  let started = false;
  u.onstart = () => (started = true);
  const failed = () => {
    if (my !== run) return;
    stopReading();
    toast("The computer's voice didn't start. Check its sound and speech settings.", { kind: "error" });
  };
  u.onend = () => {
    if (my !== run || editor.isDestroyed) return;
    // With no way to play sound, a sentence "ends" without starting.
    if (!started) return failed();
    // The draft may have changed while it was read: find the next sentence afresh.
    const next = sentencesFrom(editor, s.to)[0];
    if (next) speak(next, my);
    else stopReading();
  };
  u.onerror = failed;
  // Kept so the browser doesn't drop it before it ends.
  speaking = u;
  reading = s;
  synth()!.speak(u);
}
let speaking: SpeechSynthesisUtterance | null = null;
let reading: Sentence | null = null;

export function stopReading() {
  run++;
  synth()?.cancel();
  if (current && !current.editor.isDestroyed) spotlight(current.editor.view, []);
  current = null;
  if (speaking) speaking.onstart = speaking.onend = speaking.onerror = null;
  speaking = reading = null;
  if (state.on) set({ on: false, paused: false });
}

/** Pause and carry on. The sentence starts over: some computers' voices can't resume mid-word. */
export function togglePause() {
  if (!current || !reading) return;
  if (state.paused) {
    set({ paused: false });
    speak(reading, ++run);
  } else {
    run++;
    synth()?.cancel();
    set({ paused: true });
  }
}

export function setRate(rate: number) {
  localStorage.setItem(RATE_KEY, String(rate));
  set({ rate });
  if (!current || !reading || state.paused) return;
  synth()?.cancel();
  speak(reading, ++run);
}
