import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { TextSelection } from "@tiptap/pm/state";
import type { CommandId, Doc, LogEvent, Settings } from "./types";
import { CommandController } from "./editor/controller";
import { commandExtension } from "./editor/commandExtension";
import { indentExtension, indentsForPaste } from "./editor/indent";
import { loadView, saveView, stepText, stepZoom, DEFAULT_VIEW, fontOf, spacingOf, type View } from "./lib/view";
import { PageEdge, Resizer, ViewControls } from "./components/ViewControls";
import { PopOut, type PopName } from "./components/PopOut";
import { copyRichText, downloadFile, fileSafe, toMarkdown } from "./editor/markdown";
import * as store from "./lib/storage";
import * as api from "./lib/api";
import { trimDraft, wordCount } from "../shared/rules";
import { citeOf } from "../shared/sources";
import { useSources } from "./lib/useSources";
import { SourcesOverlay } from "./components/SourcesOverlay";
import { CommandOverlay } from "./components/CommandOverlay";
import { SidePanel } from "./components/SidePanel";
import { SetupScreen, type SetupInput } from "./components/SetupScreen";
import { DocList } from "./components/DocList";
import { HomeScreen } from "./components/HomeScreen";
import { SettingsOverlay } from "./components/SettingsOverlay";
import { ChatPanel } from "./components/ChatPanel";
import { PlanScreen } from "./components/PlanScreen";
import { paragraphNumberAt, planFor, toParagraphPlan } from "./editor/paragraphs";
import { useChat } from "./lib/useChat";
import type { ChatRequest } from "../shared/api";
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
import { applyFix, checkExtension, ignoreIssue, nextIssue, recheck, setCheckEnabled, type Issue } from "./editor/check";
import { checker, type CheckStatus } from "./lib/checker";
import { updateNow } from "./components/UpdatesSection";
import type { SettingsSection } from "./components/SettingsOverlay";
import { toast } from "./lib/toast";
import { downloadBlob, minutesLabel, textStats, toDocx, toPlainText } from "./lib/exporters";
import { IS_DESKTOP, desktop, useUpdate, type MenuAction } from "./lib/desktop";
import { IS_MAC, type ActionId } from "./lib/actions";

type Overlay =
  | null
  | { kind: "setup"; isNew: boolean }
  | { kind: "documents" }
  | { kind: "sources" }
  | { kind: "settings"; focusAi?: boolean; section?: SettingsSection }
  | { kind: "plan" }
  | { kind: "palette" }
  | { kind: "help" };

const TIP_KEY = "paper-editor.tipDismissed";

const AUTOSAVE_MS = 1000;
const POPPED_KEY = "paper-editor.popped";
function loadPopped(): Record<PopName, boolean> {
  const none = { chat: false, panel: false };
  if (!IS_DESKTOP) return none;
  try {
    return { ...none, ...JSON.parse(localStorage.getItem(POPPED_KEY) ?? "{}") };
  } catch {
    return none;
  }
}
const COVERAGE_DEBOUNCE_MS = 1500;

function titleOf(editor: Editor): string {
  const first = editor.state.doc.firstChild?.textContent.trim() ?? "";
  return first ? first.slice(0, 80) : "Untitled";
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
  if (p != null) return `Point ${p + 1}: ${doc.setup.points[p]}`;
  const req = doc.setup.requirements.find((r) => (doc.coverage.requirements[r.id] ?? "not_started") !== "covered");
  return req ? req.text : "";
}

