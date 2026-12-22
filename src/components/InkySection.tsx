import { useState } from "react";
import { DEFAULT_ME, INKS, MAX_NAME, setMe, useMe, WEARS } from "../lib/me";
import { Inky, MOODS, type Mood } from "./Inky";

/** Its name, ink and what it wears. Also in the walkthrough. */
export function InkyLooks() {
  const me = useMe();
  const [name, setName] = useState<string | null>(null);
  return (
    <div className="inky-choices">
      <label htmlFor="inky-name">Name</label>
      <input
        id="inky-name"
        value={name ?? me.name}
        maxLength={MAX_NAME}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          setName(e.target.value);
          if (e.target.value.trim()) setMe({ name: e.target.value });
        }}
        onBlur={() => {
          if (name !== null && !name.trim()) setMe({ name: DEFAULT_ME.name });
          setName(null);
        }}
        data-testid="inky-name"
      />
      <span className="field-label" id="inky-ink-label">
        Ink
      </span>
      <div className="inky-inks" role="radiogroup" aria-labelledby="inky-ink-label">
        {INKS.map((i) => (
          <button key={i.id} type="button" role="radio" aria-checked={me.ink === i.id} className="own inky-ink" data-ink={i.id} title={i.label} aria-label={i.label} onClick={() => setMe({ ink: i.id })} data-testid={`ink-${i.id}`} />
        ))}
      </div>
      <span className="field-label" id="inky-wear-label">
        Wearing
      </span>
      <div className="seg inky-wears" role="radiogroup" aria-labelledby="inky-wear-label">
        {WEARS.map((w) => (
          <button key={w.id} type="button" role="radio" aria-checked={me.wear === w.id} className={`seg-item${me.wear === w.id ? " on" : ""}`} onClick={() => setMe({ wear: w.id })} data-testid={`wear-${w.id}`}>
            {w.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Settings → Inky: its name, ink, what it wears, and whether it moves and shows. */
export function InkySection({ onRequests, onTour }: { onRequests: () => void; onTour: () => void }) {
  const me = useMe();
  const [mood, setMood] = useState<Mood>("calm");
  const changed = (Object.keys(DEFAULT_ME) as (keyof typeof DEFAULT_ME)[]).some((k) => me[k] !== DEFAULT_ME[k]);
  return (
    <section data-section="inky" data-testid="inky-settings">
      <h2>{me.name}</h2>
      <p className="muted">
        Your assistant for everything outside your papers. Ask with <kbd>Ctrl</kbd>+<kbd>J</kbd>. Its name and looks are yours to choose, and
        you can ask it to change them too.{" "}
        <button type="button" className="link-btn" onClick={onTour} data-testid="inky-tour">
          Let {me.name} show you around
        </button>
      </p>
      <div className="inky-studio">
        <div className="inky-stage">
          <Inky mood={mood} size={148} />
          <div className="inky-moods" role="group" aria-label="See it move">
            {MOODS.map((m) => (
              <button key={m.id} type="button" className={`own inky-mood${mood === m.id ? " on" : ""}`} title={m.label} aria-label={m.label} aria-pressed={mood === m.id} onClick={() => setMood(m.id)}>
                <Inky mood={m.id} size={26} still />
              </button>
            ))}
          </div>
        </div>
        <InkyLooks />
      </div>
      <label className="settings-check">
        <input type="checkbox" checked={me.lively} onChange={(e) => setMe({ lively: e.target.checked })} data-testid="inky-lively" />
        Little animations (they also stop when your computer is set to reduce motion)
      </label>
      <label className="settings-check">
        <input type="checkbox" checked={me.shown} onChange={(e) => setMe({ shown: e.target.checked })} data-testid="inky-shown" />
        Show {me.name} on Home and in the bar under the page
      </label>
      <div className="settings-actions">
        <button type="button" onClick={onRequests} data-testid="settings-requests">
          Request a feature
        </button>
        {changed && (
          <button type="button" onClick={() => setMe(DEFAULT_ME)}>
            Back to the original Inky
          </button>
        )}
      </div>
    </section>
  );
}
