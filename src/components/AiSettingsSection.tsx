import { useEffect, useRef, useState } from "react";
import { TASKS, type AiSettings, type AiSettingsUpdate, type AiTask } from "../../shared/api";
import { defaultModel, defaultModels, PROVIDER_BY_ID, PROVIDERS, type ProviderId } from "../../shared/providers";
import * as api from "../lib/api";
import { named } from "../lib/me";
import { IS_SITE, sayWord } from "../lib/account";

const OTHER = "__other__";

/**
 * Settings → AI: pick a provider, paste its API key, and pick the model for
 * each task. All of it is kept by the app's own server on this computer, or on
 * the website with the account; never in the browser. Each provider keeps its
 * own key and models. On the website a code word can open a shared key instead.
 */
export function AiSettingsSection({ focusKey, brief, onChanged }: { focusKey?: boolean; /** Only the provider and its key, for the walkthrough. */ brief?: boolean; onChanged: () => void }) {
  const [s, setS] = useState<AiSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Tasks showing the free-text model box. */
  const [custom, setCustom] = useState<Partial<Record<AiTask, string>>>({});
  const keyRef = useRef<HTMLInputElement>(null);

  const take = (d: AiSettings) => {
    setS(d);
    const listed = (m: string) => PROVIDER_BY_ID[d.provider].models.some((c) => c.id === m);
    setCustom(Object.fromEntries(TASKS.filter((t) => !listed(d.models[t.id])).map((t) => [t.id, d.models[t.id]])));
  };
  useEffect(() => {
    void api.getAiSettings().then((r) => (r.ok ? take(r.data) : setLoadError(r.error)));
  }, []);
  useEffect(() => {
    if (focusKey && s) keyRef.current?.focus();
    // Once, when it has loaded: not again after each change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, !s]);

  const check = async () => {
    setBusy(true);
    setMsg({ ok: true, text: "Checking…" });
    const r = await api.checkAiSettings();
    setBusy(false);
    setMsg(r.ok ? { ok: r.data.ok, text: r.data.message } : { ok: false, text: r.error });
  };
  const save = async (u: AiSettingsUpdate): Promise<AiSettings | null> => {
    setBusy(true);
    const r = await api.setAiSettings(u);
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      return null;
    }
    take(r.data);
    setMsg(null);
    onChanged();
    return r.data;
  };
  const saveKey = async (value: string | null) => {
    const d = await save({ apiKey: value });
    if (!d) return;
    setKey("");
    if (value) await check();
    else setMsg({ ok: true, text: d.keySource === "env" ? "Saved key removed; the key in .env is used." : d.mode === "mock" ? "Key removed. The AI is in demo mode." : "Key removed." });
  };
  const setModel = (task: AiTask, model: string) => void save({ models: { [task]: model } });

  if (loadError) {
    return (
      <section>
        {!brief && <h2>AI</h2>}
        <p className="error" role="alert">
          {loadError}
        </p>
      </section>
    );
  }
  if (!s) return <section aria-busy="true">{!brief && <h2>AI</h2>}<p className="muted">Loading…</p></section>;

  const p = PROVIDER_BY_ID[s.provider];
  const own = p.id === "custom";
  const listed = (m: string) => p.models.some((c) => c.id === m);
  const all = [...new Set(Object.values(s.models))];
  const ready = own ? !!s.baseUrl : s.keySource !== "none";

  return (
    <section className="ai-settings" data-testid="ai-settings">
      {!brief && <h2>AI</h2>}
      {!brief && s.mode === "mock" && (
        <p className="ai-demo" data-testid="ai-demo">
          {s.forcedDemo
            ? "Demo mode is forced (AI_MODE=mock): answers are canned and no model is called."
            : own
              ? "Demo mode: until you give an address and a model, the AI gives canned sample answers."
              : s.shared?.offered
                ? "Demo mode: until you add an API key or a code word, the AI gives canned sample answers."
                : "Demo mode: until you add an API key, the AI gives canned sample answers."}
        </p>
      )}

      <label htmlFor="ai-provider">Provider</label>
      <select
        id="ai-provider"
        value={s.provider}
        disabled={busy}
        onChange={(e) => {
          setKey("");
          void save({ provider: e.target.value as ProviderId });
        }}
        data-testid="ai-provider"
      >
        {PROVIDERS.filter((x) => !IS_SITE || x.id !== "custom").map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
            {x.id !== s.provider && s.withKeys.includes(x.id) ? (x.id === "custom" ? " · set up" : " · key saved") : ""}
          </option>
        ))}
      </select>
      {(!brief || own) && (
      <p className="muted">
        {own
          ? "Any server that speaks OpenAI's Chat Completions, such as Ollama or LM Studio on this computer. With one of those, your writing never leaves it."
          : "One at a time does all of the AI's work. Each keeps its own key and models, so you can switch back and forth."}
      </p>
      )}

      {own && (
        <div className="settings-pair" key={`${s.baseUrl} ${all.join()}`}>
          <div>
            <label htmlFor="ai-base">Address</label>
            <TextBox id="ai-base" value={s.baseUrl} placeholder="http://localhost:11434/v1" onSave={(v) => void save({ baseUrl: v })} testId="ai-base" />
          </div>
          <div>
            <label htmlFor="ai-one-model">Model for everything</label>
            <TextBox
              id="ai-one-model"
              value={all.length === 1 ? all[0] : ""}
              placeholder={all.length > 1 ? "Several, set below" : "The model's name, as the server lists it"}
              onSave={(v) => void save({ models: Object.fromEntries(TASKS.map((t) => [t.id, v])) as Record<AiTask, string> })}
              testId="ai-one-model"
            />
          </div>
        </div>
      )}

      <label htmlFor="ai-key">{own ? "API key, if it needs one" : `${p.label.replace(/ \(.*/, "")} API key`}</label>
      <div className="ai-key-row">
        <input
          id="ai-key"
          ref={keyRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={s.keyHint ? `In use: ${s.keyHint} — paste a new one to replace it` : p.starts ? `Paste your key (it starts ${p.starts})` : "Paste your key"}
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
        {s.keySource === "none" && !own && <>No key yet. </>}
        {s.keySource === "shared" && <>Using the key your code word opens. A key of your own takes its place. </>}
        {!own && (
          <>
            Get one at{" "}
            <a href={p.keys} target="_blank" rel="noreferrer">
              {new URL(p.keys).host}
            </a>{" "}
            (you pay them for what you use).{" "}
          </>
        )}
        {IS_SITE ? (
          <>It's kept encrypted with your account and never shown again. The writing the AI works on goes through Inkling's server to {p.company}, and isn't kept on the way.</>
        ) : (
          <>
            It's kept only on this computer, in <code>{s.configFile}</code>. The key, and the writing the AI works on, go only to {p.company}.
          </>
        )}
      </p>
      {!brief && (
      <div className="settings-actions">
        {s.keySource === "saved" && (
          <button type="button" disabled={busy} onClick={() => void saveKey(null)} data-testid="ai-key-remove">
            Remove saved key
          </button>
        )}
        <button type="button" disabled={busy || !ready} onClick={() => void check()} data-testid="ai-check">
          {own ? "Check the address and model" : "Check key and models"}
        </button>
      </div>
      )}
      {msg && (
        <p className={msg.ok ? "notice" : "error"} role={msg.ok ? "status" : "alert"} data-testid="ai-message">
          {msg.text}
        </p>
      )}

      {s.shared?.offered && (
        <CodeWord
          shared={s.shared}
          ownKey={s.keySource === "saved"}
          claude={s.provider === "anthropic"}
          onChange={async (on) => {
            // The word opens Claude, so that's what it turns on.
            const d = on && s.provider !== "anthropic" && s.keySource === "none" ? await save({ provider: "anthropic" }) : null;
            if (!d) {
              const r = await api.getAiSettings();
              if (r.ok) take(r.data);
              onChanged();
            }
            setMsg(null);
          }}
        />
      )}

      {!brief && (
      <>
      <h3 className="ai-models-title">Model for each task</h3>
      <div className="ai-models" key={s.provider}>
        {TASKS.map((t) => {
          const model = s.models[t.id];
          const showOther = own || t.id in custom;
          return (
            <div key={t.id} className="ai-model-row">
              <label htmlFor={own ? `model-${t.id}-other` : `model-${t.id}`}>
                {named(t.label)}
                <span className="muted"> · {t.hint}</span>
              </label>
              {!own && (
                <select
                  id={`model-${t.id}`}
                  value={showOther ? OTHER : model}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === OTHER) return setCustom((c) => ({ ...c, [t.id]: listed(model) ? "" : model }));
                    setCustom(({ [t.id]: _, ...rest }) => rest);
                    setModel(t.id, v);
                  }}
                  data-testid={`model-${t.id}`}
                >
                  {p.models.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} — {c.note}
                      {c.id === defaultModel(p.id, t.id) ? " ✓ default" : ""}
                    </option>
                  ))}
                  <option value={OTHER}>Another model (type its id)…</option>
                </select>
              )}
              {showOther && (
                <TextBox
                  key={model}
                  id={`model-${t.id}-other`}
                  className="ai-model-other"
                  placeholder={own ? "The model's name" : `e.g. ${p.defaults.deep}`}
                  value={custom[t.id] ?? model}
                  onSave={(v) => v && setModel(t.id, v)}
                  label={`Model id for ${named(t.label)}`}
                  testId={`model-${t.id}-other`}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="muted">
        Changes apply at once. Slower models can run out of time on the quick commands (the times above), and then nothing
        appears{own ? "." : `; ${[...new Set([p.defaults.quick, p.defaults.fast])].map((id) => p.models.find((m) => m.id === id)?.label).join(" or ")} suits those best.`}
      </p>
      {!own && (
        <div className="settings-actions">
          <button type="button" onClick={() => void save({ models: defaultModels(p.id) })} data-testid="ai-models-default">
            Use the default models
          </button>
        </div>
      )}
      </>
      )}
    </section>
  );
}

