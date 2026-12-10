import { useEffect, useRef, useState } from "react";
import { DEFAULT_MODELS, MODEL_CHOICES, TASKS, type AiSettings, type AiTask } from "../../shared/api";
import * as api from "../lib/api";

const KEYS_URL = "https://platform.claude.com/settings/keys";
const OTHER = "__other__";
const isListed = (m: string) => MODEL_CHOICES.some((c) => c.id === m);

/**
 * Settings → AI: paste an Anthropic API key, and pick the model for each task.
 * Both are kept by the app's own server on this computer, never in the browser.
 */
export function AiSettingsSection({ focusKey, onChanged }: { focusKey?: boolean; onChanged: () => void }) {
  const [s, setS] = useState<AiSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Tasks showing the free-text model box. */
  const [custom, setCustom] = useState<Partial<Record<AiTask, string>>>({});
  const keyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void api.getAiSettings().then((r) => {
      if (!r.ok) return setLoadError(r.error);
      setS(r.data);
      setCustom(Object.fromEntries(TASKS.filter((t) => !isListed(r.data.models[t.id])).map((t) => [t.id, r.data.models[t.id]])));
    });
  }, []);
  useEffect(() => {
    if (focusKey && s) keyRef.current?.focus();
  }, [focusKey, s]);

  const check = async () => {
    setBusy(true);
    setMsg({ ok: true, text: "Checking with Anthropic…" });
    const r = await api.checkAiSettings();
    setBusy(false);
    setMsg(r.ok ? { ok: r.data.ok, text: r.data.message } : { ok: false, text: r.error });
  };

  const saveKey = async (value: string | null) => {
    setBusy(true);
    const r = await api.setAiSettings({ apiKey: value });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setS(r.data);
    setKey("");
    onChanged();
    if (value) await check();
    else setMsg({ ok: true, text: r.data.keySource === "env" ? "Saved key removed; the key in .env is used." : "Key removed. The AI is in demo mode." });
  };

  const setModel = async (task: AiTask, model: string) => {
    const r = await api.setAiSettings({ models: { [task]: model } });
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setS(r.data);
    setMsg(null);
    onChanged();
  };

  if (loadError) {
    return (
      <section>
        <h2>AI</h2>
        <p className="error" role="alert">
          {loadError}
        </p>
      </section>
    );
  }
  if (!s) return <section aria-busy="true"><h2>AI</h2><p className="muted">Loading…</p></section>;

  return (
    <section className="ai-settings" data-testid="ai-settings">
      <h2>AI</h2>
      {s.mode === "mock" && (
        <p className="ai-demo" data-testid="ai-demo">
          {s.forcedDemo
            ? "Demo mode is forced (AI_MODE=mock): answers are canned and no model is called."
            : "Demo mode: until you add an API key, the AI gives canned sample answers."}
        </p>
      )}

      <label htmlFor="ai-key">Anthropic API key</label>
      <div className="ai-key-row">
        <input
          id="ai-key"
          ref={keyRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={s.keyHint ? `In use: ${s.keyHint} — paste a new one to replace it` : "Paste your key (it starts sk-ant-)"}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && key.trim()) {
              e.preventDefault();
              void saveKey(key.trim());
            }
          }}
          data-testid="ai-key"
        />
        <button type="button" disabled={!key.trim() || busy} onClick={() => void saveKey(key.trim())} data-testid="ai-key-save">
          Save key
        </button>
      </div>
      <p className="muted ai-key-status" data-testid="ai-key-status">
        {s.keySource === "saved" && <>Using the saved key ({s.keyHint}). </>}
        {s.keySource === "env" && <>Using the key from .env ({s.keyHint}). A key saved here takes its place. </>}
        {s.keySource === "none" && <>No key yet. </>}
        Get one at{" "}
        <a href={KEYS_URL} target="_blank" rel="noreferrer">
          platform.claude.com
        </a>{" "}
        (you pay Anthropic for what you use). It's kept only on this computer, in <code>{s.configFile}</code>, and sent only to
        Anthropic.
      </p>
      <div className="settings-actions">
        {s.keySource === "saved" && (
          <button type="button" disabled={busy} onClick={() => void saveKey(null)} data-testid="ai-key-remove">
            Remove saved key
          </button>
        )}
        <button type="button" disabled={busy || s.keySource === "none"} onClick={() => void check()} data-testid="ai-check">
          Check key and models
        </button>
      </div>
      {msg && (
        <p className={msg.ok ? "notice" : "error"} role={msg.ok ? "status" : "alert"} data-testid="ai-message">
          {msg.text}
        </p>
      )}

      <h3 className="ai-models-title">Model for each task</h3>
      <div className="ai-models">
        {TASKS.map((t) => {
          const model = s.models[t.id];
          const showOther = t.id in custom;
          return (
            <div key={t.id} className="ai-model-row">
              <label htmlFor={`model-${t.id}`}>
                {t.label}
                <span className="muted"> · {t.hint}</span>
              </label>
              <select
                id={`model-${t.id}`}
                value={showOther ? OTHER : model}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === OTHER) return setCustom((c) => ({ ...c, [t.id]: isListed(model) ? "" : model }));
                  setCustom(({ [t.id]: _, ...rest }) => rest);
                  void setModel(t.id, v);
                }}
                data-testid={`model-${t.id}`}
              >
                {MODEL_CHOICES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.note}
                    {c.id === DEFAULT_MODELS[t.id] ? " ✓ default" : ""}
                  </option>
                ))}
                <option value={OTHER}>Another model (type its id)…</option>
              </select>
              {showOther && (
                <input
                  className="ai-model-other"
                  placeholder="e.g. claude-sonnet-5-5"
                  spellCheck={false}
                  value={custom[t.id] ?? ""}
                  onChange={(e) => setCustom((c) => ({ ...c, [t.id]: e.target.value }))}
                  onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== model && void setModel(t.id, e.target.value.trim())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  aria-label={`Model id for ${t.label}`}
                  data-testid={`model-${t.id}-other`}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="muted">
        Changes apply at once. Slower models can run out of time on the quick commands (the times above), and then nothing
        appears; Haiku or Sonnet suit those best.
      </p>
      <div className="settings-actions">
        <button
          type="button"
          onClick={async () => {
            const r = await api.setAiSettings({ models: { ...DEFAULT_MODELS } });
            if (r.ok) {
              setS(r.data);
              setCustom({});
              onChanged();
            }
          }}
          data-testid="ai-models-default"
        >
          Use the default models
        </button>
      </div>
    </section>
  );
}
