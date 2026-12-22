// Inky shows a new writer around. First most of the setup: the AI's key, its own
// name and looks, the writer's name or account, colors, what they write, and the
// spelling check. Then a few short steps, each with a small drawing of the thing
// it's about. Everything can be skipped. Opens by itself once, the first time Inkling is
// opened; after that from the command palette, the guide or Settings.
// Enter or → goes on, ← goes back, Esc skips.

import { useRef, useState, type ReactNode } from "react";
import type { AccountInfo } from "../../shared/account";
import { CITE_STYLES, type CiteStyle } from "../../shared/cite";
import { MODES, type WritingMode } from "../../shared/modes";
import { validateSettings } from "../commands/registry";
import { IS_SITE, useAccount, useSignIn } from "../lib/account";
import { MOD } from "../lib/actions";
import { useMe } from "../lib/me";
import { AI_CHECKS, type AiCheck } from "../lib/proofreader";
import { DEFAULT_VIEW, DIALECTS, THEMES, type View } from "../lib/view";
import type { Settings } from "../types";
import { AiSettingsSection } from "./AiSettingsSection";
import { InkyLooks } from "./InkySection";
import { PersonName, SignInForm } from "./SignIn";
import { Icon } from "./Icon";
import { Inky, type Mood } from "./Inky";
import { useFocusTrap } from "./useFocusTrap";

const SEEN_KEY = "inkling.toured";
export const tourSeen = () => localStorage.getItem(SEEN_KEY) === "1";

type Step = {
  mood: Mood;
  title: string;
  text: ReactNode;
  picture?: ReactNode;
  /** Something to fill in or pick. */
  form?: ReactNode;
};
type Props = {
  settings: Settings;
  onSettings: (s: Settings) => void;
  view: View;
  onView: (fn: (v: View) => View) => void;
  /** The kind of writing a new paper is, and how it cites. */
  mode: WritingMode;
  onMode: (m: WritingMode) => void;
  style: CiteStyle;
  onStyle: (s: CiteStyle) => void;
  demo: boolean;
  /** What the last button says. */
  last: string;
  onAiChanged: () => void;
  onClose: () => void;
};

