// F1: how Inkling works in four lines, then every shortcut, with the keys as
// they are set now (the trigger and command keys can be changed in Settings).

import { getMe, named } from "../lib/me";
import { IS_SITE } from "../lib/account";
import type { Settings } from "../types";
import { ACTIONS, keysFor, MOD, type ActionGroup } from "../lib/actions";
import { useFocusTrap } from "./useFocusTrap";
import { Icon, Mark } from "./Icon";

const GROUPS: ActionGroup[] = ["Writing help", "Your paper", "Format", "Insert", "Get it out", "View", "App"];

export function HelpOverlay({ settings, onTour, onClose }: { settings: Settings; onTour: () => void; onClose: () => void }) {
  const ref = useFocusTrap<HTMLDivElement>(onClose);
  const t = settings.trigger;
  return (
    <div className="overlay-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="overlay help" role="dialog" aria-modal="true" aria-labelledby="help-title" tabIndex={-1} data-testid="help">
        <div className="help-head">
          <Mark size={40} />
          <div>
            <h1 id="help-title">How Inkling works</h1>
            <p className="muted">A hint when you're stuck. The writing stays yours.{" "}
              <button type="button" className="link-btn" onClick={onTour} data-testid="help-tour">
                Let {getMe().name} show you around
              </button>
            </p>
          </div>
        </div>

        <ol className="help-steps">
          <li>
            <span className="step-num">1</span>
            <div>
              <strong>Set it up.</strong> Pick an essay, report, story or freeform piece, and fill in what you have. Plan
              the sections and paragraphs with <kbd>{t}</kbd> <kbd>{settings.keys.plan}</kbd>, or bring in a plan or a
              draft from somewhere else. Everything is optional.
            </div>
          </li>
          <li>
            <span className="step-num">2</span>
            <div>
              <strong>Write.</strong> When you need a word or are stuck, press <kbd>{t}</kbd> then a letter, or use the buttons
              along the top. Inkling offers a few choices; a number picks one. The row below has everything a word
              processor does: fonts, sizes, lists, tables, pictures and links.
            </div>
          </li>
          <li>
            <span className="step-num">3</span>
            <div>
              <strong>Ask.</strong> <kbd>{t}</kbd> <kbd>{settings.keys.chat}</kbd> opens a chat that knows this paper and its sources.
              Say what to change, in the plan, the sources or the page, and it does it. For anything else, such as settings
              or finding a paper, ask {getMe().name} with <kbd>{MOD}</kbd>+<kbd>J</kbd>. Each change is listed with Undo.
            </div>
          </li>
          <li>
            <span className="step-num">4</span>
            <div>
              <strong>Cite as you go.</strong> Press <kbd>{t}</kbd> <kbd>{settings.keys.cite}</kbd> to cite a source or a quote
              from it, in MLA, APA or Chicago. The list of works at the end keeps itself up to date.
            </div>
          </li>
          <li>
            <span className="step-num">5</span>
            <div>
              <strong>Revise and hand it in.</strong> The side panel ticks off the assignment and, under Revise, shows
              what's worth a second look. Red underlines are spelling, blue are grammar and orange are AI proofreading, if you
              turn it on (<kbd>F7</kbd> goes to the next). Then export to Word or PDF.
            </div>
          </li>
        </ol>

        <div className="help-tip">
          <Icon name="command" size={16} />
          <span>
            Can't remember a key? Press <kbd>{MOD}</kbd>+<kbd>/</kbd> and type what you want to do.
          </span>
        </div>

        <div className="help-grid">
          {GROUPS.map((g) => {
            const rows = ACTIONS.filter((a) => a.group === g && keysFor(a.id, settings));
            if (!rows.length) return null;
            return (
              <section key={g}>
                <h2>{g}</h2>
                <dl>
                  {rows.map((a) => (
                    <div key={a.id} className="help-row">
                      <dt>{named(a.label)}</dt>
                      <dd>
                        {keysFor(a.id, settings)
                          .split(" ")
                          .map((k, i) => (
                            <kbd key={i}>{k}</kbd>
                          ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
          <section>
            <h2>In a list of choices</h2>
            <dl>
              <div className="help-row"><dt>Pick one</dt><dd><kbd>1</kbd>–<kbd>5</kbd> or <kbd>Enter</kbd></dd></div>
              <div className="help-row"><dt>Move</dt><dd><kbd>↑</kbd> <kbd>↓</kbd> <kbd>Tab</kbd></dd></div>
              <div className="help-row"><dt>Stronger / weaker</dt><dd><kbd>&gt;</kbd> <kbd>&lt;</kbd></dd></div>
              <div className="help-row"><dt>Close</dt><dd><kbd>Esc</kbd> or keep typing</dd></div>
            </dl>
          </section>
          <section>
            <h2>On the page</h2>
            <dl>
              <div className="help-row"><dt>Indent a paragraph</dt><dd><kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd></dd></div>
              <div className="help-row"><dt>Text size</dt><dd><kbd>{MOD}</kbd>+<kbd>Shift</kbd>+<kbd>&lt;</kbd> <kbd>&gt;</kbd></dd></div>
              <div className="help-row"><dt>Type the trigger itself</dt><dd><kbd>{t}</kbd> <kbd>{t}</kbd></dd></div>
              <div className="help-row"><dt>Margins</dt><dd>drag the edge of the text</dd></div>
            </dl>
          </section>
        </div>

        <div className="overlay-foot">
          <span>
            <kbd>Esc</kbd> close
          </span>
          <span>
            {IS_SITE
              ? "Your papers are in this browser and your account. Only the text the AI needs goes to the AI provider."
              : "Your papers stay on this computer, unless you sign in and choose to put some online. Only the text the AI needs is sent, to the AI provider you picked, with your own key."}
          </span>
        </div>
      </div>
    </div>
  );
}
