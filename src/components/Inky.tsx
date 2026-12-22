// Inky, drawn: a drop of ink with a lantern on its curl. One drawing, ten moods;
// the movements are in inky.css. It keeps still when the computer asks for less
// motion, or when its animations are off in Settings. Its colors are tokens in
// styles.css, picked by data-ink.

import { useEffect, useId, useRef } from "react";
import { useMe, type Ink, type Wear } from "../lib/me";

export type Mood =
  /** Keeping you company. */
  | "calm"
  /** Saying hello. */
  | "wave"
  /** You're typing to it. */
  | "listen"
  /** Working something out. */
  | "think"
  /** Reading a source or an assignment. */
  | "read"
  /** Answering, or making a change. */
  | "write"
  /** Has something for you. */
  | "idea"
  /** Finished. */
  | "done"
  /** Something went wrong. */
  | "oops"
  /** The AI is off. */
  | "sleep";

export const MOODS: { id: Mood; label: string }[] = [
  { id: "calm", label: "Keeping you company" },
  { id: "wave", label: "Hello" },
  { id: "listen", label: "Listening" },
  { id: "think", label: "Thinking" },
  { id: "read", label: "Reading" },
  { id: "write", label: "Writing" },
  { id: "idea", label: "Has an idea" },
  { id: "done", label: "Done" },
  { id: "oops", label: "Something went wrong" },
  { id: "sleep", label: "AI is off" },
];

const BODY =
  "M128 220C80 220 50 194 50 156C50 118 80 106 98 80C109 63 112 42 136 34C158 27 176 40 178 60C166 51 152 56 151 70C150 86 166 96 182 114C196 129 206 140 206 158C206 196 176 220 128 220Z";