/** The doc list with `d` replaced or added, newest first (the order storage.listDocs uses). */
function upsertDoc(all: Doc[], d: Doc): Doc[] {
  return [d, ...all.filter((x) => x.id !== d.id)].sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(() => store.loadSettings());
  // ---- view: zoom, text size, indents, side widths (this computer only) ----
  const [view, setViewState] = useState<View>(() => loadView());
  const viewRef = useRef(view);
  viewRef.current = view;
  const setView = useCallback((fn: (v: View) => View) => {
    const next = fn(viewRef.current);
    viewRef.current = next;
    setViewState(next);
    saveView(next);
  }, []);
  const [doc, setDocState] = useState<Doc | null>(null);
  /** The desktop app starts on the home screen (a list of papers) when there are any. */
  const [home, setHome] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [words, setWords] = useState(0);
  /** The paragraph the cursor is in (1-based), for the plan. */
  const [paragraph, setParagraph] = useState<number | null>(null);
  const paragraphRef = useRef<number | null>(null);
  const trackParagraph = useCallback((ed: Editor) => {
    const n = paragraphNumberAt(ed.state.doc, ed.state.selection.head);
    paragraphRef.current = n;
    setParagraph(n);
  }, []);
  const [aiMode, setAiMode] = useState<"live" | "mock" | "offline" | null>(null);
  const [saved, setSaved] = useState(true);
  const [readingSetup, setReadingSetup] = useState(false);
  /** Find bar: open, with replace showing; token re-focuses it on a repeat Ctrl+F. */
  const [find, setFind] = useState<{ replace: boolean; token: number } | null>(null);
  /** Focus mode: only the page (toolbar, sides and status bar step away). */
  const [focusMode, setFocusMode] = useState(false);
  const focusModeRef = useRef(false);
  focusModeRef.current = focusMode;
  const [statsOpen, setStatsOpen] = useState(false);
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
  /** The browser's own spell check, when Inkling's isn't on (or can't run). */
  const nativeSpell = useRef(true);
  nativeSpell.current = !view.check || checkStatus === "failed";
  const update = useUpdate();
  const updateReady =
    update && (update.status === "available" || update.status === "ready") ? (update.latest?.version ?? null) : null;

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
    if (folderRoot || aiMode === "offline") return;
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
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  /** When Esc last left the chat: a second Esc right after hides it. */
  const chatEscAt = useRef(0);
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
      cursorParagraph: paragraphRef.current ?? undefined,
      draft: ed && !ed.isDestroyed ? ed.getText({ blockSeparator: "\n\n" }) : "",
      sources: sourcesRef.current.getList().map((s, i) => ({
        label: `S${i + 1}`,
        name: s.name,
        cite: s.digest ? citeOf(s.digest) : s.name,
        text: s.text,
        media: s.media,
        digest: s.digest,
      })),
    };
  }, []);
  const chat = useChat(doc?.id ?? null, chatContext);
  // Esc in the chat goes back to the draft; a second Esc right after hides it.
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || Date.now() - chatEscAt.current > 700) return;
      if (document.activeElement === chatInputRef.current) return;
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

  const saveNow = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const d = docRef.current;
    const ed = editorRef.current;
    if (!d) return;
    if (ed && !ed.isDestroyed) {
      const { anchor, head } = ed.state.selection;
      d.content = ed.getJSON();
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
            setup: d.setup,
            coverage: d.coverage,
            activeDirection: d.activeDirection,
            nextPointText: p != null ? d.setup.points[p] : null,
            sources: sourceDigests(),
            // The outline point being written, else the next one.
            focusPoint: d.coverage.currentPoint ?? p,
            paragraphPlan: planFor(d.plan, paragraphRef.current),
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
          enabled: () => viewRef.current.check,
          dialect: () => viewRef.current.dialect,
          onOpen: (issue, how) => setCheckCard({ issue, focusFirst: how === "menu" }),
          onIssues: (list) => {
            setIssues(list);
            const open = checkCardRef.current;
            if (open && !list.some((i) => i.key === open.issue.key && i.from === open.issue.from)) setCheckCard(null);
          },
        }),
        Placeholder.configure({ placeholder: `Start writing. Press ${settingsRef.current.trigger} for commands.` }),
        commandExtension(controller),
        indentExtension(() => viewRef.current.indentAll),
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

  const focusEditor = useCallback(() => {
    // Back to the editor with the cursor where it was (unless the find bar
    // has opened in the meantime).
    requestAnimationFrame(() => {
      if ((document.activeElement as HTMLElement | null)?.closest?.(".findbar")) return;
      // view.focus() rather than commands.focus(): the TipTap command waits
      // another frame, by which time the find bar may have taken focus.
      const ed = editorRef.current;
      if (ed && !ed.isDestroyed) ed.view.focus();
    });
  }, []);

  const closeOverlay = useCallback(() => {
    setOverlay(null);
    focusEditor();
  }, [focusEditor]);

  // ---- spelling and grammar ----
  useEffect(() => checker.subscribe(() => setCheckStatus(checker.status)), []);
  // On or off (and the browser's own squiggles the other way round).
  useEffect(() => {
    const ed = editor && !editor.isDestroyed ? editor : null;
    if (!ed) return;
    setCheckEnabled(ed.view, view.check);
    if (!view.check) {
      setIssues([]);
      setCheckCard(null);
    }
  }, [editor, view.check, checkStatus]);
  useEffect(() => {
    void checker.setDialect(view.dialect).then(() => {
      const ed = editorRef.current;
      if (ed && !ed.isDestroyed) recheck(ed.view);
    });
  }, [view.dialect]);

  const addToDictionary = useCallback((word: string) => {
    void checker.addWord(word).then(() => {
      const ed = editorRef.current;
      if (ed && !ed.isDestroyed) recheck(ed.view);
    });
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

  const createDoc = useCallback(async () => {
    const d = store.newDoc();
    setDocs((all) => upsertDoc(all, d));
    await store.putDoc(d);
    await openDoc(d, true);
  }, [openDoc]);

  // First load: reopen the last doc, or start a new one with setup.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const last = store.getLastDocId();
      const all = await store.listDocs();
      if (cancelled) return;
      setDocs(all);
      const found = (last && all.find((d) => d.id === last)) || all[0];
      if (IS_DESKTOP && all.length) setHome(true);
      else if (found) await openDoc(found);
      else await createDoc();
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
  const submitSetup = useCallback(
    (s: SetupInput) => {
      const cur = docRef.current;
      if (!cur) return;
      const assignmentChanged = s.assignment !== cur.setup.assignment;
      const { sourceFolder, ...fields } = s;
      patchDoc((d) => ({
        ...d,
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

      if (assignmentChanged && s.assignment) {
        setupCtrl.current?.abort();
        const ctrl = new AbortController();
        setupCtrl.current = ctrl;
        const docId = cur.id;
        setReadingSetup(true);
        void api.setup({ assignment: s.assignment }, ctrl.signal).then((r) => {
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
      }
    },
    [closeOverlay, patchDoc, refreshCoverage, saveNow],
  );

  // ---- settings ----
  const setSettings = useCallback((s: Settings) => {
    settingsRef.current = s;
    setSettingsState(s);
    store.saveSettings(s);
  }, []);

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
      case "plan":
        flushSync(() => setOverlay({ kind: "plan" }));
        break;
      case "chat":
        // Opens the chat (if hidden) and moves the cursor into it.
        flushSync(() => setChatOpen(true));
        popWin.current.chat?.focus(); // popped out: bring its window forward
        chatInputRef.current?.focus();
        break;
      case "setup":
        flushSync(() => setOverlay({ kind: "setup", isNew: false }));
        break;
      case "settings":
        flushSync(() => setOverlay({ kind: "settings" }));
        break;
    }
  };

  // ---- output ----
  const copyRich = useCallback(async () => {
    const ed = editorRef.current;
    if (!ed) return false;
    return copyRichText(formattingForPaste(indentsForPaste(ed.getHTML(), viewRef.current.indentAll)), ed.getText({ blockSeparator: "\n\n" }));
  }, []);
  const downloadMarkdown = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    downloadFile(`${fileSafe(titleOf(ed))}.md`, toMarkdown(ed.getJSON()), "text/markdown");
  }, []);
  const plainText = useCallback(() => {
    const ed = editorRef.current;
    return ed ? toPlainText(ed.getJSON()) : "";
  }, []);
  const fileName = () => fileSafe(editorRef.current ? titleOf(editorRef.current) : "paper");
  const exportDocx = useCallback(async () => {
    const ed = editorRef.current;
    if (!ed) return;
    try {
      downloadBlob(`${fileName()}.docx`, await toDocx(ed.getJSON(), viewRef.current));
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

  // ---- updates (desktop app) ----
  const updateRef = useRef(update);
  updateRef.current = update;
  const doUpdate = useCallback(() => updateNow(updateRef.current, async () => void (await saveNow())), [saveNow]);
  const toldAbout = useRef<string | null>(null);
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
    if (update.status === "available" && update.latest && toldAbout.current !== update.latest.version) {
      toldAbout.current = update.latest.version;
      toast(`Inkling ${update.latest.version} is out.`, { ms: 12_000, action: { label: "Update now", run: () => void doUpdate() } });
    }
  }, [update, doUpdate]);

  // ---- every action (toolbar, palette, menu, shortcuts) ----
  const homeRef = useRef(home);
  homeRef.current = home;
  const runAction = (id: ActionId) => {
    const ed = editorRef.current && !editorRef.current.isDestroyed ? editorRef.current : null;
    const always: ActionId[] = ["new", "home", "backup", "theme-light", "theme-dark", "theme-system", "update-now"];
    if (homeRef.current && !always.includes(id)) {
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
        utilityRef.current(id);
        break;
      case "settings":
        setOverlay({ kind: "settings", section: "appearance" });
        break;
      case "ai-key":
        setOverlay({ kind: "settings", focusAi: true });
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
      else if (!e.shiftKey && !e.altKey && k === ",") id = "settings";
      if (!id) return;
      // Ctrl+K is a link only in the draft (the chat and other boxes keep it).
      if (id === "link" && !editorRef.current?.view.hasFocus()) return;
      if (id === "palette" && overlayRef.current?.kind === "palette") {
        e.preventDefault();
        closeOverlay();
        return;
      }
      // Other screens keep their own keys; Home only answers Home.
      if (overlayRef.current || (homeRef.current && id !== "home")) return;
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

  const homeScreen = home ? (
      <HomeScreen
        docs={docs}
        currentId={doc?.id}
        trigger={settings.trigger}
        onDelete={(id) => void deletePaper(id)}
        onDuplicate={(id) => void duplicatePaper(id)}
        onBackup={() => runAction("backup")}
        onHelp={() => {
          if (doc) {
            setHome(false);
            setOverlay({ kind: "help" });
          } else void createDoc().then(() => setOverlay({ kind: "help" }));
        }}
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
            return err instanceof SyntaxError ? "That file isn't a Paper Editor backup." : String((err as Error).message ?? err);
          }
        }}
      />
  ) : null;
  if (!doc)
    return homeScreen ? (
      <>
        {homeScreen}
        <Toasts />
      </>
    ) : (
      <Loading />
    );

  const nextUp = nextUpOf(doc);
  const target = doc.setup.wordTarget;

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
      {chatOpen &&
        !focusMode &&
        (() => {
          const panel = (
            <ChatPanel
              ref={chatInputRef}
              chat={chat}
              contextLine={chatContextLine(doc, sources.list.length, words)}
              popped={popped.chat}
              onPop={() => togglePop("chat")}
              onBack={() => {
                if (Date.now() - chatEscAt.current < 700) {
                  chatEscAt.current = 0;
                  setChatOpen(false);
                } else {
                  chatEscAt.current = Date.now();
                }
                if (popped.chat) window.focus();
                focusEditor();
              }}
            />
          );
          return popped.chat ? (
            <PopOut
              name="chat"
              title="Chat · Paper Editor"
              onClosed={() => setPopped((p) => ({ ...p, chat: false }))}
              onWindow={(w) => (popWin.current.chat = w)}
            >
              {panel}
            </PopOut>
          ) : (
            panel
          );
        })()}
      {chatOpen && !popped.chat && !focusMode && (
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
            <div className="page">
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
        {editor && linkEdit && <LinkEditor editor={editor} edit={linkEdit} onClose={() => setLinkEdit(null)} />}
        {editor && checkCard && !overlay && (
          <CheckCard
            editor={editor}
            issue={checkCard.issue}
            focusFirst={checkCard.focusFirst}
            onFix={(fix) => {
              setCheckCard(null);
              applyFix(editor.view, checkCard.issue, fix);
            }}
            onIgnore={() => {
              setCheckCard(null);
              ignoreIssue(editor.view, checkCard.issue);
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
            {aiMode === "offline" && <span className="tag warn">server offline</span>}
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
          </span>
        </footer>
      </main>

      {settings.panelOpen && !popped.panel && !focusMode && (
        <Resizer
          side="panel"
          label="Side panel width"
          width={view.panelWidth}
          other={chatOpen && !popped.chat ? view.chatWidth : 0}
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
          doc={doc}
          nextUp={nextUp}
          words={words}
          reading={readingSetup}
          sources={sources.list}
          trigger={settings.trigger}
          sourcesKey={settings.keys.sources}
          planKey={settings.keys.plan}
          paragraph={paragraph}
          planNow={planFor(doc.plan, paragraph)}
          onRelease={focusEditor}
        />
          );
          return popped.panel ? (
            <PopOut
              name="panel"
              title="Side panel · Paper Editor"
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
          sourceNames={sources.list.map((s) => s.name)}
          opening={sources.opening}
          suggestedFolder={suggestFolder(doc)}
          onAddFiles={sources.addFiles}
          onSubmit={submitSetup}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === "plan" && (
        <PlanScreen
          plan={doc.plan ?? []}
          outline={doc.setup.points}
          startAt={paragraph}
          onSave={(plan) => {
            patchDoc((d) => ({ ...d, plan }));
            void saveNow();
            closeOverlay();
          }}
        />
      )}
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
      {overlay?.kind === "help" && <HelpOverlay settings={settings} onClose={closeOverlay} />}
      {overlay?.kind === "settings" && (
        <SettingsOverlay
          section={overlay.section}
          update={update}
          saveFirst={async () => void (await saveNow())}
          onDocx={() => void exportDocx()}
          onPdf={() => void exportPdf()}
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
              return err instanceof SyntaxError ? "That file isn't a Paper Editor backup." : String((err as Error).message ?? err);
            }
          }}
        />
      )}
      {homeScreen}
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
    d.setup.thesis.trim() ? "your thesis" : "no thesis yet",
    `${sourceCount} source${sourceCount === 1 ? "" : "s"}`,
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
          Paper Editor is open in another tab that's holding your papers. Close that tab (or reload it), and this one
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
