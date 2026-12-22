import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { EditorContent, generateJSON, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { TextSelection } from "@tiptap/pm/state";
import type { CommandId, Doc, LogEvent, PaperFormat, Settings, Version } from "./types";
import { CommandController } from "./editor/controller";
import { commandExtension } from "./editor/commandExtension";
import { indentExtension, indentsForPaste } from "./editor/indent";
import { loadView, saveView, stepText, stepZoom, DEFAULT_VIEW, fontOf, spacingOf, type View } from "./lib/view";
import { loadKinds, lookOf, LOOK_KEYS, panelOrder, saveKinds, withKind, type Kinds } from "./lib/kinds";
import { PageEdge, Resizer, ViewControls } from "./components/ViewControls";
import { PopOut, type PopName } from "./components/PopOut";
import { copyRichText, downloadFile, fileSafe, toMarkdown } from "./editor/markdown";
import * as store from "./lib/storage";
import * as api from "./lib/api";
import { trimDraft, wordCount } from "../shared/rules";
import { citeOf } from "../shared/sources";
import { partText, useSources } from "./lib/useSources";
import { SourcesOverlay } from "./components/SourcesOverlay";
import { CommandOverlay } from "./components/CommandOverlay";
import { SidePanel } from "./components/SidePanel";
import { SetupScreen, type PageFile, type SetupInput } from "./components/SetupScreen";
import { DocList } from "./components/DocList";
import { HomeScreen } from "./components/HomeScreen";
import { SettingsOverlay } from "./components/SettingsOverlay";
import { ChatPanel } from "./components/ChatPanel";
import { InkyButton, InkyPanel } from "./components/InkyPanel";
import { RequestsOverlay } from "./components/RequestsOverlay";
import type { Mood } from "./components/Inky";
import { PlanScreen } from "./components/PlanScreen";
import { fromGroups, insertTitles, isBlank, missingTitles, placeAt, planFor, planFromDraft, toGroups, toParagraphPlan, type Place } from "./editor/paragraphs";
import { featuresOf, isMode, modeOf, type WritingMode } from "../shared/modes";
import { useChats, type Slot } from "./lib/useChats";
import { describeApp, runCall, type EditEnv } from "./lib/chatEdits";
import { describeForInky, describePapers, runInkyCall, type InkyEnv } from "./lib/inky";
import { getMe, useMe } from "./lib/me";
import type { ChatRequest, InkyRequest } from "../shared/api";
import { findExtension } from "./editor/find";
import { FindBar } from "./components/FindBar";
import { Toolbar } from "./components/Toolbar";
import { CommandPalette } from "./components/CommandPalette";
import { HelpOverlay } from "./components/HelpOverlay";
import { Toasts } from "./components/Toasts";
import { Icon } from "./components/Icon";
import { FormatBar } from "./components/FormatBar";
import { CheckCard, LinkBubble, LinkEditor, linkEditFor, type LinkEdit } from "./components/EditorPopups";
import { chainNow, formattingExtensions, formattingForPaste, insertImages, runFormat, starterKitOptions, type FormatCommand } from "./editor/formatting";
import { applyFix, checkExtension, fixClear, ignoreIssue, keepFix, nextIssue, putBack, recheck, setCheckEnabled, type Issue } from "./editor/check";
import { namesIn } from "./editor/known";
import { proofreader } from "./lib/proofreader";
import { checker, type CheckStatus } from "./lib/checker";
import { updateNow } from "./components/UpdatesSection";
import { Tour, tourSeen } from "./components/Tour";
import { isBlank as isBlankPaper } from "./lib/syncRules";
import { UpdateNotice } from "./components/UpdateNotice";
import { isSkipped, useLater } from "./lib/updateLater";
import type { SettingsSection } from "./components/SettingsOverlay";
import { settleToasts, toast } from "./lib/toast";
import { blankFront, frontOf, nameIn, pageCss, titleIn } from "../shared/front";
import { plain, worksList, styleOf, type CiteStyle } from "../shared/cite";
import {
  citationExtensions,
  citationsForPaste,
  citedIds,
  goToWorksCited,
  insertCitation,
  refreshCitations,
  updateCitation,
  type CitationAttrs,
  type CiteContext,
} from "./editor/citations";
import { spotlightExtension } from "./editor/spotlight";
import { detailsOf, worksOf } from "./lib/works";
import { contentText } from "./lib/docText";
import { bigCut, EVERY_MS } from "./lib/versions";
import { OpenError, PAPER_ACCEPT, paperHtml } from "./lib/openPaper";
import { readAloud, stopReading } from "./lib/readAloud";
import { isPlanFile } from "../shared/planFile";
import { normalizePlan } from "./editor/paragraphs";
import { PlanImport, type PlanParts } from "./components/PlanImport";
import { CitePicker, type CitePick } from "./components/CitePicker";
import { CitationCard } from "./components/CitationCard";
import { FormatOverlay } from "./components/FormatOverlay";
import { PaperFront } from "./components/PaperFront";
import { VersionsOverlay } from "./components/VersionsOverlay";
import { ReadAloudBar } from "./components/ReadAloudBar";
import type { PanelTab } from "./components/SidePanel";
import type { SourcesStart } from "./components/SourcesOverlay";
import { downloadBlob, minutesLabel, textStats, toDocx, toPlainText } from "./lib/exporters";
import { IS_DESKTOP, desktop, useUpdate, type MenuAction } from "./lib/desktop";
import { IS_SITE, personName, startAccount, useAccount } from "./lib/account";
import { onArrived, setPage, typing, useSync } from "./lib/sync";
import { same } from "./lib/syncRules";
import { syncWords } from "./components/AccountSection";
import { IS_MAC, NEEDS_NO_PAPER, type ActionId } from "./lib/actions";

type Overlay =
  | null
  | { kind: "setup"; isNew: boolean; parts?: boolean }
  | { kind: "documents" }
  /** `start`: straight to typing one in or one source's details. `cite`: back to the picker after. */
  | { kind: "sources"; start?: SourcesStart; cite?: boolean }
  /** `addTo`: where the citation is that gets another source. */
  | { kind: "cite"; addTo?: number }
  | { kind: "format" }
  | { kind: "versions" }
  | { kind: "settings"; focusAi?: boolean; section?: SettingsSection }
  | { kind: "plan" }
  /** `text`: a plan file that was opened, ready to look over. */
  | { kind: "plan-import"; text?: string }
  | { kind: "palette" }
  | { kind: "requests" }
  /** `first`: opened by itself; `setup`: the new paper's setup comes after it. */
  | { kind: "tour"; first?: boolean; setup?: boolean }
  | { kind: "help" };

const TIP_KEY = "paper-editor.tipDismissed";
/** Where Inky's conversations are kept, beside the papers' (whose ids are UUIDs). */
const INKY_CHATS = "inky";

const STYLE_KEY = "inkling.citeStyle";
/** A new paper cites the way the last one did. */
const lastStyle = (): CiteStyle => styleOf(localStorage.getItem(STYLE_KEY) as CiteStyle)?.id ?? "mla";
const TAB_KEY = "inkling.panelTab";
const SPEECH_LANG = { us: "en-US", uk: "en-GB", ca: "en-CA", au: "en-AU", in: "en-IN" } as const;

const AUTOSAVE_MS = 1000;
const POPPED_KEY = "paper-editor.popped";
/** The window a chat pops out into goes with its place, not with the chat in it. */
const popName = (s: Slot): PopName => (["chat", "chat-2", "chat-3"] as const)[s.key];
function loadPopped(): Record<PopName, boolean> {
  const none = { chat: false, "chat-2": false, "chat-3": false, panel: false };
  if (!IS_DESKTOP) return none;
  try {
    return { ...none, ...JSON.parse(localStorage.getItem(POPPED_KEY) ?? "{}") };
  } catch {
    return none;
  }
}
const COVERAGE_DEBOUNCE_MS = 1500;

function titleOf(editor: Editor): string {
  return nameIn(editor.getJSON());
}

function nextPointIndex(doc: Doc): number | null {
  const { points } = doc.setup;
  if (!points.length) return null;
  if (!doc.coverage.checkedAt) return 0;
  return doc.coverage.nextPoint != null && doc.coverage.nextPoint < points.length ? doc.coverage.nextPoint : null;
}

/** Active direction, else next unaddressed point, else first uncovered requirement. */
function nextUpOf(doc: Doc): string {
  if (doc.activeDirection) return doc.activeDirection;
  const p = nextPointIndex(doc);
  if (p != null) return `${modeOf(doc.mode).points.one} ${p + 1}: ${doc.setup.points[p]}`;
  const req = doc.setup.requirements.find((r) => (doc.coverage.requirements[r.id] ?? "not_started") !== "covered");
  return req ? req.text : "";
}

const MODE_KEY = "inkling.mode";
/** A new paper, of the kind the writer last picked. */
function newPaper(): Doc {
  const last = localStorage.getItem(MODE_KEY);
  return { ...store.newDoc(), ...(isMode(last) && last !== "essay" ? { mode: last satisfies WritingMode } : {}) };
}
const titlesOf = (plan: NonNullable<Doc["plan"]>) => plan.map((e) => `${e.type}:${e.section?.title ?? ""}`).join("|");

/** The doc list with `d` replaced or added, newest first (the order storage.listDocs uses). */
function upsertDoc(all: Doc[], d: Doc): Doc[] {
  return [d, ...all.filter((x) => x.id !== d.id)].sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(() => store.loadSettings());
  // ---- view: zoom, text size, indents, side widths (this computer only) ----
  /** The writer's own defaults for each kind of writing. */
  const [kinds, setKindsState] = useState<Kinds>(() => loadKinds());
  const kindsRef = useRef(kinds);
  const setKinds = useCallback((k: Kinds) => {
    kindsRef.current = k;
    setKindsState(k);
    saveKinds(k);
  }, []);
  const [doc, setDocState] = useState<Doc | null>(null);
  const [baseView, setBaseView] = useState<View>(() => loadView());
  const baseRef = useRef(baseView);
  /** A kind of writing with its own look puts it over the shared one. */
  const ownLook = doc ? kinds[modeOf(doc.mode).id]?.look : undefined;
  const view = useMemo<View>(() => ({ ...baseView, ...ownLook }), [baseView, ownLook]);
  const viewRef = useRef(view);
  viewRef.current = view;
  const setView = useCallback(
    (fn: (v: View) => View) => {
      const next = fn(viewRef.current);
      viewRef.current = next;
      const mode = docRef.current && modeOf(docRef.current.mode).id;
      const own = mode && kindsRef.current[mode]?.look;
      // Changing the font in a story whose kind has its own look changes it for stories.
      if (own && LOOK_KEYS.some((k) => own[k] !== next[k])) setKinds(withKind(kindsRef.current, mode, { look: lookOf(next) }));
      const base = own ? { ...next, ...lookOf(baseRef.current) } : next;
      baseRef.current = base;
      setBaseView(base);
      saveView(base);
    },
    [setKinds],
  );
  /** The desktop app starts on the home screen (a list of papers) when there are any. */
  const [home, setHome] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  useEffect(() => {
    if (overlay || home) settleToasts();
  }, [overlay, home]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const [words, setWords] = useState(0);
  /** The paragraph the cursor is in, and the one planned for there. */
  const [place, setPlace] = useState<Place>({ paragraph: null, planned: null });
  const placeRef = useRef(place);
  const trackParagraph = useCallback((ed: Editor) => {
    const p = placeAt(ed.state.doc, ed.state.selection.head, docRef.current?.plan);
    if (p.paragraph === placeRef.current.paragraph && p.planned === placeRef.current.planned) return;
    placeRef.current = p;
    setPlace(p);
  }, []);
  const [aiMode, setAiMode] = useState<"live" | "mock" | "offline" | null>(null);
  const [saved, setSavedState] = useState(true);
  const savedRef = useRef(true);
  const setSaved = useCallback((on: boolean) => {
    savedRef.current = on;
    setSavedState(on);
    if (!on) typing(docRef.current?.id);
  }, []);
  const account = useAccount();
  const sync = useSync();
  const [readingSetup, setReadingSetup] = useState(false);
  /** Find bar: open, with replace showing; token re-focuses it on a repeat Ctrl+F. */
  const [find, setFind] = useState<{ replace: boolean; token: number } | null>(null);
  /** Focus mode: only the page (toolbar, sides and status bar step away). */
  const [focusMode, setFocusMode] = useState(false);
  const focusModeRef = useRef(false);
  focusModeRef.current = focusMode;
  const [statsOpen, setStatsOpen] = useState(false);
  const [panelTab, setPanelTabState] = useState<PanelTab>(() => {
    const t = localStorage.getItem(TAB_KEY);
    return t === "outline" || t === "revise" ? t : "guide";
  });
  const setPanelTab = useCallback((t: PanelTab) => {
    localStorage.setItem(TAB_KEY, t);
    setPanelTabState(t);
  }, []);
  /** Words highlighted, for "12 of 840 words". */
  const [selWords, setSelWords] = useState(0);
  const [tipShown, setTipShown] = useState(() => !localStorage.getItem(TIP_KEY));
  /** Spelling and grammar: the problems now, the checker's state, and the open card. */
  const [issues, setIssues] = useState<Issue[]>([]);
  const [checkStatus, setCheckStatus] = useState<CheckStatus>(checker.status);
  const [checkCard, setCheckCard] = useState<{ issue: Issue; focusFirst: boolean } | null>(null);
  const checkCardRef = useRef(checkCard);
  checkCardRef.current = checkCard;
  /** The link editor (Ctrl+K), when open. */
  const [linkEdit, setLinkEdit] = useState<LinkEdit | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const paperInput = useRef<HTMLInputElement>(null);
  /** The browser's own spell check, when Inkling's isn't on (or can't run). */
  const nativeSpell = useRef(true);
  nativeSpell.current = !view.check || checkStatus === "failed";
  const update = useUpdate();
  const updateLater = useLater();
  const updateReady =
    update && (update.status === "available" || update.status === "ready") && !isSkipped(update.latest?.version, updateLater) ? (update.latest?.version ?? null) : null;

  // Theme: light, dark, or the computer's; the desktop app's windows follow it too.
  useEffect(() => {
    const root = document.documentElement;
    if (view.theme === "system") delete root.dataset.theme;
    else root.dataset.theme = view.theme;
    void desktop?.setTheme(view.theme);
  }, [view.theme]);

  const settingsRef = useRef(settings);
  const docRef = useRef<Doc | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const coverageTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const coverageCtrl = useRef<AbortController | null>(null);
  const setupCtrl = useRef<AbortController | null>(null);
  const overlayRef = useRef<Overlay>(null);
  overlayRef.current = overlay;

  // Sources are read in the background; held while setup is open so they're
  // read once, against the thesis about to be saved.
  const sources = useSources(doc, overlay?.kind === "setup");
  const sourcesRef = useRef(sources);
  // Where new papers' source folders go (from the server; null until known).
  const [folderRoot, setFolderRoot] = useState<string | null>(null);
  useEffect(() => {
    if (IS_SITE || folderRoot || aiMode === "offline") return;
    void api.folderRoot().then((r) => r && setFolderRoot(r));
  }, [aiMode, folderRoot]);
  /** A folder for this paper under the root, named by when it was started. */
  const suggestFolder = useCallback(
    (d: Doc) => (folderRoot ? joinPath(folderRoot, "Paper " + stamp(d.createdAt)) : undefined),
    [folderRoot],
  );
  sourcesRef.current = sources;
  /** Digests of the open doc's sources, in the order they were added. */
  const sourceDigests = useCallback(
    () => sourcesRef.current.getList().flatMap((s) => (s.digest ? [s.digest] : [])),
    [],
  );

  // Zoom: Ctrl+= / Ctrl+- / Ctrl+0 and Ctrl+wheel (in place of the browser's
  // zoom). Text size: Ctrl+Shift+> / Ctrl+Shift+< (as in Word).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key;
      let act: ((v: View) => View) | null = null;
      const sizeKey = e.shiftKey && (k === ">" || e.code === "Period") ? 1 : e.shiftKey && (k === "<" || e.code === "Comma") ? -1 : 0;
      // With text selected in the draft, the keys size that text (as in Word); otherwise the whole page's text.
      const ed = editorRef.current;
      if (sizeKey && ed && !ed.isDestroyed && ed.view.hasFocus() && !ed.state.selection.empty) {
        e.preventDefault();
        e.stopPropagation();
        runFormat(ed, sizeKey > 0 ? "size-up" : "size-down");
        return;
      }
      if (sizeKey > 0) act = (v) => ({ ...v, textSize: stepText(v.textSize, 1) });
      else if (sizeKey < 0) act = (v) => ({ ...v, textSize: stepText(v.textSize, -1) });
      else if (k === "=" || k === "+" || e.code === "NumpadAdd") act = (v) => ({ ...v, zoom: stepZoom(v.zoom, 1) });
      else if (k === "-" || k === "_" || e.code === "NumpadSubtract") act = (v) => ({ ...v, zoom: stepZoom(v.zoom, -1) });
      else if (k === "0" || e.code === "Numpad0") act = (v) => ({ ...v, zoom: 1 });
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      setView(act);
    };
    let wheel = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      // Trackpad pinches send many small steps: add them up.
      wheel += e.deltaY;
      if (Math.abs(wheel) < 40) return;
      const dir = wheel < 0 ? 1 : -1;
      wheel = 0;
      setView((v) => ({ ...v, zoom: stepZoom(v.zoom, dir) }));
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", onWheel);
    };
  }, [setView]);

  // ---- chat (left side) ----
  // A chat that was popped out when the desktop app closed opens again with it.
  const [chatOpen, setChatOpen] = useState(() => loadPopped().chat);
  // ---- pop-out windows for the chat and the side panel ----
  // In the desktop app, windows can open without a click, so popped-out ones come back at start.
  const [popped, setPopped] = useState<Record<PopName, boolean>>(loadPopped);
  useEffect(() => {
    if (IS_DESKTOP) localStorage.setItem(POPPED_KEY, JSON.stringify(popped));
  }, [popped]);
  const popWin = useRef<Partial<Record<PopName, Window | null>>>({});
  const togglePop = useCallback((name: PopName) => setPopped((p) => ({ ...p, [name]: !p[name] })), []);
  const chatInputs = useRef(new Map<number, HTMLTextAreaElement>());
  /** The chat last typed in: |c goes back to it. */
  const chatAt = useRef(0);
  /** When Esc last left the chat: a second Esc right after hides it. */
  const chatEscAt = useRef(0);
  const focusChat = useCallback((key?: number) => {
    const { slots } = chatsRef.current;
    const slot = slots.find((s) => s.key === (key ?? chatAt.current)) ?? slots[0];
    if (!slot) return;
    popWin.current[popName(slot)]?.focus(); // popped out: bring its window forward
    chatInputs.current.get(slot.key)?.focus();
  }, []);
  /** Everything the chat sees, gathered fresh for each message. */
  const chatContext = useCallback((): Omit<ChatRequest, "messages"> | null => {
    const d = docRef.current;
    const ed = editorRef.current;
    if (!d) return null;
    return {
      setup: {
        assignment: d.setup.assignment,
        thesis: d.setup.thesis,
        points: d.setup.points,
        requirements: d.setup.requirements.map((r) => r.text),
      },
      plan: (d.plan ?? []).map(toParagraphPlan),
      mode: d.mode,
      app: describeApp(settingsRef.current, viewRef.current, d.mode, citeCtx.current.style),
      cursorParagraph: placeRef.current.paragraph ?? undefined,
      cursorPlanned: placeRef.current.planned ?? undefined,
      draft: ed && !ed.isDestroyed ? ed.getText({ blockSeparator: "\n\n" }) : "",
      sources: sourcesRef.current.getList().map((s, i) => ({
        label: `S${i + 1}`,
        name: s.name,
        cite: s.digest ? citeOf(s.digest) : s.name,
        text: s.partial ? partText(s) : s.kind === "manual" ? `Only its details are known, not its text: ${plain(worksList([{ id: s.id, details: detailsOf(s) }], "apa")[0].runs)}` : s.text,
        media: s.media,
        digest: s.digest,
      })),
    };
  }, []);
  /** How to undo what the chats changed; until the app is closed. */
  const undos = useRef(new Map<string, () => string | null>());
  const editEnv = useRef<Omit<EditEnv, "passedOn"> | null>(null);
  /** Something just happened that Inky shows for a moment. */
  const [moment, setMoment] = useState<Mood | null>(null);
  const momentTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showMoment = useCallback((m: Mood, ms = 2600) => {
    clearTimeout(momentTimer.current);
    setMoment(m);
    momentTimer.current = setTimeout(() => setMoment(null), ms);
  }, []);
  const onReplied = useCallback((ok: boolean) => showMoment(ok ? "done" : "oops"), [showMoment]);
  const chats = useChats(doc?.id ?? null, chatContext, (call, via) => runCall(call, { ...editEnv.current!, passedOn: !!via }), { onEnd: onReplied });
  const chatsRef = useRef(chats);
  chatsRef.current = chats;

  // ---- Inky: the assistant outside the papers ----
  const me = useMe();
  const [inkyOpen, setInkyOpen] = useState(false);
  const inkyInput = useRef<HTMLTextAreaElement>(null);
  const inkyEnv = useRef<Omit<InkyEnv, "passedOn"> | null>(null);
  /** The papers as Inky was last told of them: P1 is the first. */
  const inkyPapers = useRef<string[]>([]);
  const inkyContext = useCallback((): Omit<InkyRequest, "messages"> => {
    const open = docRef.current;
    const papers = describePapers(docsRef.current, open?.id);
    inkyPapers.current = papers.ids;
    return { name: getMe().name, ...(personName() ? { you: personName() } : {}), papers: papers.text, app: describeForInky(settingsRef.current, viewRef.current, kindsRef.current, open, getMe()) };
  }, []);
  const inky = useChats(INKY_CHATS, inkyContext, (call, via) => runInkyCall(call, { ...inkyEnv.current!, passedOn: !!via }), {
    to: "inky",
    onEnd: (ok) => {
      const last = inkyRef.current.threads.find((t) => t.id === inkyRef.current.slots[0]?.thread)?.messages.at(-1);
      showMoment(!ok ? "oops" : last?.changes?.some((c) => c.see === "requests") ? "idea" : "done");
    },
  });
  const inkyRef = useRef(inky);
  inkyRef.current = inky;
  // Esc in the chat goes back to the draft; a second Esc right after hides it.
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || Date.now() - chatEscAt.current > 700) return;
      if (document.activeElement?.closest(".chat")) return;
      chatEscAt.current = 0;
      setChatOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [chatOpen]);

  /** Updates the current doc in the ref (for the editor's callbacks) and in state (for rendering). */
  const patchDoc = useCallback((fn: (d: Doc) => Doc) => {
    const cur = docRef.current;
    if (!cur) return;
    const next = fn(cur);
    docRef.current = next;
    setDocState(next);
  }, []);

  // ---- earlier versions, kept as you write ----
  /** What was last saved, to know whether anything changed. */
  const savedState = useRef<{ docId: string; node: unknown }>({ docId: "", node: null });
  const versionAt = useRef(new Map<string, number>());
  const versionWork = useRef<Promise<unknown>>(Promise.resolve());
  const skipCut = useRef(false);
  /** Called when a save changes the paper; `d` still holds what was saved before. */
  const keepVersion = useCallback((d: Doc, next: unknown) => {
    const now = Date.now();
    const docId = d.id;
    const prev = d.content;
    const prevAt = d.updatedAt;
    const before = wordCount(contentText(prev));
    const after = wordCount(contentText(next));
    const cut = bigCut(before, after) && !skipCut.current;
    skipCut.current = false;
    const last = versionAt.current.get(docId);
    const first = last === undefined;
    if (!first && !cut && (now - last < EVERY_MS || !after)) return;
    versionAt.current.set(docId, now);
    versionWork.current = versionWork.current
      .then(async () => {
        // The first change since the paper was opened, and any big cut, keep it as it was.
        const content = first || cut ? prev : next;
        const words = first || cut ? before : after;
        const newest = (await store.listVersions(docId))[0];
        if (!words || (newest && JSON.stringify(newest.content) === JSON.stringify(content))) return;
        await store.addVersion({ docId, at: first || cut ? prevAt : now, reason: cut ? "before" : "auto", words, content });
      })
      .catch(() => {}); // storage full: the paper itself still saves
  }, []);

  const saveNow = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const d = docRef.current;
    const ed = editorRef.current;
    if (!d) return;
    if (ed && !ed.isDestroyed) {
      const { anchor, head } = ed.state.selection;
      const next = ed.getJSON();
      if (savedState.current.docId !== d.id || savedState.current.node !== ed.state.doc) keepVersion(d, next);
      savedState.current = { docId: d.id, node: ed.state.doc };
      d.content = next;
      d.cursor = { anchor, head };
      d.title = titleOf(ed);
    }
    d.updatedAt = Date.now();
    const snapshot = { ...d };
    // The in-memory list is updated before the write, so T d can open at once.
    setDocs((all) => upsertDoc(all, snapshot));
    await store.putDoc(snapshot);
    setSaved(true);
  }, []);

  const scheduleSave = useCallback(() => {
    setSaved(false);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveNow(), AUTOSAVE_MS);
  }, [saveNow]);

  const log = useCallback((e: Omit<LogEvent, "ts" | "docId">) => {
    const d = docRef.current;
    if (!d) return;
    void store.appendLog({ ts: Date.now(), docId: d.id, ...e });
  }, []);

  // ---- coverage (background, after paragraph breaks) ----
  const refreshCoverage = useCallback(async () => {
    const d = docRef.current;
    const ed = editorRef.current;
    if (!d || !ed || ed.isDestroyed) return;
    if (!d.setup.requirements.length && !d.setup.points.length) return;
    const docId = d.id;
    coverageCtrl.current?.abort();
    const ctrl = new AbortController();
    coverageCtrl.current = ctrl;
    const r = await api.coverage(
      {
        mode: d.mode,
        requirements: d.setup.requirements,
        skeleton: { thesis: d.setup.thesis, points: d.setup.points },
        sources: sourceDigests().map((s, i) => ({ label: `S${i + 1}`, cite: citeOf(s), title: s.title })),
        draft: trimDraft(ed.getText({ blockSeparator: "\n\n" })),
      },
      ctrl.signal,
    );
    if (!r.ok || docRef.current?.id !== docId) return;
    const valid = new Set(d.setup.requirements.map((x) => x.id));
    patchDoc((cur) => ({
      ...cur,
      coverage: {
        requirements: Object.fromEntries(r.data.requirements.filter((x) => valid.has(x.id)).map((x) => [x.id, x.status])),
        currentPoint: r.data.currentPoint,
        nextPoint: r.data.nextPoint,
        checkedAt: Date.now(),
      },
    }));
    scheduleSave();
  }, [patchDoc, scheduleSave, sourceDigests]);

  // ---- citations: drawn from the sources and the paper's style ----
  const citeStyle: CiteStyle = doc?.format?.style ?? (doc && kinds[modeOf(doc.mode).id]?.style) ?? lastStyle();
  const citeCtx = useRef<CiteContext>({ style: citeStyle, works: [] });
  const works = useMemo(() => worksOf(sources.list), [sources.list]);
  citeCtx.current = { style: citeStyle, works };
  const setCiteStyle = useCallback(
    (style: CiteStyle) => {
      localStorage.setItem(STYLE_KEY, style);
      patchDoc((d) => ({ ...d, format: { ...(d.format ?? blankFront(style)), style } }));
      scheduleSave();
    },
    [patchDoc, scheduleSave],
  );

  const names = useMemo(
    () => namesIn(doc?.setup.assignment ?? "", doc?.setup.thesis ?? "", ...(doc?.setup.points ?? []), ...sources.list.flatMap((s) => [s.name, s.text, s.digest ? citeOf(s.digest) : "", JSON.stringify(detailsOf(s) ?? "")])),
    [doc?.setup, sources.list],
  );
  const namesRef = useRef(names);
  namesRef.current = names;
  const aiModeRef = useRef(aiMode);
  aiModeRef.current = aiMode;
  const [proofStatus, setProofStatus] = useState(proofreader.status);
  useEffect(() => proofreader.subscribe(() => setProofStatus(proofreader.status)), []);

  // ---- command controller (one for the app's lifetime) ----
  const controller = useMemo(
    () =>
      new CommandController({
        getSettings: () => settingsRef.current,
        getDocContext: () => {
          const d = docRef.current!;
          const p = nextPointIndex(d);
          return {
            docId: d.id,
            mode: d.mode,
            setup: d.setup,
            coverage: d.coverage,
            activeDirection: d.activeDirection,
            nextPointText: p != null ? d.setup.points[p] : null,
            sources: sourceDigests(),
            // The outline point being written, else the next one.
            focusPoint: d.coverage.currentPoint ?? p,
            paragraphPlan: planFor(d.plan, placeRef.current.planned),
          };
        },
        onUtility: (cmd: CommandId) => utilityRef.current(cmd),
        onDirection: (text) => {
          patchDoc((d) => ({ ...d, activeDirection: text }));
          scheduleSave();
        },
        onParagraphBreak: () => {
          if (docRef.current?.activeDirection) {
            patchDoc((d) => ({ ...d, activeDirection: null }));
            scheduleSave();
          }
          clearTimeout(coverageTimer.current);
          coverageTimer.current = setTimeout(() => void refreshCoverage(), COVERAGE_DEBOUNCE_MS);
        },
        log,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ---- the editor; recreated per document so undo history never crosses docs ----
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure(starterKitOptions),
        ...formattingExtensions(),
        checkExtension({
          enabled: () => viewRef.current.check || viewRef.current.aiCheck !== "off",
          local: () => viewRef.current.check,
          names: () => namesRef.current,
          ai: {
            level: () => viewRef.current.aiCheck,
            scope: () => ({ ai: aiModeRef.current ?? "offline", dialect: viewRef.current.dialect, mode: docRef.current?.mode }),
            busy: () => !controller.idle || !!overlayRef.current || !!checkCardRef.current,
            onWords: (words) =>
              toast(
                words.length <= 3
                  ? `Added ${words.map((w) => `“${w}”`).join(", ")} to your dictionary.`
                  : `Added ${words.length} words to your dictionary.`,
                { action: { label: "Take out", run: () => void checker.removeWords(words) } },
              ),
            onFixed: (list) =>
              toast(list.length === 1 ? `Fixed “${list[0].problem}”.` : `Fixed ${list.length} clear mistakes.`, {
                action: {
                  label: "Put back",
                  run: () => {
                    const ed = editorRef.current;
                    if (ed && !ed.isDestroyed) putBack(ed.view, list.map((i) => i.key));
                  },
                },
              }),
          },
          dialect: () => viewRef.current.dialect,
          onOpen: (issue, how) => setCheckCard({ issue, focusFirst: how === "menu" }),
          onIssues: (list) => {
            setIssues(list);
            const open = checkCardRef.current;
            if (open && open.issue.type !== "fixed" && !list.some((i) => i.key === open.issue.key && i.from === open.issue.from)) setCheckCard(null);
          },
        }),
        Placeholder.configure({ placeholder: `Start writing. Press ${settingsRef.current.trigger} for commands.` }),
        commandExtension(controller),
        indentExtension(() => viewRef.current.indentAll),
        ...citationExtensions(() => citeCtx.current),
        spotlightExtension(),
        findExtension(),
      ],
      content: (doc?.content as object | null) ?? "",
      autofocus: false,
      editorProps: {
        attributes: () => ({ class: "prose", spellcheck: nativeSpell.current ? "true" : "false", "data-testid": "editor" }),
      },
      onCreate: ({ editor: ed }) => {
        editorRef.current = ed;
        setWords(wordCount(ed.getText({ blockSeparator: "\n\n" })));
        const cur = docRef.current?.cursor;
        if (cur) {
          try {
            const max = ed.state.doc.content.size;
            const sel = TextSelection.create(ed.state.doc, Math.min(cur.anchor, max), Math.min(cur.head, max));
            ed.view.dispatch(ed.state.tr.setSelection(sel).setMeta("addToHistory", false));
          } catch {
            /* stale cursor: leave it at the start */
          }
        }
        if (!overlayRef.current) ed.commands.focus(null, { scrollIntoView: true });
        trackParagraph(ed);
      },
      onUpdate: ({ editor: ed }) => {
        setWords(wordCount(ed.getText({ blockSeparator: "\n\n" })));
        trackParagraph(ed);
        scheduleSave();
      },
      onSelectionUpdate: ({ editor: ed }) => {
        trackParagraph(ed);
        const card = checkCardRef.current;
        if (card) {
          const { from, to } = ed.state.selection;
          if (to < card.issue.from || from > card.issue.to) setCheckCard(null);
        }
        const { from, to, empty } = ed.state.selection;
        setSelWords(empty ? 0 : wordCount(ed.state.doc.textBetween(from, to, "\n\n", " ")));
        const d = docRef.current;
        if (d) d.cursor = { anchor: ed.state.selection.anchor, head: ed.state.selection.head };
      },
    },
    [doc?.id],
  );

  useEffect(() => {
    editorRef.current = editor;
    if (import.meta.env.DEV) (window as unknown as { __paper: unknown }).__paper = { editor };
  }, [editor]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) refreshCitations(editor.view);
  }, [editor, works, citeStyle]);
  // The plan changed: the cursor may be on a different part of it.
  useEffect(() => {
    if (editor && !editor.isDestroyed) trackParagraph(editor);
  }, [editor, doc?.plan, trackParagraph]);
  // Reading aloud ends with the paper it was reading.
  useEffect(() => stopReading, [doc?.id]);

  const focusEditor = useCallback(() => {
    // Back to the editor with the cursor where it was (unless the find bar is
    // open). At once, so the next key isn't lost; and again a frame later, for
    // a page that is only just being shown, unless focus has gone elsewhere.
    // view.focus() rather than commands.focus(): the TipTap command waits a frame.
    const focus = () => {
      if ((document.activeElement as HTMLElement | null)?.closest?.(".findbar")) return;
      const ed = editorRef.current;
      if (ed && !ed.isDestroyed && !ed.view.hasFocus()) ed.view.focus();
    };
    focus();
    const at = document.activeElement;
    requestAnimationFrame(() => {
      if (document.activeElement === at || document.activeElement === document.body) focus();
    });
  }, []);

  const closeOverlay = useCallback(() => {
    flushSync(() => setOverlay(null)); // gone before focus moves, or its focus trap takes it back
    // Settings and the guide also open over Home.
    if (homeRef.current) document.querySelector<HTMLElement>('.home [role="listbox"], [data-testid="home-new"]')?.focus();
    else focusEditor();
  }, [focusEditor]);

  // ---- spelling and grammar ----
  useEffect(() => {
    let words = checker.words;
    return checker.subscribe(() => {
      setCheckStatus(checker.status);
      if (checker.words === words) return;
      // The dictionary changed, here or in Settings.
      words = checker.words;
      const ed = editorRef.current;
      if (ed && !ed.isDestroyed) recheck(ed.view);
    });
  }, []);
  // On or off (and the browser's own squiggles the other way round).
  useEffect(() => {
    const ed = editor && !editor.isDestroyed ? editor : null;
    if (!ed) return;
    const on = view.check || view.aiCheck !== "off";
    setCheckEnabled(ed.view, on);
    if (!on) {
      setIssues([]);
      setCheckCard(null);
    }
  }, [editor, view.check, view.aiCheck, checkStatus]);
  // Names in the sources and the setup are spelled right; the kind of writing changes what counts as a slip.
  useEffect(() => {
    const ed = editorRef.current;
    if (ed && !ed.isDestroyed) recheck(ed.view);
  }, [names, doc?.mode, aiMode]);
  useEffect(() => {
    void checker.setDialect(view.dialect).then(() => {
      const ed = editorRef.current;
      if (ed && !ed.isDestroyed) recheck(ed.view);
    });
  }, [view.dialect]);

  const addToDictionary = useCallback((word: string) => {
    void checker.addWord(word);
    setCheckCard(null);
    toast(`Added “${word}” to your dictionary.`, { kind: "success" });
  }, []);

  /** F7: select the next problem and open its card, ready for the keyboard. */
  const goToNextIssue = useCallback(() => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    if (!viewRef.current.check) {
      setView((v) => ({ ...v, check: true }));
      toast("Spelling and grammar check is on.");
      return;
    }
    const next = nextIssue(ed.state, ed.state.selection.to);
    if (!next) {
      toast(checker.status === "loading" ? "Still getting the checker ready…" : "No spelling or grammar issues.", { kind: "success" });
      return;
    }
    ed.chain().setTextSelection({ from: next.from, to: next.to }).scrollIntoView().run();
    setCheckCard({ issue: next, focusFirst: true });
  }, [setView]);

  // ---- documents ----
  const openDoc = useCallback(
    async (d: Doc, showSetup = false) => {
      controller.reset();
      coverageCtrl.current?.abort();
      setupCtrl.current?.abort();
      setReadingSetup(false);
      clearTimeout(coverageTimer.current);
      if (docRef.current && docRef.current.id !== d.id) await saveNow();
      docRef.current = d;
      store.setLastDocId(d.id);
      setDocState(d);
      setOverlay(showSetup ? { kind: "setup", isNew: true } : null);
    },
    [controller, saveNow],
  );

  /** Back to the home screen (desktop app): the paper is saved first. */
  const goHome = useCallback(async () => {
    await saveNow();
    setOverlay(null);
    setDocs(await store.listDocs());
    setHome(true);
  }, [saveNow]);
  useEffect(() => {
    // Older desktop builds asked for Home with this event; still honoured.
    const onHome = () => void goHome();
    window.addEventListener("paper-editor:home", onHome);
    return () => window.removeEventListener("paper-editor:home", onHome);
  }, [goHome]);

  const createDoc = useCallback(async (start?: { mode?: WritingMode; assignment?: string; thesis?: string }) => {
    const d = newPaper();
    if (start?.mode) d.mode = start.mode === "essay" ? undefined : start.mode;
    d.setup = { ...d.setup, ...(start?.assignment ? { assignment: start.assignment } : {}), ...(start?.thesis ? { thesis: start.thesis } : {}) };
    setDocs((all) => upsertDoc(all, d));
    await store.putDoc(d);
    await openDoc(d, true);
  }, [openDoc]);

  /** The writing in a Word, Markdown or text file, as the page's content; or its text, if it's a plan in Inkling's layout. */
  const readPaperFile = useCallback(async (file: File): Promise<PageFile | { plan: string }> => {
    if (/\.(?:md|markdown|txt)$/i.test(file.name)) {
      const text = await file.text();
      if (isPlanFile(text)) return { plan: text };
    }
    try {
      const content = generateJSON(await paperHtml(file), [
        StarterKit.configure(starterKitOptions),
        ...formattingExtensions(),
        indentExtension(() => false),
        ...citationExtensions(() => ({ style: "mla", works: [] })),
      ]);
      return { name: file.name, content, words: wordCount(contentText(content)) };
    } catch (e) {
      throw e instanceof OpenError ? e : new OpenError(`“${file.name}” couldn't be opened.`);
    }
  }, []);

  /** A Word, Markdown or text file becomes a new paper; the file isn't touched. */
  const openPaperFile = useCallback(
    async (file: File) => {
      try {
        const got = await readPaperFile(file);
        if ("plan" in got) {
          // A plan from another AI starts a paper with that plan, not a paper made of it.
          const d = store.newDoc();
          await store.putDoc(d);
          setDocs((all) => upsertDoc(all, d));
          setHome(false);
          await openDoc(d);
          setOverlay({ kind: "plan-import", text: got.plan });
          return;
        }
        const { content } = got;
        const title = contentText(content).split("\n")[0].trim().slice(0, 80) || file.name.replace(/\.[^.]+$/, "");
        const d: Doc = { ...store.newDoc(), title, content };
        await store.putDoc(d);
        setDocs((all) => upsertDoc(all, d));
        setHome(false);
        await openDoc(d);
        toast(`Opened “${file.name}”. The file itself stays as it is.`, {
          kind: "success",
          ms: 9000,
          action: { label: "Add the assignment", run: () => setOverlay({ kind: "setup", isNew: false }) },
        });
      } catch (e) {
        toast(e instanceof OpenError ? e.message : `“${file.name}” couldn't be opened.`, { kind: "error" });
      }
    },
    [openDoc, readPaperFile],
  );

  // ---- the account: changes another device made ----
  useEffect(() => startAccount(), []);
  useEffect(() => {
    setPage({ unsaved: (id) => !!docRef.current && (!id || docRef.current.id === id) && !savedRef.current, save: () => saveNow() });
    return onArrived(({ docs: changed }) => {
      void (async () => {
        if (!changed.length) return;
        setDocs(await store.listDocs());
        const id = docRef.current?.id;
        if (!id || !changed.includes(id)) return;
        const d = await store.getDoc(id);
        const cur = docRef.current;
        if (!cur || cur.id !== id) return;
        if (!d) {
          clearTimeout(saveTimer.current);
          setSaved(true);
          docRef.current = null;
          setDocState(null);
          setOverlay(null);
          setHome(true);
          toast(`“${cur.title || "Untitled"}” was deleted on another device.`, { ms: 9000 });
          return;
        }
        const ed = editorRef.current;
        const typed = !savedRef.current && ed && !ed.isDestroyed ? ed.getJSON() : null;
        if (same("doc", { ...cur, ...(typed ? { content: typed } : {}) }, d)) return;
        // Typed in the moment it took to arrive: that goes into the earlier versions.
        if (typed) void store.addVersion({ docId: id, at: Date.now(), reason: "named", name: "Changed on two devices", words: wordCount(contentText(typed)), content: typed });
        clearTimeout(saveTimer.current);
        docRef.current = d;
        setDocState(d);
        if (ed && !ed.isDestroyed && JSON.stringify(ed.getJSON()) !== JSON.stringify(d.content)) {
          controller.reset();
          const { anchor, head } = ed.state.selection;
          ed.commands.setContent((d.content as object | null) ?? "", { emitUpdate: false });
          const max = ed.state.doc.content.size;
          ed.view.dispatch(ed.state.tr.setSelection(TextSelection.between(ed.state.doc.resolve(Math.min(anchor, max)), ed.state.doc.resolve(Math.min(head, max)))).setMeta("addToHistory", false));
          setWords(wordCount(ed.getText({ blockSeparator: "\n\n" })));
          savedState.current = { docId: id, node: ed.state.doc };
        }
        setSaved(true);
      })();
    });
  }, [controller, saveNow, setSaved]);

  // First load: reopen the last doc, or start a new one with setup.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const last = store.getLastDocId();
      const all = await store.listDocs();
      if (cancelled) return;
      setDocs(all);
      const found = (last && all.find((d) => d.id === last)) || all[0];
      const fresh = !found && !((IS_DESKTOP || IS_SITE) && all.length);
      if ((IS_DESKTOP || IS_SITE) && all.length) setHome(true);
      else if (found) await openDoc(found);
      else await createDoc();
      // The first time Inkling is opened, Inky shows what's here. On the website
      // that's a new account, not every browser you sign in on.
      if (!cancelled && !tourSeen() && (!IS_SITE || all.every(isBlankPaper))) setOverlay({ kind: "tour", first: true, setup: fresh });
    })();
    // Keep checking: the API server may start after the client, or restart.
    const check = () => void api.health().then((h) => !cancelled && setAiMode(h ? h.mode : "offline"));
    check();
    const healthTimer = setInterval(check, 10_000);
    return () => {
      cancelled = true;
      clearInterval(healthTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Flush on leave.
  useEffect(() => {
    const flush = () => void saveNow();
    const onVis = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [saveNow]);

  // ---- setup ----
  /** The requirements and word count in an assignment, worked out in the background. */
  const readAssignment = useCallback(
    (assignment: string) => {
      const docId = docRef.current?.id;
      setupCtrl.current?.abort();
      const ctrl = new AbortController();
      setupCtrl.current = ctrl;
      setReadingSetup(true);
      void api.setup({ assignment }, ctrl.signal).then((r) => {
        if (setupCtrl.current === ctrl) setReadingSetup(false);
        if (!r.ok || docRef.current?.id !== docId) return;
        patchDoc((d) => ({
          ...d,
          setup: {
            ...d.setup,
            requirements: r.data.requirements.slice(0, 8).map((text, i) => ({ id: `r${i + 1}`, text })),
            wordTarget: r.data.wordTarget ?? undefined,
          },
          coverage: { ...d.coverage, requirements: {} },
        }));
        void saveNow().then(() => {
          // If there's already a draft, check it against the new list.
          if (editorRef.current && wordCount(editorRef.current.getText()) > 0) void refreshCoverage();
        });
      });
    },
    [patchDoc, refreshCoverage, saveNow],
  );
  const submitSetup = useCallback(
    (s: SetupInput) => {
      const cur = docRef.current;
      if (!cur) return;
      // One Inky filled in hasn't been read yet, though it's what the paper already has.
      const unread = overlayRef.current?.kind === "setup" && overlayRef.current.isNew;
      const assignmentChanged = s.assignment !== cur.setup.assignment || (unread && !!s.assignment);
      const { sourceFolder, mode, features, page, ...fields } = s;
      if (page) editorRef.current?.commands.setContent(page.content);
      localStorage.setItem(MODE_KEY, mode);
      patchDoc((d) => ({
        ...d,
        mode: mode === "essay" ? undefined : mode,
        features,
        sourceFolder: sourceFolder || undefined,
        setup: {
          ...d.setup,
          ...fields,
          requirements: assignmentChanged ? [] : d.setup.requirements,
          wordTarget: assignmentChanged ? undefined : d.setup.wordTarget,
        },
        coverage: assignmentChanged ? { ...d.coverage, requirements: {} } : d.coverage,
      }));
      closeOverlay();
      void saveNow();

      if (assignmentChanged && s.assignment) readAssignment(s.assignment);
    },
    [closeOverlay, patchDoc, readAssignment, saveNow],
  );

  /** Fills in what the writer kept from a plan made elsewhere. */
  const applyPlan = useCallback(
    (p: PlanParts) => {
      const cur = docRef.current;
      if (!cur) return;
      const { setup, plan, coverage, mode } = cur;
      submitSetup({
        mode: p.mode ?? modeOf(mode).id,
        features: cur.features,
        assignment: p.assignment ?? setup.assignment,
        thesis: p.thesis ?? setup.thesis,
        points: p.points ?? setup.points,
        sourceFolder: cur.sourceFolder ?? "",
      });
      if (p.paragraphs) patchDoc((d) => ({ ...d, plan: normalizePlan(p.paragraphs) }));
      void saveNow();
      toast("Your plan is in. The side panel follows it as you write.", {
        kind: "success",
        ms: 9000,
        action: {
          label: "Undo",
          run: () => {
            if (docRef.current?.id !== cur.id) return;
            setupCtrl.current?.abort();
            setReadingSetup(false);
            patchDoc((d) => ({ ...d, setup, plan, coverage, mode }));
            void saveNow();
          },
        },
      });
    },
    [patchDoc, saveNow, submitSetup],
  );

  // ---- settings ----
  const setSettings = useCallback((s: Settings) => {
    settingsRef.current = s;
    setSettingsState(s);
    store.saveSettings(s);
  }, []);

  // ---- what the chat may change ----
  editEnv.current = {
    doc: () => docRef.current,
    editor: () => editorRef.current,
    patchDoc,
    saved: () => {
      void saveNow();
      void refreshCoverage();
    },
    readAssignment,
    sources: () => sourcesRef.current.getList(),
    editSource: sources.edit,
    view: () => viewRef.current,
    setView,
    kinds: () => kindsRef.current,
    setKinds,
    settings: () => settingsRef.current,
    setSettings,
    format: () => docRef.current?.format ?? blankFront(citeCtx.current.style),
    setFormat: (f) => {
      localStorage.setItem(STYLE_KEY, f.style);
      patchDoc((d) => ({ ...d, format: f }));
      scheduleSave();
    },
    keepVersion: async () => {
      const d = docRef.current;
      const ed = editorRef.current;
      if (!d || !ed || ed.isDestroyed || ed.isEmpty) return;
      const content = ed.getJSON();
      // It's kept already, so the save after the change needn't.
      skipCut.current = true;
      await store.addVersion({ docId: d.id, at: Date.now(), reason: "before", words: wordCount(contentText(content)), content }).catch(() => {});
    },
    run: (id) => runAction(id),
    onUndo: (id, undo) => void undos.current.set(id, undo),
    askInky: (request) => {
      const slot = inkyRef.current.slots[0];
      if (!slot || !inkyRef.current.send(slot.thread, request, "chat")) return `${getMe().name} is busy with something else. Tell the student to ask again in a moment.`;
      setInkyOpen(true);
      return null;
    },
  };
  const undoChange = (id: string, of = chats) => {
    const why = undos.current.get(id)?.();
    if (why) return void toast(why, why.includes("Earlier versions") ? { action: { label: "See versions", run: () => setOverlay({ kind: "versions" }) } } : { kind: "error" });
    undos.current.delete(id);
    of.patchChange(id, { undone: true });
  };
  /** From a box on the setup, plan or sources screen: the chat takes it from there. */
  const askChat = (text: string, via?: "inky") => {
    closeOverlay();
    setFocusMode(false);
    flushSync(() => setChatOpen(true));
    const { slots, busy } = chatsRef.current;
    const free = slots.find((s) => s.key === chatAt.current && !(s.thread in busy)) ?? slots.find((s) => !(s.thread in busy)) ?? chatsRef.current.beside();
    if (!free) {
      if (!via) toast("Every chat is busy. Ask again when one has finished.");
      return false;
    }
    chatsRef.current.send(free.thread, text, via);
    requestAnimationFrame(() => focusChat(free.key));
    return true;
  };
  const openById = async (id: string): Promise<boolean> => {
    if (id !== docRef.current?.id) {
      const d = await store.getDoc(id);
      if (!d) return false;
      setHome(false);
      await openDoc(d);
    } else {
      setOverlay(null);
      setHome(false);
    }
    return true;
  };
  inkyEnv.current = {
    ...editEnv.current,
    openDoc: () => docRef.current,
    papers: () => inkyPapers.current,
    openPaper: openById,
    newPaper: async (p) => {
      setHome(false);
      await createDoc(p);
    },
    askPaper: async (id, request) => {
      if (!(await openById(id))) return "That paper isn't there any more.";
      // Its page and its chats take a moment to load.
      const loaded = () => docRef.current?.id === id && chatsRef.current.ready === id && !!editorRef.current && !editorRef.current.isDestroyed;
      for (let i = 0; i < 100 && !loaded(); i++) await new Promise((r) => setTimeout(r, 50));
      if (!loaded()) return "The paper took too long to open. Ask them to try again.";
      return askChat(request, "inky") ? null : "Every chat in that paper is busy. Ask them to try again in a moment.";
    },
  };
  const openInky = () => {
    flushSync(() => setInkyOpen(true));
    inkyInput.current?.focus();
  };
  const closeInky = () => {
    flushSync(() => setInkyOpen(false));
    closeOverlay(); // gives the page, or Home, the cursor back
  };

  // ---- utility commands ----
  const utilityRef = useRef<(cmd: CommandId) => void>(() => {});
  // Overlays open synchronously (flushSync, and the focus trap moves focus in a
  // layout effect), so a key pressed right after the command lands in the
  // overlay and never in the document.
  utilityRef.current = (cmd: CommandId) => {
    switch (cmd) {
      case "panel":
        setSettings({ ...settingsRef.current, panelOpen: !settingsRef.current.panelOpen });
        break;
      case "documents":
        flushSync(() => {
          void saveNow(); // updates the in-memory list before its first await
          setOverlay({ kind: "documents" });
        });
        break;
      case "sources":
        flushSync(() => setOverlay({ kind: "sources" }));
        break;
      case "cite":
        flushSync(() => setOverlay({ kind: "cite" }));
        break;
      case "plan":
        flushSync(() => setOverlay({ kind: "plan" }));
        break;
      case "chat":
        // Opens the chat (if hidden) and moves the cursor into it.
        flushSync(() => setChatOpen(true));
        focusChat();
        break;
      case "setup":
        flushSync(() => setOverlay({ kind: "setup", isNew: false }));
        break;
      case "settings":
        flushSync(() => setOverlay({ kind: "settings" }));
        break;
      case "inky":
        openInky();
        break;
    }
  };

  // ---- output ----
  const copyRich = useCallback(async () => {
    const ed = editorRef.current;
    if (!ed) return false;
    return copyRichText(citationsForPaste(formattingForPaste(indentsForPaste(ed.getHTML(), viewRef.current.indentAll))), ed.getText({ blockSeparator: "\n\n" }));
  }, []);
  const downloadMarkdown = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    downloadFile(`${fileSafe(titleOf(ed))}.md`, toMarkdown(ed.getJSON()), "text/markdown");
  }, []);
  const plainText = useCallback(() => {
    const ed = editorRef.current;
    return ed ? toPlainText(ed.getJSON(), docRef.current?.format) : "";
  }, []);
  const fileName = () => fileSafe(editorRef.current ? titleOf(editorRef.current) : "paper");
  const exportDocx = useCallback(async () => {
    const ed = editorRef.current;
    if (!ed) return;
    try {
      downloadBlob(`${fileName()}.docx`, await toDocx(ed.getJSON(), viewRef.current, docRef.current?.format));
      toast("Downloaded as a Word document.", { kind: "success" });
    } catch {
      toast("The Word file couldn't be made.", { kind: "error" });
    }
  }, []);
  const exportPdf = useCallback(async () => {
    if (desktop) {
      const file = await desktop.savePdf(fileName());
      if (file) toast("Saved as a PDF.", { kind: "success", action: { label: "Show", run: () => void desktop!.showFile(file) } });
      return;
    }
    toast('In the print window, choose "Save as PDF" as the printer.', { ms: 6000 });
    setTimeout(() => window.print(), 400);
  }, []);
  const backupAll = useCallback(async () => {
    await saveNow();
    const backup = await store.exportAll();
    downloadFile(`inkling-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup), "application/json");
    return backup.docs.length;
  }, [saveNow]);
  const exportLog = useCallback(async () => {
    const events = await store.readLog();
    downloadFile(`usage-log-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(events, null, 2), "application/json");
    return events.length;
  }, []);

  // ---- papers: delete (with undo) and duplicate, from Home ----
  const deletePaper = useCallback(async (id: string) => {
    const wasOpen = docRef.current?.id === id;
    if (wasOpen) clearTimeout(saveTimer.current);
    const gone = await store.deleteDoc(id);
    if (wasOpen) {
      docRef.current = null;
      setDocState(null);
    }
    setDocs(await store.listDocs());
    if (!gone) return;
    toast(`Deleted “${gone.doc.title || "Untitled"}”.`, {
      action: {
        label: "Undo",
        run: async () => {
          await store.restoreDeleted(gone);
          setDocs(await store.listDocs());
        },
      },
    });
  }, []);
  const duplicatePaper = useCallback(async (id: string) => {
    await saveNow();
    const copy = await store.duplicateDoc(id);
    setDocs(await store.listDocs());
    if (copy) toast("Made a copy. It's at the top of the list.", { kind: "success" });
  }, [saveNow]);

  // ---- citing, versions, reading aloud ----
  const cite = useCallback(
    (p: CitePick, addTo?: number) => {
      const ed = editorRef.current;
      if (!ed || ed.isDestroyed) return;
      const item = { id: p.id, page: p.page };
      if (addTo !== undefined) {
        const node = ed.state.doc.nodeAt(addTo);
        if (node?.type.name === "citation") updateCitation(ed.view, addTo, { items: [...(node.attrs as CitationAttrs).items, item], authorNamed: false });
        return;
      }
      if (insertCitation(ed.view, [item], { authorNamed: p.authorNamed, quote: p.quote }))
        toast(`Your ${styleOf(citeCtx.current.style).list} list is at the end, and keeps itself up to date.`, {
          kind: "success",
          ms: 7000,
          action: { label: "Show", run: () => void goToWorksCited(ed.view) },
        });
    },
    [],
  );
  const saveVersion = useCallback(async (name: string) => {
    const d = docRef.current;
    const ed = editorRef.current;
    if (!d || !ed || ed.isDestroyed) return;
    const content = ed.getJSON();
    await store.addVersion({ docId: d.id, at: Date.now(), reason: "named", name: name || "Saved version", words: wordCount(contentText(content)), content });
  }, []);
  const restoreVersion = useCallback(
    async (v: Version) => {
      const d = docRef.current;
      const ed = editorRef.current;
      if (!d || !ed || ed.isDestroyed) return;
      const now = ed.getJSON();
      await store.addVersion({ docId: d.id, at: Date.now(), reason: "before", words: wordCount(contentText(now)), content: now });
      skipCut.current = true;
      closeOverlay();
      ed.commands.setContent((v.content as object | null) ?? "", { emitUpdate: true });
      toast("Went back to that version. The draft you had is in the list too.", {
        kind: "success",
        ms: 9000,
        action: { label: "Undo", run: () => void ed.commands.undo() },
      });
    },
    [closeOverlay],
  );
  const startReading = useCallback(() => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    void readAloud(ed, SPEECH_LANG[viewRef.current.dialect]).then((why) => why && toast(why, { kind: "error" }));
  }, []);

  // ---- updates (desktop app) ----
  const updateRef = useRef(update);
  updateRef.current = update;
  const doUpdate = useCallback(() => updateNow(updateRef.current, async () => void (await saveNow())), [saveNow]);
  useEffect(() => {
    if (!update) return;
    if (update.justUpdatedFrom) {
      const v = update.current;
      toast(`Inkling is up to date: version ${v}.`, {
        kind: "success",
        ms: 10_000,
        action: { label: "What's new", run: () => window.open(`https://github.com/ashpfife/paper-editor/releases/tag/v${v}`, "_blank") },
      });
      void desktop?.dismissUpdated();
    }
  }, [update]);

  // ---- every action (toolbar, palette, menu, shortcuts) ----
  const homeRef = useRef(home);
  homeRef.current = home;
  const runAction = (id: ActionId) => {
    const ed = editorRef.current && !editorRef.current.isDestroyed ? editorRef.current : null;
    if (homeRef.current && !NEEDS_NO_PAPER.has(id)) {
      if (!docRef.current) return;
      setHome(false);
    }
    const format = () => (ed ? chainNow(ed) : undefined);
    switch (id) {
      case "synonym":
      case "antonym":
      case "next":
      case "opener":
        setFocusMode(false);
        controller.runCommand(id);
        break;
      case "synonym-stronger":
      case "synonym-weaker":
        controller.runCommand("synonym", id === "synonym-stronger" ? ">" : "<");
        break;
      case "chat":
      case "panel":
        setFocusMode(false);
        utilityRef.current(id);
        break;
      case "setup":
      case "plan":
      case "sources":
      case "documents":
      case "cite":
        utilityRef.current(id);
        break;
      case "panel-arrange":
      case "kinds":
        setOverlay({ kind: "settings", section: "kinds" });
        break;
      case "open-file":
        paperInput.current?.click();
        break;
      case "plan-import":
        setOverlay({ kind: "plan-import" });
        break;
      case "mode":
        setOverlay({ kind: "setup", isNew: false, parts: true });
        break;
      case "plan-titles": {
        const n = ed ? insertTitles(ed.view, docRef.current?.plan ?? []) : 0;
        toast(n ? `Added ${n} title${n === 1 ? "" : "s"} from your plan.` : "There are no planned titles left to add.", { kind: n ? "success" : undefined });
        focusEditor();
        break;
      }
      case "paper-format":
        setOverlay({ kind: "format" });
        break;
      case "versions":
        setOverlay({ kind: "versions" });
        break;
      case "save-version":
        void saveVersion("").then(() =>
          toast("Saved this version.", { kind: "success", action: { label: "See versions", run: () => setOverlay({ kind: "versions" }) } }),
        );
        break;
      case "works-cited":
        if (ed && goToWorksCited(ed.view) === "added") toast("Added. The works you cite are listed here as you go.", { kind: "success" });
        break;
      case "outline":
      case "revise":
        setFocusMode(false);
        setPanelTab(id);
        if (!settingsRef.current.panelOpen) setSettings({ ...settingsRef.current, panelOpen: true });
        break;
      case "read-aloud":
        startReading();
        break;
      case "settings":
        setOverlay({ kind: "settings", section: "appearance" });
        break;
      case "inky":
        setFocusMode(false);
        openInky();
        break;
      case "inky-look":
        setOverlay({ kind: "settings", section: "inky" });
        break;
      case "requests":
        setOverlay({ kind: "requests" });
        break;
      case "ai-key":
        setOverlay({ kind: "settings", focusAi: true });
        break;
      case "account":
      case "online":
        setOverlay({ kind: "settings", section: "account" });
        return;
      case "usage":
        setOverlay({ kind: "settings", section: "usage" });
        break;
      case "updates":
        setOverlay({ kind: "settings", section: "updates" });
        break;
      case "update-now":
        void doUpdate();
        break;
      case "home":
        void goHome();
        break;
      case "new":
        setHome(false);
        void createDoc();
        break;
      case "find":
      case "replace":
        setFocusMode(false);
        setFind((f) => ({ replace: id === "replace" || !!f?.replace, token: (f?.token ?? 0) + 1 }));
        break;
      case "palette":
        setOverlay({ kind: "palette" });
        break;
      case "shortcuts":
        setOverlay({ kind: "help" });
        break;
      case "tour":
        setOverlay({ kind: "tour" });
        break;
      case "focus":
        if (!focusModeRef.current)
          toast(`Focus mode. ${IS_MAC ? "⌘" : "Ctrl"}+Shift+F or the button at the top right brings everything back.`);
        setFocusMode(!focusModeRef.current);
        focusEditor();
        break;
      case "toolbar":
        setView((v) => ({ ...v, toolbar: !v.toolbar }));
        break;
      case "export-docx":
        void exportDocx();
        break;
      case "export-pdf":
        void exportPdf();
        break;
      case "print":
        window.print();
        break;
      case "export-md":
        downloadMarkdown();
        toast("Downloaded as Markdown.", { kind: "success" });
        break;
      case "export-txt":
        downloadFile(`${fileName()}.txt`, plainText(), "text/plain");
        toast("Downloaded as plain text.", { kind: "success" });
        break;
      case "copy-rich":
        void copyRich().then((ok) =>
          toast(ok ? "Copied. Paste it into Word or Google Docs." : "Couldn't copy.", { kind: ok ? "success" : "error" }),
        );
        break;
      case "backup":
        void backupAll().then((n) => toast(`Saved a backup of ${n} paper${n === 1 ? "" : "s"}.`, { kind: "success" }));
        break;
      case "bold":
        format()?.toggleBold().run();
        break;
      case "italic":
        format()?.toggleItalic().run();
        break;
      case "h1":
      case "h2":
      case "h3":
        format()?.toggleHeading({ level: Number(id[1]) as 1 | 2 | 3 }).run();
        break;
      case "paragraph":
        format()?.setParagraph().run();
        break;
      case "undo":
        format()?.undo().run();
        break;
      case "redo":
        format()?.redo().run();
        break;
      case "theme-light":
      case "theme-dark":
      case "theme-system":
        setView((v) => ({ ...v, theme: id.slice(6) as View["theme"] }));
        break;
      case "zoom-in":
      case "zoom-out":
        setView((v) => ({ ...v, zoom: stepZoom(v.zoom, id === "zoom-in" ? 1 : -1) }));
        break;
      case "zoom-reset":
        setView((v) => ({ ...v, zoom: 1 }));
        break;
      case "link":
        if (ed) {
          setCheckCard(null);
          setLinkEdit(linkEditFor(ed));
        }
        break;
      case "image":
        imageInput.current?.click();
        break;
      case "check-next":
        goToNextIssue();
        break;
      case "check-toggle":
        setView((v) => ({ ...v, check: !v.check }));
        break;
      case "proof-off":
      case "proof-suggest":
      case "proof-fix": {
        const aiCheck = id === "proof-off" ? "off" : id === "proof-fix" ? "fix" : "suggest";
        const was = viewRef.current.aiCheck;
        setView((v) => ({ ...v, aiCheck }));
        if (was === "off" && aiCheck !== "off")
          toast("AI proofreading is on. Each paragraph goes to your AI provider once you finish it.", { kind: "success", ms: 7000 });
        break;
      }
      case "proof-fix-all": {
        const n = ed ? fixClear(ed.view) : 0;
        toast(n ? `Fixed ${n} mistake${n === 1 ? "" : "s"}. Click a marked word to see what it was.` : "There's nothing clear-cut to fix.", { kind: n ? "success" : undefined });
        break;
      }
      case "check-settings":
        setOverlay({ kind: "settings", section: "writing" });
        break;
      default:
        // Formatting: underline, lists, alignment, tables…
        if (ed) runFormat(ed, id as FormatCommand, { indentAll: viewRef.current.indentAll });
    }
  };
  const runRef = useRef(runAction);
  runRef.current = runAction;

  // App-wide keys. Each also works from the toolbar, the palette and the menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F1") {
        e.preventDefault();
        if (!overlayRef.current) runRef.current("shortcuts");
        return;
      }
      if (e.key === "F7" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (!overlayRef.current && !homeRef.current) runRef.current("check-next");
        return;
      }
      const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      let id: ActionId | null = null;
      if ((k === "/" || e.code === "Slash") && !e.shiftKey && !e.altKey) id = "palette";
      else if (k === "k" && !e.shiftKey && !e.altKey) id = "link";
      else if (e.shiftKey && !e.altKey && e.code === "KeyH") id = "home";
      else if (e.shiftKey && !e.altKey && e.code === "KeyF") id = "focus";
      else if (IS_MAC && e.altKey && !e.shiftKey && e.code === "KeyF") id = "replace";
      else if (!IS_MAC && !e.shiftKey && !e.altKey && k === "h") id = "replace";
      else if (!e.shiftKey && !e.altKey && k === "f") id = "find";
      else if (!e.shiftKey && !e.altKey && k === "o") id = "open-file";
      else if (!e.shiftKey && e.altKey && !e.getModifierState("AltGraph") && k === "c") id = "cite";
      else if (!e.shiftKey && !e.altKey && k === ",") id = "settings";
      else if (!e.shiftKey && !e.altKey && k === "j") id = "inky";
      if (!id) return;
      // Ctrl+K is a link only in the draft (the chat and other boxes keep it).
      if (id === "link" && !editorRef.current?.view.hasFocus()) return;
      if (id === "palette" && overlayRef.current?.kind === "palette") {
        e.preventDefault();
        closeOverlay();
        return;
      }
      // Other screens keep their own keys; Home only answers Home.
      if (overlayRef.current || (homeRef.current && !(["home", "open-file", "settings", "inky"] as ActionId[]).includes(id))) return;
      e.preventDefault();
      e.stopPropagation();
      runRef.current(id);
    };
    window.addEventListener("keydown", onKey, true);
    // The desktop app's menu.
    const off = desktop?.onMenu((a: MenuAction) => {
      if (overlayRef.current && a !== "home" && a !== "new") setOverlay(null);
      runRef.current(a);
    });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      off?.();
    };
  }, [closeOverlay]);

  // ---- what Inky looks like now ----
  const greeted = useRef(false);
  useEffect(() => {
    if (!home || greeted.current) return;
    greeted.current = true;
    showMoment("wave", 3600);
  }, [home, showMoment]);
  const target = doc?.setup.wordTarget;
  const lastWords = useRef({ id: "", words: 0 });
  useEffect(() => {
    const { id, words: before } = lastWords.current;
    lastWords.current = { id: doc?.id ?? "", words };
    // Reached by writing, not by opening the paper.
    if (target && id === doc?.id && before < target && words >= target && words - before <= 50) showMoment("done", 3200);
  }, [words, doc?.id, target, showMoment]);
  const at = (c: typeof chats): Mood | null => {
    const now = Object.entries(c.busy);
    if (!now.length) return null;
    const writing = now.some(([thread, doing]) => doing || c.threads.find((t) => t.id === thread)?.messages.at(-1)?.content);
    return writing ? "write" : "think";
  };
  const reading = readingSetup || sources.list.some((x) => x.status === "reading");
  const inkyMood: Mood = at(inky) ?? moment ?? (aiMode === "offline" ? "sleep" : home && !docs.length ? "wave" : "calm");
  const paperMood: Mood = at(chats) ?? at(inky) ?? (reading ? "read" : (moment ?? (aiMode === "offline" ? "sleep" : "calm")));
  /** Over Home or the page, never over a dialog; what's typed in it stays while one is open. */
  const inkyDock = (
    <div className={`inky-dock${home ? " at-home" : ""}`} hidden={!!overlay || (!home && focusMode)}>
      {inkyOpen && (
        <InkyPanel
          chats={inky}
          inputRef={inkyInput}
          mood={inkyMood}
          demo={aiMode === "mock"}
          offline={aiMode === "offline"}
          onAddKey={() => runAction("ai-key")}
          onClose={closeInky}
          onUndo={(id) => undoChange(id, inky)}
          canUndo={(id) => undos.current.has(id)}
          onSee={(id) => runAction(id)}
        />
      )}
      {home && !inkyOpen && <InkyButton mood={inkyMood} size={76} open={false} onClick={openInky} label={docs.length ? undefined : `Ask ${me.name}`} />}
    </div>
  );

  /** Only when the account doesn't have everything and won't soon. */
  const syncTrouble = !sync.on ? null : sync.state === "signedOut" ? "signed out · sign in" : sync.state === "full" ? "account full" : sync.state === "offline" && sync.waiting ? "not synced yet" : null;

  const updateNotice = (
    <UpdateNotice
      update={update}
      hidden={!!overlay || (!home && focusMode)}
      place={home ? "home" : view.toolbar ? "bars" : "top"}
      onUpdate={doUpdate}
      onNotes={() => runAction("updates")}
    />
  );

  const homeScreen = home ? (
      <HomeScreen
        docs={docs}
        currentId={doc?.id}
        trigger={settings.trigger}
        onOpenFile={(f) => void openPaperFile(f)}
        onSettings={() => runAction("settings")}
        onDelete={(id) => void deletePaper(id)}
        onDuplicate={(id) => void duplicatePaper(id)}
        onBackup={() => runAction("backup")}
        onHelp={() => runAction("shortcuts")}
        online={account && !IS_SITE ? sync.online : undefined}
        accountNote={
          account ? (
            <button type="button" className="link-btn" onClick={() => runAction("account")} title={syncWords(sync)} data-testid="home-account">
              {syncTrouble ?? account.email}
            </button>
          ) : null
        }
        updateNote={
          updateReady ? (
            <>
              {" · "}
              <button type="button" className="link-btn" onClick={() => void doUpdate()} data-testid="home-update">
                Update to {updateReady}
              </button>
            </>
          ) : null
        }
        onBack={
          doc
            ? () => {
                setHome(false);
                focusEditor();
              }
            : undefined
        }
        onNew={() => {
          setHome(false);
          void createDoc();
        }}
        onOpen={async (id) => {
          setHome(false);
          if (id === doc?.id) return focusEditor();
          const d = await store.getDoc(id);
          if (d) await openDoc(d);
        }}
        onRestore={async (file) => {
          try {
            const r = await store.importAll(JSON.parse(await file.text()));
            setDocs(await store.listDocs());
            return `Restored: ${r.added} added${r.updated ? `, ${r.updated} updated` : ""}${r.kept ? `, ${r.kept} already here (kept)` : ""}.`;
          } catch (err) {
            return err instanceof SyntaxError ? "That file isn't an Inkling backup." : String((err as Error).message ?? err);
          }
        }}
      />
  ) : null;
  const paperPicker = (
    <input
      ref={paperInput}
      type="file"
      accept={PAPER_ACCEPT}
      hidden
      data-testid="paper-input"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void openPaperFile(f);
      }}
    />
  );
  // These two also open over Home, with or without a paper behind it.
  const appOverlays = (
    <div className={home ? "over-home" : "contents"}>
      {overlay?.kind === "help" && <HelpOverlay settings={settings} onTour={() => setOverlay({ kind: "tour" })} onClose={closeOverlay} />}
      {overlay?.kind === "tour" && (
        <Tour
          settings={settings}
          onSettings={setSettings}
          view={view}
          onView={setView}
          mode={doc && overlay.setup ? modeOf(doc.mode).id : modeOf(isMode(localStorage.getItem(MODE_KEY)) ? (localStorage.getItem(MODE_KEY) as WritingMode) : undefined).id}
          onMode={(m) => {
            localStorage.setItem(MODE_KEY, m);
            // The paper that's waiting behind the walkthrough is the first of them.
            if (overlay.setup) patchDoc((d) => ({ ...d, mode: m === "essay" ? undefined : m }));
          }}
          style={lastStyle()}
          onStyle={(s) => localStorage.setItem(STYLE_KEY, s)}
          demo={aiMode === "mock"}
          last={overlay.setup ? "Start a paper" : "Done"}
          onAiChanged={() => void api.health().then((h) => setAiMode(h ? h.mode : "offline"))}
          onClose={() => (overlay.setup ? setOverlay({ kind: "setup", isNew: true }) : closeOverlay())}
        />
      )}
      {overlay?.kind === "requests" && <RequestsOverlay onClose={closeOverlay} />}
      {overlay?.kind === "settings" && (
        <SettingsOverlay
          section={overlay.section}
          update={update}
          saveFirst={async () => void (await saveNow())}
          onDocx={() => void exportDocx()}
          onPdf={() => void exportPdf()}
          onRequests={() => setOverlay({ kind: "requests" })}
          onTour={() => setOverlay({ kind: "tour" })}
          hasPaper={!!doc}
          kinds={kinds}
          onKinds={setKinds}
          mode={doc ? modeOf(doc.mode).id : undefined}
          settings={settings}
          onChange={setSettings}
          view={view}
          onView={setView}
          focusAi={overlay.focusAi}
          onAiChanged={() => void api.health().then((h) => setAiMode(h ? h.mode : "offline"))}
          onClose={closeOverlay}
          onCopy={copyRich}
          onMarkdown={downloadMarkdown}
          onExportLog={exportLog}
          onBackup={backupAll}
          onRestore={async (file) => {
            try {
              await saveNow();
              const r = await store.importAll(JSON.parse(await file.text()));
              setDocs(await store.listDocs());
              const parts = [`${r.added} added`, r.updated ? `${r.updated} updated` : "", r.kept ? `${r.kept} already here (kept)` : ""];
              return `Restored: ${parts.filter(Boolean).join(", ")}. Open them from Home (${IS_MAC ? "⌘" : "Ctrl"}+Shift+H).`;
            } catch (err) {
              return err instanceof SyntaxError ? "That file isn't an Inkling backup." : String((err as Error).message ?? err);
            }
          }}
        />
      )}
    </div>
  );
  if (!doc)
    return homeScreen ? (
      <>
        {homeScreen}
        {inkyDock}
        {updateNotice}
        {appOverlays}
        {paperPicker}
        <Toasts />
      </>
    ) : (
      <Loading />
    );

  /** A chat showing beside the page, not only in windows of their own. */
  const chatDocked = chatOpen && chats.slots.some((s) => !popped[popName(s)]);
  const nextUp = nextUpOf(doc);
  /** A draft with headings and no plan yet: the plan opens on them. */
  const draftPlan = overlay?.kind === "plan" && editor && !doc.plan?.length ? planFromDraft(editor.state.doc) : [];
  const title = titleIn(doc.content);
  const front = frontOf(doc.format, title);
  const features = featuresOf(doc, {
    assignment: !!doc.setup.assignment || doc.setup.requirements.length > 0,
    thesis: !!doc.setup.thesis || doc.setup.points.length > 0,
    plan: !!doc.plan?.length,
    sources: sources.list.length > 0,
  }, kinds[modeOf(doc.mode).id]?.features);

  return (
    <div
      className={`app ${settings.panelOpen ? "with-panel" : ""}${view.indentAll ? " indent-all" : ""}${view.sheet ? " sheet-on" : ""}${focusMode ? " focus-mode" : ""}`}
      data-ai={aiMode ?? ""}
      style={
        {
          "--zoom": view.zoom,
          "--text-size": `${view.textSize}px`,
          "--page-w": `${view.pageWidth}px`,
          "--chat-w": `${view.chatWidth}px`,
          "--panel-w": `${view.panelWidth}px`,
          "--doc-font": fontOf(view.font).css,
          "--doc-lh": spacingOf(view.spacing).css,
        } as CSSProperties
      }
    >
      <style>{pageCss(doc.format, title, fontOf(view.font).css)}</style>
      {chatOpen && !focusMode && (
        <div className={`chats${chatDocked ? "" : " none"}`}>
          <div className="chats-in">
            {chats.slots.map((slot) => {
              const name = popName(slot);
              const panel = (
                <ChatPanel
                  key={slot.key}
                  chats={chats}
                  slot={slot}
                  inputRef={(el) => {
                    if (el) chatInputs.current.set(slot.key, el);
                    else chatInputs.current.delete(slot.key);
                  }}
                  contextLine={chatContextLine(doc, sources.list.length, words)}
                  popped={popped[name]}
                  onPop={() => togglePop(name)}
                  onFocusChat={() => (chatAt.current = slot.key)}
                  onClose={() => {
                    if (chats.slots.length > 1) {
                      chats.close(slot.key);
                      setPopped((p) => ({ ...p, [name]: false }));
                    } else setChatOpen(false);
                    if (popped[name]) window.focus();
                    focusEditor();
                  }}
                  onBeside={() => {
                    let next: Slot | null = null;
                    flushSync(() => (next = chats.beside()));
                    if (next) focusChat((next as Slot).key);
                  }}
                  onUndo={undoChange}
                  canUndo={(id) => undos.current.has(id)}
                  onSee={(id) => {
                    if (popped[name]) window.focus();
                    runAction(id);
                  }}
                  onBack={() => {
                    if (Date.now() - chatEscAt.current < 700) {
                      chatEscAt.current = 0;
                      setChatOpen(false);
                    } else {
                      chatEscAt.current = Date.now();
                    }
                    if (popped[name]) window.focus();
                    focusEditor();
                  }}
                />
              );
              return popped[name] ? (
                <PopOut key={slot.key} name={name} title="Chat · Inkling" onClosed={() => setPopped((p) => ({ ...p, [name]: false }))} onWindow={(w) => (popWin.current[name] = w)}>
                  {panel}
                </PopOut>
              ) : (
                panel
              );
            })}
          </div>
        </div>
      )}
      {chatDocked && !focusMode && (
        <Resizer
          side="chat"
          label="Chat width"
          width={view.chatWidth}
          other={settings.panelOpen && !popped.panel ? view.panelWidth : 0}
          defaultWidth={DEFAULT_VIEW.chatWidth}
          onChange={(w) => setView((v) => ({ ...v, chatWidth: w }))}
        />
      )}
      <main className="main" aria-hidden={overlay ? true : undefined}>
        {view.toolbar && !focusMode && (
          <Toolbar
            editor={editor}
            title={doc.title}
            saved={saved}
            settings={settings}
            panelOpen={settings.panelOpen}
            chatOpen={chatOpen}
            features={features}
            updateReady={updateReady}
            desktop={IS_DESKTOP}
            onAction={(id) => runAction(id === "updates" && updateReady ? "update-now" : id)}
          />
        )}
        {view.toolbar && !focusMode && (
          <FormatBar
            editor={editor}
            view={view}
            settings={settings}
            issues={issues.length}
            checkStatus={checkStatus}
            clear={issues.filter((i) => i.type === "ai" && i.sure).length}
            proofStatus={proofStatus}
            onAction={runAction}
            onView={(patch) => setView((v) => ({ ...v, ...patch }))}
          />
        )}
        {tipShown && !focusMode && (
          <div className="tip" role="note" data-testid="tip">
            <Icon name="spark" size={16} className="tip-icon" />
            <span>
              <strong>Tip:</strong> press <kbd>{settings.trigger}</kbd> while you write for help with a word or what to say
              next, or use the buttons above. <kbd>{IS_MAC ? "⌘" : "Ctrl"}</kbd>+<kbd>/</kbd> finds anything.
            </span>
            <button type="button" className="link-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => setOverlay({ kind: "help" })}>
              How it works
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Dismiss tip"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                localStorage.setItem(TIP_KEY, "1");
                setTipShown(false);
              }}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        )}
        {focusMode && (
          <button
            type="button"
            className="focus-exit"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setFocusMode(false)}
            title={`Leave focus mode (${IS_MAC ? "⌘" : "Ctrl"}+Shift+F)`}
            data-testid="focus-exit"
          >
            <Icon name="focus" size={16} /> Leave focus mode
          </button>
        )}
        <div className="column">
          <div className="sheet">
            <div className={`page${doc.format?.front ? ` titled titled-${doc.format.style}` : ""}`}>
              {front && <PaperFront front={front} onEdit={() => setOverlay({ kind: "format" })} />}
              <EditorContent editor={editor} className="editor" />
              <PageEdge side="left" view={view} onChange={setView} />
              <PageEdge side="right" view={view} onChange={setView} />
            </div>
          </div>
        </div>
        {find && editor && (
          <FindBar editor={editor} replace={find.replace} focusToken={find.token} onClose={() => setFind(null)} />
        )}
        {editor && !overlay && !linkEdit && !checkCard && <LinkBubble editor={editor} onEdit={() => runAction("link")} />}
        {editor && !overlay && !linkEdit && !checkCard && (
          <CitationCard
            editor={editor}
            sources={sources.list}
            onDetails={(id) => setOverlay({ kind: "sources", start: { kind: "edit", id } })}
            onAdd={(pos) => setOverlay({ kind: "cite", addTo: pos })}
          />
        )}
        <ReadAloudBar />
        {editor && linkEdit && <LinkEditor editor={editor} edit={linkEdit} onClose={() => setLinkEdit(null)} />}
        {editor && checkCard && !overlay && (
          <CheckCard
            editor={editor}
            issue={checkCard.issue}
            focusFirst={checkCard.focusFirst}
            onFix={(fix) => {
              setCheckCard(null);
              if (checkCard.issue.type === "fixed") {
                putBack(editor.view, [checkCard.issue.key]);
                editor.view.focus();
              } else applyFix(editor.view, checkCard.issue, fix);
            }}
            onIgnore={() => {
              setCheckCard(null);
              (checkCard.issue.type === "fixed" ? keepFix : ignoreIssue)(editor.view, checkCard.issue);
              editor.view.focus();
            }}
            onAddWord={() => {
              addToDictionary(checkCard.issue.problem);
              editor.view.focus();
            }}
            onClose={() => setCheckCard(null)}
          />
        )}
        <input
          ref={imageInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="image-input"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            const ed = editorRef.current;
            if (ed && files.length) void insertImages(ed.view, files).then(() => ed.view.focus());
          }}
        />
        <footer className="status" data-testid="status">
          <span className="status-next" data-testid="status-next" title={nextUp}>
            {doc.activeDirection ? <span className="tag">direction</span> : null}
            {nextUp ? nextUp : <span className="muted">Press {settings.trigger} then {settings.keys.next} for what to write next</span>}
          </span>
          <span className="status-right">
            {updateReady && !view.toolbar && (
              <button type="button" className="tag tag-button spark" onClick={() => void doUpdate()} title="Download, save your paper and restart">
                update to {updateReady}
              </button>
            )}
            {!view.toolbar && (
              <button type="button" className="tag tag-button" title="All your papers (Ctrl+Shift+H)" onClick={() => void goHome()} data-testid="go-home">
                Home
              </button>
            )}
            {aiMode === "mock" && (
              <button
                type="button"
                className="tag warn tag-button"
                title="No API key yet, so the AI gives canned sample answers. Click to add your key."
                onClick={() => setOverlay({ kind: "settings", focusAi: true })}
                data-testid="demo-ai"
              >
                demo AI · add key
              </button>
            )}
            {aiMode === "offline" && !syncTrouble && <span className="tag warn">{IS_SITE ? "offline" : "server offline"}</span>}
            {syncTrouble && (
              <button type="button" className="tag demo-tag warn" tabIndex={-1} title={syncWords(sync)} onMouseDown={(e) => e.preventDefault()} onClick={() => runAction("account")} data-testid="sync-trouble">
                {syncTrouble}
              </button>
            )}
            <ViewControls view={view} onChange={setView} />
            <span className={`save ${saved ? "" : "dirty"}`} aria-label={saved ? "Saved" : "Saving"} />
            <span className="words-wrap">
              <button
                type="button"
                className="words-btn"
                tabIndex={-1}
                title="Word count and reading time"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setStatsOpen((o) => !o)}
                data-testid="status-words"
              >
                {selWords ? `${selWords.toLocaleString()} of ` : ""}
                {words.toLocaleString()}
                {target ? ` / ${target.toLocaleString()}` : ""} words
              </button>
              {statsOpen && <StatsPopover text={plainText()} words={words} target={target} onClose={() => setStatsOpen(false)} />}
            </span>
            {!home && <InkyButton mood={paperMood} size={26} open={inkyOpen} onClick={() => (inkyOpen ? closeInky() : openInky())} />}
          </span>
        </footer>
      </main>

      {settings.panelOpen && !popped.panel && !focusMode && (
        <Resizer
          side="panel"
          label="Side panel width"
          width={view.panelWidth}
          other={chatDocked ? view.chatWidth : 0}
          defaultWidth={DEFAULT_VIEW.panelWidth}
          onChange={(w) => setView((v) => ({ ...v, panelWidth: w }))}
        />
      )}
      {settings.panelOpen &&
        !focusMode &&
        (() => {
          const panel = (
        <SidePanel
          popped={popped.panel}
          onPop={() => togglePop("panel")}
          editor={editor}
          tab={panelTab}
          onTab={setPanelTab}
          onReadAloud={startReading}
          onCite={(id, page) => cite({ id, page, authorNamed: false })}
          doc={doc}
          nextUp={nextUp}
          words={words}
          reading={readingSetup}
          sources={sources.list}
          features={features}
          onAction={(id) => {
            window.focus();
            runAction(id);
          }}
          paragraph={place.paragraph}
          planNow={planFor(doc.plan, place.planned)}
          onRelease={focusEditor}
          order={panelOrder(kinds, doc.mode)}
          hidden={kinds[modeOf(doc.mode).id]?.hidden ?? []}
          onArrange={(patch) => setKinds(withKind(kindsRef.current, modeOf(doc.mode).id, patch))}
        />
          );
          return popped.panel ? (
            <PopOut
              name="panel"
              title="Side panel · Inkling"
              onClosed={() => setPopped((p) => ({ ...p, panel: false }))}
              onWindow={(w) => (popWin.current.panel = w)}
            >
              {panel}
            </PopOut>
          ) : (
            panel
          );
        })()}

      <CommandOverlay controller={controller} settings={settings} />

      {overlay?.kind === "setup" && (
        <SetupScreen
          key={doc.id}
          doc={doc}
          isNew={overlay.isNew}
          parts={overlay.parts}
          sourceNames={sources.list.map((s) => s.name)}
          opening={sources.opening}
          suggestedFolder={suggestFolder(doc)}
          own={kinds}
          onAddFiles={sources.addFiles}
          onSubmit={submitSetup}
          onImport={(text) => setOverlay({ kind: "plan-import", text })}
          onReadPage={readPaperFile}
          onAsk={(text) => askChat(`About my paper's setup: ${text}`)}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === "plan" && (
        <PlanScreen
          plan={doc.plan?.length ? doc.plan : draftPlan}
          mode={doc.mode}
          points={doc.setup.points}
          startAt={place.planned ?? place.paragraph}
          missingTitles={(plan) => (editor ? missingTitles(editor.state.doc, plan) : [])}
          onSave={(plan, titles) => {
            // Opened on a draft's own headings and left as it was: nothing was planned.
            const untouched = !doc.plan?.length && plan.every(isBlank) && titlesOf(plan) === titlesOf(fromGroups(toGroups(draftPlan)));
            patchDoc((d) => ({ ...d, plan: untouched ? [] : plan }));
            if (titles && editor) insertTitles(editor.view, plan);
            void saveNow();
            closeOverlay();
          }}
          onImport={() => setOverlay({ kind: "plan-import" })}
          onAsk={(text) => askChat(`About my plan: ${text}`)}
        />
      )}
      {overlay?.kind === "plan-import" && <PlanImport key={doc.id} doc={doc} text={overlay.text} onApply={applyPlan} onClose={closeOverlay} />}
      {overlay?.kind === "sources" && (
        <SourcesOverlay
          sources={sources.list}
          points={doc.setup.points}
          opening={sources.opening}
          folder={doc.sourceFolder}
          folderError={sources.folderError}
          onFolder={async () => {
            let dir = docRef.current?.sourceFolder;
            if (!dir) {
              dir = suggestFolder(doc);
              if (!dir) return;
              const chosen = dir;
              patchDoc((d) => ({ ...d, sourceFolder: chosen }));
              await saveNow();
            }
            await api.openFolder(dir);
          }}
          onAddFiles={sources.addFiles}
          onAddText={sources.addText}
          onRemove={(id) => void sources.remove(id)}
          onRetry={sources.retry}
          onClose={closeOverlay}
          style={citeStyle}
          start={overlay.start}
          onStartDone={() => (overlay.cite ? setOverlay({ kind: "cite" }) : closeOverlay())}
          onDetails={sources.setDetails}
          onAddManual={sources.addManual}
          onAsk={(text) => askChat(`About my sources: ${text}`)}
        />
      )}
      {overlay?.kind === "cite" && editor && (
        <CitePicker
          sources={sources.list}
          style={citeStyle}
          citedIds={citedIds(editor.state.doc)}
          adding={overlay.addTo !== undefined}
          onStyle={setCiteStyle}
          onPick={(p) => {
            closeOverlay();
            cite(p, overlay.addTo);
          }}
          onSources={() => setOverlay({ kind: "sources" })}
          onManual={() => setOverlay({ kind: "sources", start: { kind: "manual" }, cite: true })}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === "format" && (
        <FormatOverlay
          format={doc.format ?? blankFront(citeStyle)}
          title={title}
          sample={contentText(doc.content).slice(title.length).trim().slice(0, 700)}
          classLook={view.font === "times" && view.spacing === "double" && view.indentAll}
          onSave={(format: PaperFormat, look) => {
            localStorage.setItem(STYLE_KEY, format.style);
            patchDoc((d) => ({ ...d, format }));
            if (look) setView((v) => ({ ...v, font: "times", spacing: "double", indentAll: true, textSize: 17 }));
            void saveNow();
            closeOverlay();
          }}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === "versions" && editor && (
        <VersionsOverlay
          docId={doc.id}
          current={editor.getJSON()}
          onSaveNow={saveVersion}
          onRestore={(v) => void restoreVersion(v)}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === "documents" && (
        <DocList
          docs={docs}
          currentId={doc.id}
          onClose={closeOverlay}
          onNew={() => void createDoc()}
          onOpen={async (id) => {
            if (id === doc.id) return closeOverlay();
            const d = await store.getDoc(id);
            if (d) await openDoc(d);
          }}
        />
      )}
      {overlay?.kind === "palette" && (
        <CommandPalette settings={settings} desktop={IS_DESKTOP} onRun={runAction} onClose={closeOverlay} />
      )}
      {homeScreen}
      {inkyDock}
      {updateNotice}
      {appOverlays}
      {paperPicker}
      <Toasts />
    </div>
  );
}

function joinPath(root: string, name: string): string {
  const sep = root.includes("\\") ? "\\" : "/";
  return root.replace(/[\\/]+$/, "") + sep + name;
}

/** e.g. 2026-12-07 1430 */
function stamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
}

/** What the chat can see, in one line. */
function chatContextLine(d: Doc, sourceCount: number, words: number): string {
  const parts = [
    d.setup.thesis.trim() ? `your ${modeOf(d.mode).thesis.short}` : `no ${modeOf(d.mode).thesis.short} yet`,
    ...(sourceCount || featuresOf(d).sources ? [`${sourceCount} source${sourceCount === 1 ? "" : "s"}`] : []),
    `${words.toLocaleString()}-word draft`,
  ];
  return "Sees " + parts.join(", ");
}

/** Blank while the papers load; explains itself if another tab is in the way. */
function Loading() {
  const [blocked, setBlocked] = useState(store.dbBlocked.value);
  useEffect(() => {
    const on = () => setBlocked(true);
    store.dbBlocked.listeners.add(on);
    // A sleeping background tab never even gets the "please close" request,
    // so no blocked event comes: if loading takes this long, say why it might.
    const slow = setTimeout(on, 4000);
    return () => {
      clearTimeout(slow);
      store.dbBlocked.listeners.delete(on);
    };
  }, []);
  return (
    <div className="loading">
      {blocked && (
        <p className="loading-blocked" role="alert" data-testid="db-blocked">
          Inkling is open in another tab that's holding your papers. Close that tab (or reload it), and this one
          will open.
        </p>
      )}
    </div>
  );
}

/** Click the word count: words, characters, paragraphs, reading time. */
function StatsPopover({ text, words, target, onClose }: { text: string; words: number; target?: number; onClose: () => void }) {
  const st = textStats(text);
  useEffect(() => {
    const off = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".words-wrap")) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", off);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", off);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  const rows: [string, string][] = [
    ["Words", words.toLocaleString()],
    ["Characters", st.characters.toLocaleString()],
    ["Characters without spaces", st.charactersNoSpaces.toLocaleString()],
    ["Paragraphs", st.paragraphs.toLocaleString()],
    ["Sentences", st.sentences.toLocaleString()],
    ["Average sentence", st.sentences ? `${Math.round(words / st.sentences)} words` : "–"],
    ["Reading time", minutesLabel(st.readMinutes)],
    ["Speaking time", minutesLabel(st.speakMinutes)],
  ];
  return (
    <div className="stats-pop" role="dialog" aria-label="Word count" data-testid="stats">
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {target ? (
        <div className="stats-target">
          <div className="bar">
            <div style={{ width: `${Math.min(100, (words / target) * 100)}%` }} />
          </div>
          <span className="muted">
            {words >= target ? "Target reached" : `${(target - words).toLocaleString()} words to go`} (target {target.toLocaleString()})
          </span>
        </div>
      ) : null}
    </div>
  );
}