const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x + r * 0.2} ${y - r * 0.2} ${x + r} ${y}Q${x + r * 0.2} ${y + r * 0.2} ${x} ${y + r}Q${x - r * 0.2} ${y + r * 0.2} ${x - r} ${y}Q${x - r * 0.2} ${y - r * 0.2} ${x} ${y - r}Z`;

const MOUTH: Record<Mood, string> = {
  calm: "M119 177q9 10 18 0",
  wave: "M116 175q12 15 24 0",
  listen: "M120 177q8 8 16 0",
  think: "M121 180h13",
  read: "M121 178q7 6 14 0",
  write: "M121 179q7 4 14 -1",
  idea: "M117 174h22q-2 15 -11 15t-11 -15z",
  done: "M115 173h26q-2 18 -13 18t-13 -18z",
  oops: "M119 183q9 -9 18 0",
  sleep: "M124 180q4 5 8 0",
};
const OPEN_MOUTH = new Set<Mood>(["idea", "done"]);

export function Inky({
  mood = "calm",
  size = 64,
  ink,
  wear,
  still,
  className,
}: {
  mood?: Mood;
  size?: number;
  /** A look to try on; the writer's own when left out. */
  ink?: Ink;
  wear?: Wear;
  still?: boolean;
  className?: string;
}) {
  const me = useMe();
  const id = useId().replace(/\W/g, "");
  const ref = useRef<SVGSVGElement>(null);
  const moving = me.lively && !still;
  const on = wear ?? me.wear;

  // A blink now and then, not on a beat.
  useEffect(() => {
    if (!moving || mood === "sleep" || mood === "done" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(
        () => {
          const eyes = ref.current?.querySelector(".inky-eyes");
          eyes?.classList.add("blink");
          t = setTimeout(() => {
            eyes?.classList.remove("blink");
            next();
          }, 140);
        },
        3200 + Math.random() * 4200,
      );
    };
    next();
    return () => clearTimeout(t);
  }, [moving, mood]);

  return (
    <svg
      ref={ref}
      className={`inky${className ? ` ${className}` : ""}`}
      data-mood={mood}
      data-ink={ink ?? me.ink}
      data-still={moving ? undefined : ""}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={`${id}b`} cx=".34" cy=".42" r=".85">
          <stop offset="0" className="inky-hi" />
          <stop offset=".55" className="inky-mid" />
          <stop offset="1" className="inky-lo" />
        </radialGradient>
        <radialGradient id={`${id}g`}>
          <stop offset="0" className="inky-glow-in" />
          <stop offset=".45" className="inky-glow-mid" />
          <stop offset="1" className="inky-glow-out" />
        </radialGradient>
      </defs>
      <ellipse className="inky-shadow" cx="128" cy="228" rx="62" ry="8" />
      <g className="inky-jump">
        <ellipse className="inky-foot" cx="102" cy="218" rx="19" ry="11" />
        <ellipse className="inky-foot" cx="154" cy="218" rx="19" ry="11" />
        <path className="inky-arm inky-arm-l" d="M60 168Q42 176 40 190" />
        <g className="inky-arm-r">
          <path className="inky-arm" d="M196 168Q214 176 216 190" />
          {mood === "write" && (
            <g className="inky-pen">
              <path d="M236 150L204 214" />
              <path className="inky-nib" d="M208 206L201 221L215 210Z" />
            </g>
          )}
        </g>
        <g className="inky-body">
          <path d={BODY} fill={`url(#${id}b)`} />
          <path className="inky-shine" d="M70 138C76 122 88 112 98 100" />
          {on === "beret" && (
            <g className="inky-beret" transform="rotate(-47 88 92)">
              <path d="M44 98C40 74 64 64 90 65C120 66 138 78 133 98Q88 110 44 98Z" />
              <path d="M48 99Q88 111 130 98" className="inky-band" />
              <path d="M88 66q0 -9 5 -12" className="inky-band" />
            </g>
          )}
          <g className="inky-lantern">
            <circle className="inky-glow" cx="180" cy="68" r="44" fill={`url(#${id}g)`} />
            <circle className="inky-light" cx="180" cy="68" r="15" />
            <circle className="inky-glint" cx="175.500" cy="63" r="5" />
          </g>
          {on === "scarf" && (
            <g className="inky-scarf">
              <path d="M60 186Q128 222 197 184" />
              <path d="M168 200Q176 214 170 230" />
            </g>
          )}
          {on === "bow" && <path className="inky-bow" d="M128 205L104 193Q99 205 104 217ZM128 205L152 193Q157 205 152 217ZM121 198h14v14h-14z" />}
          <g className="inky-face">
            {mood === "sleep" || mood === "done" ? (
              <path className="inky-lids" d={mood === "sleep" ? "M88 154q15 13 30 0M138 154q15 13 30 0" : "M88 160q15 -20 30 0M138 160q15 -20 30 0"} />
            ) : (
              <g className="inky-eyes">
                <ellipse className="inky-white" cx="103" cy="154" rx="18" ry="21" />
                <ellipse className="inky-white" cx="153" cy="154" rx="18" ry="21" />
                <g className="inky-pupils">
                  <ellipse className="inky-pupil" cx="103" cy="154" rx="11" ry="12.500" />
                  <ellipse className="inky-pupil" cx="153" cy="154" rx="11" ry="12.500" />
                  <circle className="inky-white" cx="107" cy="149" r="4" />
                  <circle className="inky-white" cx="157" cy="149" r="4" />
                </g>
              </g>
            )}
            <path className={OPEN_MOUTH.has(mood) ? "inky-mouth open" : "inky-mouth"} d={MOUTH[mood]} />
            <ellipse className="inky-cheek" cx="85" cy="175" rx="8.500" ry="5.500" />
            <ellipse className="inky-cheek" cx="171" cy="175" rx="8.500" ry="5.500" />
            {on === "glasses" && <path className="inky-glasses" d="M78 154a25 25 0 1 0 50 0a25 25 0 1 0 -50 0M128 154a25 25 0 1 0 50 0a25 25 0 1 0 -50 0M78 150L58 142M178 150L198 142" />}
          </g>
        </g>
        {mood === "read" && (
          <g className="inky-book">
            <path className="inky-cover" d="M66 196L128 206L190 196V238L128 248L66 238Z" />
            <path className="inky-page" d="M72 194Q102 190 128 203Q154 190 184 194V232Q154 228 128 241Q102 228 72 232Z" />
            <path className="inky-lines" d="M83 204q18 -2 33 5M83 214q18 -2 33 5M140 209q15 -7 33 -5M140 219q15 -7 33 -5" />
            <path className="inky-leaf" d="M128 203Q154 190 184 194V232Q154 228 128 241Z" />
          </g>
        )}
      </g>
      {mood === "write" && <path className="inky-scribble" d="M112 238q7 -9 14 0t14 0t14 0t14 0t14 0t14 0" />}
      {mood === "idea" && (
        <g className="inky-sparks">
          <path d={star(228, 40, 14)} />
          <path d={star(148, 14, 9)} />
          <path d={star(232, 92, 7)} />
        </g>
      )}
      {mood === "done" && (
        <g className="inky-dots">
          <circle cx="40" cy="70" r="7" />
          <circle cx="70" cy="34" r="5" />
          <circle cx="222" cy="112" r="6" />
          <path d={star(226, 34, 12)} />
          <path d={star(30, 122, 9)} />
        </g>
      )}
      {mood === "think" && (
        <g className="inky-puffs">
          <circle cx="206" cy="38" r="5" />
          <circle cx="222" cy="24" r="7" />
          <circle cx="242" cy="12" r="9" />
        </g>
      )}
      {mood === "sleep" && (
        <g className="inky-zs">
          <path d="M204 96h16l-16 18h16" />
          <path d="M224 62h20l-20 22h20" />
        </g>
      )}
      {mood === "oops" && <path className="inky-sweat" d="M52 96C52 88 62 80 62 72C62 80 72 88 72 96A10 10 0 0 1 52 96Z" />}
    </svg>
  );
}

/** Inky with a line beside it, for empty and waiting places. */
export function InkySays({ mood, children, size = 64 }: { mood: Mood; children: React.ReactNode; size?: number }) {
  const me = useMe();
  return (
    <div className="inky-says">
      {me.shown && <Inky mood={mood} size={size} />}
      <div>{children}</div>
    </div>
  );
}
