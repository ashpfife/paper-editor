// The open paper's chats, and Inky's. Each is its own conversation, saved with the paper,
// and each can be replying at the same time as the others. A reply may ask for
// changes; `runCall` makes them, and the reply goes on with how they went.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatCall, ChatMessage, ChatRequest, InkyRequest } from "../../shared/api";
import type { ChatChange, ChatThread, ThreadMessage } from "../types";
import * as api from "./api";
import * as store from "./storage";
import { onArrived } from "./sync";

/** How many can be open at once. */
export const MAX_OPEN = 3;
/** Rounds of changes in one reply, so it always ends. */
const MAX_ROUNDS = 10;

export type CallResult = { result: string; failed?: boolean; change?: ChatChange };
/** A place on screen that shows a chat. Its key names its pop-out window, so it keeps it. */
export type Slot = { key: number; thread: string };

export type ChatsApi = {
  /** Whose chats these are, once they've loaded. */
  ready: string | null;
  threads: ChatThread[];
  slots: Slot[];
  /** What each busy chat is doing: "" while it thinks or writes, else the tool. */
  busy: Record<string, string>;
  /** `via`: who passed it on, when the writer didn't type it here. False when it can't be sent now. */
  send(thread: string, text: string, via?: ThreadMessage["via"]): boolean;
  stop(thread: string): void;
  /** Shows another chat in this place. */
  show(key: number, thread: string): void;
  /** A new, empty chat in this place; what was there stays in the list. */
  fresh(key: number): string;
  /** One more place, with a new chat. Null when there's no room. */
  beside(): Slot | null;
  close(key: number): void;
  rename(thread: string, title: string): void;
  /** Deletes a chat; call what it returns to put it back. */
  remove(thread: string): () => void;
  patchChange(id: string, patch: Partial<ChatChange>): void;
};

export const titleOfThread = (t: ChatThread | undefined): string => {
  const first = t?.title || t?.messages.find((m) => m.role === "user")?.content.replace(/\s+/g, " ").trim() || "";
  return first ? (first.length > 42 ? `${first.slice(0, 40).trimEnd()}…` : first) : "New chat";
};

const blank = (): ChatThread => ({ id: crypto.randomUUID(), messages: [], at: Date.now() });

/** What the model is sent of the conversation: words only, with changes noted so it knows they happened. */
export function historyOf(messages: ThreadMessage[]): ChatMessage[] {
  return messages.map((m, i) => {
    const did = m.role === "user" ? (messages[i - 1]?.changes ?? []) : [];
    if (!did.length) return { role: m.role, content: m.content };
    const list = did.map((c) => `- ${c.text}${c.undone ? " (the student undid this)" : ""}`).join("\n");
    return { role: m.role, content: `(In your last reply you made these changes:\n${list})\n\n${m.content}` };
  });
}

type State = { threads: ChatThread[]; slots: Slot[] };

