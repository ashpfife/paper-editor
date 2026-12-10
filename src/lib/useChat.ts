// The open paper's chat: its messages (saved per paper), and sending a new
// one with the paper's full context. One reply at a time.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, ChatRequest } from "../../shared/api";
import * as api from "./api";
import * as store from "./storage";

export type ChatApi = {
  messages: ChatMessage[];
  /** A reply is streaming in. */
  busy: boolean;
  send(text: string): void;
  stop(): void;
  clear(): void;
};

export function useChat(docId: string | null, context: () => Omit<ChatRequest, "messages"> | null): ChatApi {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const ctrl = useRef<AbortController | null>(null);
  const contextRef = useRef(context);
  contextRef.current = context;
  const docRef = useRef(docId);
  docRef.current = docId;

  // Load this paper's chat; stop a reply that belongs to another paper.
  useEffect(() => {
    ctrl.current?.abort();
    setMessages([]);
    setBusy(false);
    if (!docId) return;
    let cancelled = false;
    void store.getChat(docId).then((m) => !cancelled && setMessages(m));
    return () => {
      cancelled = true;
    };
  }, [docId]);

  const send = useCallback(
    (text: string) => {
      const id = docRef.current;
      const ctx = contextRef.current();
      const question = text.trim();
      if (!id || !ctx || !question || ctrl.current) return;
      const c = new AbortController();
      ctrl.current = c;
      setBusy(true);
      const history: ChatMessage[] = [...messagesRef.current, { role: "user", content: question }];
      setMessages([...history, { role: "assistant", content: "" }]);
      let reply = "";
      void store.putChat(id, history);
      void api
        .chat(
          { ...ctx, messages: history },
          (piece) => {
            reply += piece;
            if (docRef.current === id) setMessages([...history, { role: "assistant", content: reply }]);
          },
          c.signal,
        )
        .then((outcome) => {
          if (ctrl.current === c) ctrl.current = null;
          if (outcome === "error" && !reply) reply = "(Couldn't reach the model. Check that the editor's server is running, then try again.)";
          if (outcome === "aborted" && reply) reply += " …(stopped)";
          const final = reply ? [...history, { role: "assistant" as const, content: reply }] : history;
          void store.putChat(id, final);
          if (docRef.current === id) {
            setMessages(final);
            setBusy(false);
          }
        });
    },
    [],
  );

  const stop = useCallback(() => ctrl.current?.abort(), []);

  const clear = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    setMessages([]);
    setBusy(false);
    if (docRef.current) void store.putChat(docRef.current, []);
  }, []);

  return { messages, busy, send, stop, clear };
}
