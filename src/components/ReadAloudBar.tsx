import { useEffect, useState } from "react";
import { onReadAloud, RATES, readAloudState, setRate, stopReading, togglePause } from "../lib/readAloud";
import { Icon } from "./Icon";

/** Shown while the draft is read aloud. Esc stops it. */
export function ReadAloudBar() {
  const [st, setSt] = useState(readAloudState());
  useEffect(() => onReadAloud(() => setSt(readAloudState())), []);
  useEffect(() => {
    if (!st.on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      stopReading();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [st.on]);
  if (!st.on) return null;
  return (
    <div className="readbar" role="group" aria-label="Reading aloud" data-testid="readbar" onMouseDown={(e) => !(e.target instanceof HTMLSelectElement) && e.preventDefault()}>
      <Icon name="speak" size={16} />
      <span>{st.paused ? "Paused" : "Reading aloud"}</span>
      <button type="button" className="icon-btn" onClick={togglePause} title={st.paused ? "Carry on" : "Pause"} aria-label={st.paused ? "Carry on" : "Pause"}>
        <Icon name={st.paused ? "play" : "pause"} size={16} />
      </button>
      <select value={st.rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Reading speed">
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
      <button type="button" className="icon-btn" onClick={stopReading} title="Stop (Esc)" aria-label="Stop" data-testid="read-stop">
        <Icon name="stop" size={16} />
      </button>
    </div>
  );
}
