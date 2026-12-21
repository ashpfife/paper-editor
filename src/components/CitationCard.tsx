// Under a citation that's selected: its page, whether it names the author, and
// what it stands for in the list of works.

import { useEditorState, type Editor } from "@tiptap/react";
import type { Source } from "../types";
import { missingDetails } from "../../shared/cite";
import { removeCitation, selectedCitation, updateCitation } from "../editor/citations";
import { detailsOf, sourceLabel } from "../lib/works";
import { Anchored } from "./EditorPopups";
import { Icon } from "./Icon";

export function CitationCard({
  editor,
  sources,
  onDetails,
  onAdd,
}: {
  editor: Editor;
  sources: Source[];
  onDetails: (id: string) => void;
  /** Another source in the same brackets. */
  onAdd: (pos: number) => void;
}) {
  const sel = useEditorState({
    editor,
    selector: ({ editor: e }) => selectedCitation(e),
    equalityFn: (a, b) => a?.pos === b?.pos && a?.attrs === b?.attrs,
  });
  if (!sel) return null;
  const { pos, attrs } = sel;
  const set = (patch: Parameters<typeof updateCitation>[2]) => updateCitation(editor.view, pos, patch);
  const first = sources.find((s) => s.id === attrs.items[0]?.id);
  return (
    <Anchored editor={editor} from={pos} to={pos + 1} className="cite-card" testId="cite-card" label="Citation">
      <div
        onKeyDown={(e) => {
          if (e.key !== "Escape" && e.key !== "Enter") return;
          if (e.key === "Enter" && (e.target as HTMLElement).closest("button")) return;
          e.preventDefault();
          e.stopPropagation();
          editor.commands.setTextSelection(pos + 1);
          editor.view.focus();
        }}
      >
        {attrs.items.map((it, i) => {
          const s = sources.find((x) => x.id === it.id);
          const missing = s ? missingDetails(detailsOf(s)) : [];
          return (
            <div className="cite-card-item" key={`${it.id}-${i}`}>
              <div className="cite-card-row">
                <span className="cite-card-name" title={s ? detailsOf(s).title : undefined}>
                  {s ? sourceLabel(s) : "This source was removed"}
                </span>
                <label>
                  Page
                  <input
                    value={it.page}
                    placeholder="none"
                    data-testid="cite-card-page"
                    onChange={(e) => set({ items: attrs.items.map((x, j) => (j === i ? { ...x, page: e.target.value } : x)) })}
                  />
                </label>
                {attrs.items.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Take this source out"
                    aria-label="Take this source out"
                    onClick={() => set({ items: attrs.items.filter((_, j) => j !== i) })}
                  >
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
              {s && missing.length > 0 && (
                <button type="button" className="link-btn cite-card-missing" onClick={() => onDetails(s.id)} data-testid="cite-card-missing">
                  Fill in what's missing: {missing.join(", ")}
                </button>
              )}
            </div>
          );
        })}
        {attrs.items.length === 1 && (
          <label className="cite-named">
            <input
              type="checkbox"
              checked={attrs.authorNamed}
              onChange={(e) => set({ authorNamed: e.target.checked })}
              data-testid="cite-card-named"
            />
            My sentence names the author
          </label>
        )}
        <div className="check-actions">
          <button type="button" className="link-btn" onClick={() => onAdd(pos)} data-testid="cite-card-add">
            Add a source
          </button>
          {first && (
            <button type="button" className="link-btn" onClick={() => onDetails(first.id)} data-testid="cite-card-details">
              Edit details
            </button>
          )}
          <span className="grow" />
          <button type="button" className="link-btn danger" onClick={() => removeCitation(editor.view, pos)} data-testid="cite-card-remove">
            Remove
          </button>
        </div>
      </div>
    </Anchored>
  );
}
