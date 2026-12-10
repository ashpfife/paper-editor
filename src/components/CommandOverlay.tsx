import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CommandController } from "../editor/controller";
import { COMMANDS, COMMAND_BY_ID } from "../commands/registry";
import type { Settings } from "../types";

/** The hint, spinner and picker, drawn just under the cursor. */
export function CommandOverlay({ controller, settings }: { controller: CommandController; settings: Settings }) {
  const ui = useSyncExternalStore(controller.subscribe, controller.getUi);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const visible = ui.mode !== "idle" || !!ui.flash;

  useLayoutEffect(() => {
    const view = controller.getView();
    if (!visible || !view) return setPos(null);
    try {
      const c = view.coordsAtPos(view.state.selection.head);
      const width = ref.current?.offsetWidth ?? 280;
      const left = Math.max(8, Math.min(c.left - 6, window.innerWidth - width - 8));
      setPos({ left, top: c.bottom + 6 });
    } catch {
      setPos(null);
    }
  }, [visible, ui, controller]);

  if (!visible) return null;
  const style = pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" as const };

  if (ui.flash && ui.mode === "idle") {
    return (
      <div ref={ref} className="cmd-pop cmd-flash" style={style} role="status">
        {ui.flash}
      </div>
    );
  }

  if (ui.mode === "armed") {
    return (
      <div ref={ref} className="cmd-pop cmd-hint" style={style} role="status" data-testid="hint">
        {COMMANDS.map((c) => (
          <span key={c.id} className="hint-item">
            <kbd>{settings.keys[c.id]}</kbd>
            {c.hint}
          </span>
        ))}
        <span className="hint-item">
          <kbd>{settings.trigger}</kbd>type {settings.trigger}
        </span>
      </div>
    );
  }

  if (ui.mode === "select") {
    const what = ui.command === "antonym" ? "Antonyms" : "Synonyms";
    const how = ui.modifier === ">" ? " (stronger)" : ui.modifier === "<" ? " (weaker)" : "";
    return (
      <div ref={ref} className="cmd-pop cmd-select" style={style} role="status" data-testid="select-hint">
        <strong>
          {what}
          {how}:
        </strong>{" "}
        highlight a word, or a phrase to reword (<kbd>Shift</kbd>+arrows or drag), then <kbd>Enter</kbd>
        <div className="picker-foot">
          Enter with nothing highlighted: the word before the cursor · &gt; stronger · &lt; weaker · Esc cancel
        </div>
      </div>
    );
  }

  if (ui.mode === "pending") {
    const label = ui.phrase ? "rewording" : ui.command ? COMMAND_BY_ID[ui.command].hint : "";
    return (
      <div ref={ref} className="cmd-pop cmd-pending" style={style} role="status" data-testid="spinner">
        <span className="spinner" aria-hidden />
        {label}
        {ui.modifier ? ` ${ui.modifier === ">" ? "stronger" : "weaker"}` : ""}
      </div>
    );
  }

  // picker
  const canIntensity = ui.command && COMMAND_BY_ID[ui.command].takesModifiers;
  return (
    <div
      ref={ref}
      className={`cmd-pop cmd-picker${ui.phrase ? " cmd-phrase" : ""}`}
      style={style}
      role="listbox"
      data-testid="picker"
      data-command={ui.command}
      data-phrase={ui.phrase ? "true" : undefined}
    >
      <ol>
        {ui.items?.map((item, i) => (
          <li key={i} role="option" aria-selected={i === ui.index} className={i === ui.index ? "active" : ""} data-testid="option">
            <span className="num">{i + 1}</span>
            <span className="opt-text">{item.text}</span>
            {item.tag && <span className="opt-tag">{item.tag}</span>}
          </li>
        ))}
      </ol>
      <div className="picker-foot">
        {ui.phrase ? "Rewordings · " : ""}1–{ui.items?.length} pick · Esc close
        {canIntensity ? (ui.phrase ? " · > more forceful · < more measured" : " · > stronger · < weaker") : ""}
      </div>
    </div>
  );
}