export function useChats(
  docId: string | null,
  context: () => Omit<ChatRequest, "messages"> | Omit<InkyRequest, "messages"> | null,
  runCall: (call: ChatCall, via: ThreadMessage["via"]) => Promise<CallResult>,
  { to = "chat", onEnd }: { to?: "chat" | "inky"; /** A reply ended, well or not. */ onEnd?: (ok: boolean) => void } = {},
): ChatsApi {
  const [state, setState] = useState<State>({ threads: [], slots: [] });
  const [ready, setReady] = useState<string | null>(null);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const [busy, setBusy] = useState<Record<string, string>>({});
  // By paper, so a reply that ends after you've moved on is saved where it belongs.
  const byDoc = useRef(new Map<string, State>());
  const ctrls = useRef(new Map<string, AbortController>());
  const docRef = useRef(docId);
  docRef.current = docId;
  const contextRef = useRef(context);
  contextRef.current = context;
  const runRef = useRef(runCall);
  runRef.current = runCall;

  const save = useCallback((id: string) => {
    const s = byDoc.current.get(id);
    if (s) void store.putChats(id, s.threads, s.slots.map((x) => x.thread)).catch(() => {});
  }, []);
  const change = useCallback((id: string, fn: (s: State) => State) => {
    const cur = byDoc.current.get(id);
    if (!cur) return;
    const next = fn(cur);
    byDoc.current.set(id, next);
    if (docRef.current === id) setState(next);
  }, []);
  const here = () => (docRef.current ? byDoc.current.get(docRef.current) : undefined);

  // Load this paper's chats; stop replies that belong to another paper.
  useEffect(() => {
    ctrls.current.forEach((c) => c.abort());
    setState({ threads: [], slots: [] });
    setReady(null);
    if (!docId) return;
    let cancelled = false;
    void store.getChats(docId).then(({ threads, open }) => {
      if (cancelled) return;
      const all = threads.length ? threads : [blank()];
      const show = (open.length ? open : [all[0].id]).slice(0, MAX_OPEN);
      byDoc.current.set(docId, { threads: all, slots: show.map((thread, key) => ({ key, thread })) });
      setState(byDoc.current.get(docId)!);
      setReady(docId);
    });
    return () => {
      cancelled = true;
    };
  }, [docId]);

  // Chats from another device. One that's answering here, or has nothing in it yet, stays as it is.
  useEffect(
    () =>
      onArrived(({ parts }) => {
        const id = docRef.current;
        if (!id || !byDoc.current.has(id) || !parts.includes(id)) return;
        void store.getChats(id).then(({ threads }) =>
          change(id, (s) => {
            const ours = s.threads.filter((t) => ctrls.current.has(t.id) || !t.messages.length);
            const all = [...threads.filter((t) => !ours.some((o) => o.id === t.id)), ...ours];
            if (!all.length) all.push(blank());
            const has = (x: string) => all.some((t) => t.id === x);
            const slots = s.slots.filter((x) => has(x.thread));
            return { threads: all, slots: slots.length ? slots : [{ key: s.slots[0]?.key ?? 0, thread: all[0].id }] };
          }),
        );
      }),
    [change],
  );

  const patchThread = useCallback(
    (id: string, thread: string, fn: (t: ChatThread) => ChatThread) => change(id, (s) => ({ ...s, threads: s.threads.map((t) => (t.id === thread ? fn(t) : t)) })),
    [change],
  );

  const send = useCallback(
    (thread: string, text: string, via?: ThreadMessage["via"]) => {
      const id = docRef.current;
      const ctx = contextRef.current();
      const question = text.trim();
      const before = here()?.threads.find((t) => t.id === thread);
      if (!id || !ctx || !question || !before || ctrls.current.has(thread)) return false;
      const c = new AbortController();
      ctrls.current.set(thread, c);
      const setDoing = (what: string | null) =>
        setBusy((b) => {
          const { [thread]: _, ...rest } = b;
          return what === null ? rest : { ...rest, [thread]: what };
        });
      setDoing("");
      const asked: ThreadMessage[] = [...before.messages, { role: "user", content: question, ...(via ? { via } : {}) }];
      let reply: ThreadMessage = { role: "assistant", content: "" };
      // Only the reply is replaced: something above it may be undone meanwhile.
      const show = () =>
        patchThread(id, thread, (t) => {
          const undone = new Set(t.messages[asked.length]?.changes?.filter((x) => x.undone).map((x) => x.id));
          if (undone.size) reply = { ...reply, changes: reply.changes?.map((x) => (undone.has(x.id) ? { ...x, undone: true } : x)) };
          return { ...t, at: Date.now(), messages: [...(t.messages.length >= asked.length ? t.messages.slice(0, asked.length) : asked), reply] };
        });
      const say = (s: string) => {
        reply = { ...reply, content: reply.content + s };
        show();
      };
      show();
      save(id);
      void (async () => {
        const req: ChatRequest | InkyRequest = { ...ctx, messages: historyOf(asked) };
        const turn: NonNullable<ChatRequest["turn"]> = [];
        let why = "";
        for (let round = 0; ; round++) {
          let first = true;
          const out = await api.chat(
            turn.length ? { ...req, turn } : req,
            {
              text: (piece) => {
                // What it says after a change starts a new paragraph.
                if (first && reply.content) say("\n\n");
                first = false;
                setDoing("");
                say(piece);
              },
              tool: setDoing,
            },
            c.signal,
            to,
          );
          if (out.kind === "error") why = out.why;
          if (out.kind === "aborted") why = reply.content || reply.changes ? "Stopped." : "";
          if (out.kind !== "calls") break;
          if (c.signal.aborted || docRef.current !== id) break;
          const results: unknown[] = [];
          for (const call of out.calls) {
            const r: CallResult = call.error
              ? { result: call.error, failed: true }
              : await runRef.current(call, via).catch(() => ({ result: "Not done: something went wrong in the app.", failed: true }));
            if (r.change) reply = { ...reply, changes: [...(reply.changes ?? []), r.change] };
            results.push({ type: "tool_result", tool_use_id: call.id, content: r.result, ...(r.failed ? { is_error: true } : {}) });
          }
          show();
          save(id);
          setDoing("");
          if (round + 1 >= MAX_ROUNDS) {
            why = "That took many steps, so it stopped here. Ask it to go on if there's more to do.";
            break;
          }
          turn.push({ role: "assistant", content: out.content }, { role: "user", content: results });
        }
        if (why) reply = { ...reply, content: `${reply.content}${reply.content ? "\n\n" : ""}(${why})` };
        if (reply.content || reply.changes) show();
        else patchThread(id, thread, (t) => ({ ...t, messages: t.messages.slice(0, asked.length) }));
        ctrls.current.delete(thread);
        setDoing(null);
        save(id);
        if (!c.signal.aborted) endRef.current?.(!why);
      })();
      return true;
    },
    [patchThread, save, to],
  );

  const stop = useCallback((thread: string) => ctrls.current.get(thread)?.abort(), []);

  const act = useCallback(
    (fn: (s: State) => State) => {
      const id = docRef.current;
      if (!id) return;
      change(id, fn);
      save(id);
    },
    [change, save],
  );
  /** Empty chats that aren't showing are dropped, so the list holds only real ones. */
  const tidy = (s: State): State => ({ ...s, threads: s.threads.filter((t) => t.messages.length || s.slots.some((x) => x.thread === t.id)) });

  const show = useCallback(
    (key: number, thread: string) =>
      act((s) => {
        const was = s.slots.find((x) => x.key === key)?.thread;
        // Already open elsewhere: the two swap places.
        return tidy({ ...s, slots: s.slots.map((x) => (x.key === key ? { ...x, thread } : x.thread === thread && was ? { ...x, thread: was } : x)) });
      }),
    [act],
  );
  const fresh = useCallback(
    (key: number) => {
      const cur = here();
      const shown = cur?.threads.find((t) => t.id === cur.slots.find((x) => x.key === key)?.thread);
      if (shown && !shown.messages.length) return shown.id;
      const t = blank();
      act((s) => tidy({ threads: [t, ...s.threads], slots: s.slots.map((x) => (x.key === key ? { ...x, thread: t.id } : x)) }));
      return t.id;
    },
    [act],
  );
  const beside = useCallback(() => {
    const cur = here();
    if (!cur || cur.slots.length >= MAX_OPEN) return null;
    const t = blank();
    const slot = { key: [0, 1, 2].find((k) => !cur.slots.some((s) => s.key === k))!, thread: t.id };
    act((s) => ({ threads: [t, ...s.threads], slots: [...s.slots, slot] }));
    return slot;
  }, [act]);
  const close = useCallback((key: number) => act((s) => (s.slots.length > 1 ? tidy({ ...s, slots: s.slots.filter((x) => x.key !== key) }) : s)), [act]);
  const rename = useCallback((thread: string, title: string) => act((s) => ({ ...s, threads: s.threads.map((t) => (t.id === thread ? { ...t, title: title.trim() || undefined } : t)) })), [act]);
  const remove = useCallback(
    (thread: string) => {
      const id = docRef.current;
      const gone = here()?.threads.find((t) => t.id === thread);
      ctrls.current.get(thread)?.abort();
      act((s) => {
        const next = blank();
        const shown = s.slots.some((x) => x.thread === thread);
        const slots = s.slots.length > 1 ? s.slots.filter((x) => x.thread !== thread) : s.slots.map((x) => (x.thread === thread ? { ...x, thread: next.id } : x));
        const threads = s.threads.filter((t) => t.id !== thread);
        return { slots, threads: shown && s.slots.length === 1 ? [next, ...threads] : threads };
      });
      return () => {
        if (!gone || !id) return;
        change(id, (s) => ({ ...s, threads: [gone, ...s.threads] }));
        save(id);
      };
    },
    [act, change, save],
  );
  const patchChange = useCallback(
    (changeId: string, patch: Partial<ChatChange>) =>
      act((s) => ({
        ...s,
        threads: s.threads.map((t) =>
          t.messages.some((m) => m.changes?.some((c) => c.id === changeId))
            ? { ...t, messages: t.messages.map((m) => (m.changes ? { ...m, changes: m.changes.map((c) => (c.id === changeId ? { ...c, ...patch } : c)) } : m)) }
            : t,
        ),
      })),
    [act],
  );

  return useMemo(
    () => ({ ...state, ready, busy, send, stop, show, fresh, beside, close, rename, remove, patchChange }),
    [state, ready, busy, send, stop, show, fresh, beside, close, rename, remove, patchChange],
  );
}
