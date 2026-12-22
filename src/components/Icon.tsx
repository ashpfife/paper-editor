// Inkling's icons: 24 px grid, 1.75 px rounded strokes, no fills (see BRAND.md).
// Drawn here rather than taken from a package, so they match the mark and
// the app needs nothing more to run offline.
import { useId } from "react";

const PATHS = {
  papers: "M4 5.5A1.5 1.5 0 0 1 5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5zM13 5.5A1.5 1.5 0 0 1 14.5 4h4A1.5 1.5 0 0 1 20 5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13 9.5zM4 14.5A1.5 1.5 0 0 1 5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5zM13 14.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5z",
  account: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0",
  undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  redo: "m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M10 5h8M6 19h8M14.5 5l-5 14",
  heading: "M6 5v14M18 5v14M6 12h12",
  synonym: "M4 8h13l-3.5-3.5M20 16H7l3.5 3.5",
  next: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
  opener: "M6 18h12M6 13h8M6 8V6.5A1.5 1.5 0 0 1 7.5 5H9M13 8V6.5A1.5 1.5 0 0 1 14.5 5H16",
  plan: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  sources: "M3 5.5A1.5 1.5 0 0 1 4.5 4H9a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5h-5A1.5 1.5 0 0 1 3 16zM21 5.5A1.5 1.5 0 0 0 19.5 4H15a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5h5A1.5 1.5 0 0 0 21 16z",
  chat: "M20 14.5a2.5 2.5 0 0 1-2.5 2.5H8l-4 3.5V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5z",
  setup: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11.25a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5z",
  settings: "M10.3 3.6a1.8 1.8 0 0 1 3.4 0l.3.9a1.8 1.8 0 0 0 2.4 1l.9-.4a1.8 1.8 0 0 1 2.4 2.4l-.4.9a1.8 1.8 0 0 0 1 2.4l.9.3a1.8 1.8 0 0 1 0 3.4l-.9.3a1.8 1.8 0 0 0-1 2.4l.4.9a1.8 1.8 0 0 1-2.4 2.4l-.9-.4a1.8 1.8 0 0 0-2.4 1l-.3.9a1.8 1.8 0 0 1-3.4 0l-.3-.9a1.8 1.8 0 0 0-2.4-1l-.9.4a1.8 1.8 0 0 1-2.4-2.4l.4-.9a1.8 1.8 0 0 0-1-2.4l-.9-.3a1.8 1.8 0 0 1 0-3.4l.9-.3a1.8 1.8 0 0 0 1-2.4l-.4-.9a1.8 1.8 0 0 1 2.4-2.4l.9.4a1.8 1.8 0 0 0 2.4-1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  panel: "M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM15 4v16",
  export: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14",
  find: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.3-2.5 3.8M12 17h.01",
  focus: "M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15",
  spark: "M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z",
  check: "m5 12.5 4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6 6 18",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4L18 7M9 7V4.5h6V7",
  plus: "M12 5v14M5 12h14",
  update: "M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5M12 8v5l3 2",
  download: "M12 3v12M7 10l5 5 5-5M4 20h16",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  file: "M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5zM14 3.5v4h4M9 12h6M9 16h6",
  printer: "M7 9V4h10v5M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14h10v6H7z",
  copy: "M9 9.5A1.5 1.5 0 0 1 10.5 8h8A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 9 18.5zM15 8V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H9",
  chevron: "m6 9 6 6 6-6",
  external: "M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10",
  keyboard: "M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6zM7 10h.01M11 10h.01M15 10h.01M17 14H7",
  command: "M9 6v12M15 6v12M6 9h12M6 15h12",
  back: "m15 18-6-6 6-6",
  replace: "M4 7h11M4 7l3-3M4 7l3 3M20 17H9M20 17l-3-3M20 17l-3 3",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  arrowDown: "M12 5v14M6 13l6 6 6-6",
  caseSensitive: "M3 17l4-10 4 10M4.5 13.5h5M17 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM20 10v7",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8",
  stats: "M5 20V11M12 20V4M19 20v-6",
  underline: "M7 4v7a5 5 0 0 0 10 0V4M5 20h14",
  strike: "M5 12h14M16.5 7.5C16 5.6 14.3 4.5 12 4.5c-2.6 0-4.5 1.4-4.5 3.4 0 1.4.9 2.4 2.6 3M8 16.5c.5 1.9 2.2 3 4.5 3 2.6 0 4.5-1.4 4.5-3.5 0-1-.4-1.8-1.1-2.5",
  textColor: "M6.5 16 12 4l5.5 12M8.5 11.5h7",
  highlight: "m14.5 4 5.5 5.5-8.5 8.5H6v-5.5zM11.5 7l5.5 5.5",
  link: "M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1",
  unlink: "M15.5 11.5l3.5-3.5a3.2 3.2 0 0 0-4.5-4.5L11 7M8.5 12.5 5 16a3.2 3.2 0 0 0 4.5 4.5L13 17M4 4l16 16",
  image: "M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM4 16l4.5-4.5 4 4M13.5 14.5l2-2 4.5 4.5M15.5 8.5h.01",
  table: "M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM4 9.5h16M4 14.5h16M10 9.5V20",
  alignLeft: "M4 6h16M4 10h10M4 14h16M4 18h10",
  alignCenter: "M4 6h16M7 10h10M4 14h16M7 18h10",
  alignRight: "M4 6h16M10 10h10M4 14h16M10 18h10",
  alignJustify: "M4 6h16M4 10h16M4 14h16M4 18h16",
  listBullet: "M10 6h10M10 12h10M10 18h10M5 6h.01M5 12h.01M5 18h.01",
  listNumber: "M10 6h10M10 12h10M10 18h10M4.5 4.5 6 4v4.5M4.5 14.2a1.2 1.2 0 0 1 2.3.5c0 1-2.3 1.6-2.3 3h2.5",
  listCheck: "M11 6h9M11 12h9M11 18h9M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17",
  indent: "M4 5h16M11 10h9M11 14h9M4 19h16M4 9l3 3-3 3",
  outdent: "M4 5h16M11 10h9M11 14h9M4 19h16M7 9l-3 3 3 3",
  quote: "M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5c0 3-1.5 5-4 6M19 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5c0 3-1.5 5-4 6",
  hr: "M4 12h16M8 7h8M8 17h8",
  pageBreak: "M6 4v5h12V4M6 20v-5h12v5M3 12h2M8 12h2M13 12h2M18 12h3",
  clearFormat: "M6 5h12M12 5l-3 14M15 13l5 5M20 13l-5 5",
  superscript: "M4 8l7 11M11 8 4 19M16 6a1.75 1.75 0 0 1 3.5 0c0 1.4-3.5 2-3.5 4h3.5",
  subscript: "M4 5l7 11M11 5 4 16M16 16a1.75 1.75 0 0 1 3.5 0c0 1.4-3.5 2-3.5 4h3.5",
  minus: "M5 12h14",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  spell: "M3.5 15 7 6l3.5 9M4.8 12h4.4M13 15V6h2.6a2.1 2.1 0 0 1 0 4.2H13M13 10.2h3.1a2.4 2.4 0 0 1 0 4.8H13M14 19l2 2 4.5-4.5",
  spacing: "M11 6h9M11 12h9M11 18h9M5 4v16M3 6l2-2 2 2M3 18l2 2 2-2",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  cite: "M8 4H5.5v16H8M16 4h2.5v16H16M10.5 14.5v-1a1.5 1.5 0 0 0-1.5-1.5h0M10.5 9.5H9V12h1.5zM15 14.5v-1a1.5 1.5 0 0 0-1.5-1.5h0M15 9.5h-1.5V12H15z",
  works: "M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM7.5 8h9M10 11h6.5M7.5 14.5h9M10 17h4",
  format: "M7.5 3.5h9A1.5 1.5 0 0 1 18 5v14a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1.5-1.5zM14.5 6.5h.5M9 9.5h3M9 12h3M9 16h6",
  history: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4.5h4.5M12 8v4.5l3 1.8",
  outline: "M4 6h16M8 11h12M8 16h9M4 11v5",
  revise: "M4 6h16M4 11h9M4 16h6M13 18.5l1.2-3.3L19 10.4a1.4 1.4 0 0 1 2 2l-4.7 4.9z",
  speak: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11",
  pause: "M8.5 5.5v13M15.5 5.5v13",
  play: "M7.5 5v14l11-7z",
  stop: "M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6z",
  open: "M3.5 18V6A1.5 1.5 0 0 1 5 4.5h4l2.5 3H18A1.5 1.5 0 0 1 19.5 9v1.5M3.5 18l2.8-6.5A1.5 1.5 0 0 1 7.7 10.5h12.4a1 1 0 0 1 .9 1.4l-2.3 5.7a1.5 1.5 0 0 1-1.4.9H4a.5.5 0 0 1-.5-.5z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The Inkling mark, as in build/icon-small.svg: always blue, whatever ink the writer's own Inky has. */
export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  const id = useId().replace(/\W/g, "");
  return (
    <svg className={`mark${className ? ` ${className}` : ""}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2=".6" y2="1">
          <stop offset="0" stopColor="var(--brand-tile)" />
          <stop offset="1" stopColor="var(--brand-tile-2)" />
        </linearGradient>
        <radialGradient id={`${id}b`} cx=".34" cy=".42" r=".85">
          <stop offset="0" stopColor="var(--inky-hi)" />
          <stop offset=".55" stopColor="var(--inky-mid)" />
          <stop offset="1" stopColor="var(--inky-lo)" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id}t)`} />
      <g transform="translate(31 33.5) scale(.275) translate(-128 -127)">
        <path
          d="M128 220C80 220 50 194 50 156C50 118 80 106 98 80C109 63 112 42 136 34C158 27 176 40 178 60C166 51 152 56 151 70C150 86 166 96 182 114C196 129 206 140 206 158C206 196 176 220 128 220Z"
          fill={`url(#${id}b)`}
        />
        <circle cx="190" cy="66" r="25" fill="var(--inky-light)" />
        <ellipse cx="99" cy="152" rx="24" ry="29" fill="var(--inky-eye)" />
        <ellipse cx="159" cy="152" rx="24" ry="29" fill="var(--inky-eye)" />
        <ellipse cx="103" cy="154" rx="13" ry="16" fill="var(--inky-pupil)" />
        <ellipse cx="163" cy="154" rx="13" ry="16" fill="var(--inky-pupil)" />
      </g>
    </svg>
  );
}

/** The mark and the name, as the app's wordmark. */
export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size * 0.82 }}>
      <Mark size={size} />
      <span className="wordmark-name">Inkling</span>
    </span>
  );
}