/** The website: a word its owner gives out, which lets the AI run on their key, up to a limit. */
function CodeWord({ shared, ownKey, claude, onChange }: { shared: NonNullable<AiSettings["shared"]>; ownKey: boolean; claude: boolean; onChange: (on: boolean) => Promise<void> }) {
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const say = async (w: string | null) => {
    setBusy(true);
    const r = await sayWord(w);
    if (r.ok) {
      setWord("");
      await onChange(w !== null);
    }
    setError(r.ok ? null : r.error);
    setBusy(false);
  };
  const used = Math.min(100, Math.round((1 - shared.left) * 100));
  return (
    <div className="code-word" data-testid="code-word" data-on={shared.on}>
      <h3 className="ai-models-title">Code word</h3>
      {shared.on ? (
        <>
          <p>
            Your code word is on: the AI works without a key of your own.{" "}
            {ownKey ? "While you have a key saved, that one is used instead." : !claude ? "It opens Claude only, so pick Anthropic above to use it." : null}
          </p>
          <div className="account-room">
            <div className="update-bar" role="meter" aria-label="This month's share used" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${Math.max(1, used)}%` }} />
            </div>
            <span className="muted">{used >= 100 ? "This month's share is used up. It starts again on the 1st." : `${used}% of this month's share used`}</span>
            <button type="button" className="link-btn" disabled={busy} onClick={() => void say(null)} data-testid="code-word-off">
              Stop using it
            </button>
          </div>
        </>
      ) : (
        <>
          <label htmlFor="code-word">If someone gave you one, type it here</label>
          <div className="ai-key-row">
            <input
              id="code-word"
              value={word}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !word.trim()) return;
                e.preventDefault();
                void say(word);
              }}
              data-testid="code-word-box"
            />
            <button type="button" disabled={busy || !word.trim()} onClick={() => void say(word)} data-testid="code-word-go">
              Use it
            </button>
          </div>
          <p className="muted">It lets you use the AI without a key of your own, up to a limit each month.</p>
        </>
      )}
      {error && (
        <p className="error" role="alert" data-testid="code-word-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Saves when you leave it or press Enter. */
function TextBox({ id, value, placeholder, onSave, testId, className, label }: { id: string; value: string; placeholder: string; onSave: (v: string) => void; testId: string; className?: string; label?: string }) {
  const [v, setV] = useState(value);
  return (
    <input
      id={id}
      className={className}
      value={v}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      aria-label={label}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onSave(v.trim())}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      data-testid={testId}
    />
  );
}
