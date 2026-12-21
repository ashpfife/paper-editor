import type { Front } from "../../shared/front";

/** The heading or title page, above the text. Clicking it opens the paper's format. */
export function PaperFront({ front, onEdit }: { front: Front; onEdit?: () => void }) {
  return (
    <div
      className={`front front-${front.kind}${onEdit ? "" : " still"}`}
      onMouseDown={(e) => onEdit && e.preventDefault()}
      onClick={onEdit}
      title={onEdit ? "Change this in Paper format" : undefined}
      data-testid={onEdit ? "front" : undefined}
    >
      {front.lines.map((l, i) => (
        <p key={i} style={{ marginTop: l.gap ? `calc(${l.gap} * var(--doc-lh) * 1em)` : undefined, fontWeight: l.bold ? 700 : undefined }}>
          {l.text}
        </p>
      ))}
    </div>
  );
}