function Choice<T extends string>({ label, items, value, onPick, testId }: { label: string; items: { id: T; label: string }[]; value: T; onPick: (v: T) => void; testId: string }) {
  return (
    <div className="tour-choice">
      <span className="field-label">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {items.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === value} className={`seg-item${x.id === value ? " on" : ""}`} onClick={() => onPick(x.id)} data-testid={`${testId}-${x.id}`}>
            {x.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const PAGE: { id: "inkling" | "class"; label: string }[] = [
  { id: "inkling", label: "Easy to read" },
  { id: "class", label: "Class paper: Times, double spaced" },
];

function LookForm({ view, onView }: Pick<Props, "view" | "onView">) {
  return (
    <>
      <Choice label="Colors" items={THEMES} value={view.theme} onPick={(theme) => onView((v) => ({ ...v, theme }))} testId="tour-theme" />
      <Choice
        label="The page"
        items={PAGE}
        value={view.font === "times" && view.spacing === "double" ? "class" : "inkling"}
        onPick={(id) =>
          onView((v) =>
            id === "class"
              ? { ...v, font: "times", spacing: "double", indentAll: true, textSize: 17 }
              : { ...v, font: DEFAULT_VIEW.font, spacing: DEFAULT_VIEW.spacing, indentAll: false, textSize: DEFAULT_VIEW.textSize },
          )
        }
        testId="tour-page"
      />
    </>
  );
}

function KindForm(p: Pick<Props, "mode" | "onMode" | "style" | "onStyle">) {
  const [mode, setMode] = useState(p.mode);
  const [style, setStyle] = useState(p.style);
  return (
    <>
      <Choice
        label="Mostly"
        items={MODES}
        value={mode}
        onPick={(m) => {
          setMode(m);
          p.onMode(m);
        }}
        testId="tour-kind"
      />
      <Choice
        label="Citations"
        items={CITE_STYLES}
        value={style}
        onPick={(s) => {
          setStyle(s);
          p.onStyle(s);
        }}
        testId="tour-style"
      />
    </>
  );
}

function CheckForm({ view, onView }: Pick<Props, "view" | "onView">) {
  return (
    <>
      <div className="settings-pair">
        <div>
          <label htmlFor="tour-dialect">Your English</label>
          <select id="tour-dialect" value={view.dialect} onChange={(e) => onView((v) => ({ ...v, dialect: e.target.value as View["dialect"] }))} data-testid="tour-dialect">
            {DIALECTS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tour-proof">AI proofreading</label>
          <select id="tour-proof" value={view.aiCheck} onChange={(e) => onView((v) => ({ ...v, aiCheck: e.target.value as AiCheck }))} data-testid="tour-proof">
            {AI_CHECKS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="settings-check">
        <input type="checkbox" checked={view.check} onChange={(e) => onView((v) => ({ ...v, check: e.target.checked }))} data-testid="tour-check" />
        Check spelling and grammar as I write
      </label>
    </>
  );
}

function TriggerForm({ settings, onSettings }: Pick<Props, "settings" | "onSettings">) {
  const [key, setKey] = useState(settings.trigger);
  const error = validateSettings({ ...settings, trigger: key });
  return (
    <div className="tour-trigger">
      <label htmlFor="tour-trigger">Rather use another key?</label>
      <input
        id="tour-trigger"
        className="key-input"
        value={key}
        autoComplete="off"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const trigger = [...e.target.value].at(-1) ?? "";
          setKey(trigger);
          if (!validateSettings({ ...settings, trigger })) onSettings({ ...settings, trigger });
        }}
        data-testid="tour-trigger"
      />
      {error ? (
        <span className="error" role="alert">
          {error}
        </span>
      ) : (
        <span className="muted">Any character that isn't a letter or number.</span>
      )}
    </div>
  );
}

function stepsFor(name: string, account: AccountInfo | null | undefined, p: Props, toKey: () => void): Step[] {
  const s = p.settings;
  const you = account?.name;
  const t = <kbd>{s.trigger}</kbd>;
  return [
    // ---- setting up
    {
      mood: "wave",
      title: `Hi${you ? ` ${you}` : ""}, I'm ${name}!`,
      text: `I live here. Let's get you set up, then I'll show you around. First, my brain: the AI needs a key from a provider${IS_SITE ? ", or a code word if someone gave you one" : ""}. No key yet? Add it later, and I'll make do with sample answers.`,
      form: <AiSettingsSection brief focusKey onChanged={p.onAiChanged} />,
    },
    {
      mood: "calm",
      title: "Now me. Go on, dress me up",
      text: "Pick a name, a color of ink and something to wear. I look good in all of it, but I'm open to opinions.",
      form: <InkyLooks />,
    },
    account
      ? {
          mood: "listen",
          title: you ? `Nice to meet you, ${you}` : "And who are you?",
          text: "I like to know who I'm working with. Leave it empty and I'll manage.",
          form: <PersonName name={account.name} />,
        }
      : {
          mood: "listen",
          title: "Have an Inkling account?",
          text: "You don't need one. With one, you can put papers online and open them in any browser. Signing in doesn't upload any of them: you pick which ones go.",
          form: <SignInForm onIn={useSignIn} />,
        },
    {
      mood: "calm",
      title: "Make yourself at home",
      text: "How should things look? I glow in the dark, so either is fine by me.",
      form: <LookForm view={p.view} onView={p.onView} />,
    },
    {
      mood: "write",
      title: "What do you write?",
      text: "New papers start this way. You can still pick something else for any one of them.",
      form: <KindForm mode={p.mode} onMode={p.onMode} style={p.style} onStyle={p.onStyle} />,
    },
    {
      mood: "read",
      title: "Typos happen",
      text: "I underline spelling in red and grammar in blue, right here on your device. AI proofreading catches more, in orange, but it sends each paragraph you finish to your AI provider.",
      form: <CheckForm view={p.view} onView={p.onView} />,
    },
    // ---- looking around
    {
      mood: "idea",
      title: "Setup's done. Now the fun part",
      text: "Start with the assignment. The side panel ticks off what it asks for as you write. You can plan each paragraph first, or bring in a plan you made somewhere else.",
      picture: (
        <ul className="tour-ticks">
          <li className="on">
            <Icon name="check" size={14} /> Take a clear position
          </li>
          <li className="on">
            <Icon name="check" size={14} /> Use three sources
          </li>
          <li>Answer one objection</li>
        </ul>
      ),
    },
    {
      mood: "think",
      title: "Word on the tip of your tongue?",
      text: (
        <>
          Press {t} then a letter, or use the buttons along the top: <kbd>{s.keys.synonym}</kbd> for synonyms, <kbd>{s.keys.opener}</kbd> to start a sentence,{" "}
          <kbd>{s.keys.next}</kbd> for what to say next. A number picks a choice.
        </>
      ),
      picture: (
        <div className="tour-page">
          <p>
            The change was <mark>bad</mark> for new staff.
          </p>
          <ol className="tour-menu">
            <li>
              <kbd>1</kbd> harmful
            </li>
            <li>
              <kbd>2</kbd> costly
            </li>
            <li>
              <kbd>3</kbd> unfair
            </li>
          </ol>
        </div>
      ),
      form: <TriggerForm settings={s} onSettings={p.onSettings} />,
    },
    {
      mood: "write",
      title: "Need a bigger hand?",
      text: (
        <>
          {t} <kbd>{s.keys.chat}</kbd> opens a chat that has read your paper and its sources. Ask a question, or ask for a change. Every change is listed, and each
          one has an Undo.
        </>
      ),
      picture: (
        <div className="tour-chat">
          <p className="tour-said">Make my second paragraph shorter</p>
          <p className="tour-did">
            <Icon name="check" size={14} /> Changed the page in one place <span>Undo</span>
          </p>
        </div>
      ),
    },
    {
      mood: "read",
      title: "Bring me your reading pile",
      text: (
        <>
          Add PDFs, Word files or photos of pages with {t} <kbd>{s.keys.sources}</kbd>. The AI reads them for points and quotes that fit your thesis. {t}{" "}
          <kbd>{s.keys.cite}</kbd> cites one, and the list of works keeps itself up to date.
        </>
      ),
      picture: (
        <div className="tour-page">
          <p>
            “Remote hires took longer to train” <span className="tour-cite">(Chen 12)</span>.
          </p>
        </div>
      ),
    },
    {
      mood: "calm",
      title: "One last look, then hand it in",
      text: (
        <>
          <kbd>F7</kbd> hops to the next underline. Revise, in the side panel, shows what's worth a second look. Then export to Word or PDF and go outside.
        </>
      ),
      picture: (
        <div className="tour-page">
          <p>
            Managers <span className="lint lint-spelling">recieved</span> the report, and <span className="lint lint-grammar">they was</span> surprised.
          </p>
        </div>
      ),
    },
    {
      mood: "done",
      title: `That's it${you ? `, ${you}` : ""}! You're ready`,
      text: (
        <>
          Press <kbd>{MOD}</kbd>+<kbd>J</kbd> or click me for anything outside the page, like settings or a lost paper. <kbd>{MOD}</kbd>+<kbd>/</kbd> finds any
          command.{" "}
          {p.demo && (
            <>
              Until the AI is set up, its answers are only samples.{" "}
              <button type="button" className="link-btn" onClick={toKey} data-testid="tour-key">
                {IS_SITE ? "Add a key or code word" : "Add your AI key"}
              </button>
            </>
          )}
        </>
      ),
    },
  ];
}

export function Tour(p: Props) {
  const { demo, last, onClose } = p;
  const account = useAccount();
  const me = useMe();
  const [at, setAt] = useState(0);
  const next = useRef<HTMLButtonElement>(null);
  const close = () => {
    localStorage.setItem(SEEN_KEY, "1");
    onClose();
  };
  const ref = useFocusTrap<HTMLDivElement>(close, () => next.current);
  const steps = stepsFor(me.name, account, p, () => setAt(0));
  const step = steps[at];
  const end = at === steps.length - 1;
  const go = (to: number) => {
    setAt(Math.max(0, Math.min(steps.length - 1, to)));
    next.current?.focus();
  };
  return (
    <div className="overlay-backdrop tour-backdrop">
      <div
        ref={ref}
        className="overlay tour"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        data-testid="tour"
        data-step={at + 1}
        onKeyDown={(e) => {
          const el = e.target as HTMLElement;
          if (e.key === "Enter" && el.id === "inky-name") {
            e.preventDefault();
            return go(at + 1);
          }
          if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || el.closest("input, select, [role=radiogroup]")) return;
          e.preventDefault();
          go(at + (e.key === "ArrowRight" ? 1 : -1));
        }}
      >
        <div className={`tour-stage${step.form && !step.picture ? " low" : ""}`}>
          <Inky mood={step.mood} size={step.picture ? 116 : step.form ? 124 : 168} />
          {step.picture && (
            <div key={at} className="tour-picture" aria-hidden="true">
              {step.picture}
            </div>
          )}
        </div>
        <div className="tour-words" aria-live="polite">
          <h1 id="tour-title">{step.title}</h1>
          <p id="tour-text">{step.text}</p>
        </div>
        {step.form && <div className="tour-form">{step.form}</div>}
        <div className="tour-foot">
          <button type="button" className="link-btn" onClick={close} data-testid="tour-skip">
            {end ? "Close" : "Skip"}
          </button>
          <span className="tour-dots" role="img" aria-label={`Step ${at + 1} of ${steps.length}`}>
            {steps.map((_, i) => (
              <i key={i} className={i === at ? "on" : ""} />
            ))}
          </span>
          <span className="tour-go">
            {at > 0 && (
              <button type="button" className="btn" onClick={() => go(at - 1)} data-testid="tour-back">
                Back
              </button>
            )}
            <button ref={next} type="button" className="btn btn-primary" onClick={end ? close : () => go(at + 1)} data-testid="tour-next">
              {end ? last : at === 0 && demo ? "Add it later" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
