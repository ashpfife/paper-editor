# Inkling: brand and design guide

A short guide to how Inkling looks, sounds and behaves, so that every screen,
message and release feels like one product. The code is the source of truth:
the colour and type tokens live at the top of `src/styles.css`, and the icon
in `build/icon.svg`.

## 1. The idea

**Inkling.** *noun:* a slight hint, a first idea of something.

That's the promise of the app: when you're stuck, it gives you an inkling (a
word, a way in, a direction), and you do the writing. The name also carries
*ink*, which is about writing by hand and owning your words.

- **Tagline:** *A hint when you're stuck. The writing stays yours.*
- **One line:** Inkling is a word processor with a quiet helper for the
  moments you're stuck. It never writes your sentences for you.
- **What we believe:** the writer is the author. Tools should get out of the
  way, explain themselves plainly, and keep your work on your computer.

## 2. The mark

The icon is an **ink drop** with two marks inside it:

| Part | Meaning |
| --- | --- |
| Ink drop (cream) | the writing, which is yours |
| Caret, a rounded upright bar (Spark orange) | the cursor, and the `\|` key that asks for a hint |
| Four-point spark (Spark orange) | the hint, the "inkling" |

It sits on a rounded square tile with an Ink Blue gradient (`#2E4386` →
`#151C3A`), a soft light from the top left, and a soft shadow under the drop.

- **App icon:** `build/icon.svg` (master), `build/icon.png` (1024 px, made by
  `scripts/make-icon.mjs`).
- **Small sizes:** `public/favicon.svg` drops the gradient and glow and keeps
  the drop and caret. Below 24 px, drop the spark.
- **In the app:** the toolbar shows the mark in a small Ink Blue tile next to
  the paper's title.
- **Clear space:** at least a quarter of the tile's width on every side.
- **Don't:** recolour the drop, rotate or stretch the mark, put it on a busy
  photo, add an outline, or set the word "Inkling" inside the tile.

**The wordmark** is "Inkling" in the serif (Charter), regular weight, in Ink
(`#1F1D1A`) or Paper (`#FFFDF8`) on dark. Use title case only: never INKLING,
inkling, or InkLing.

## 3. Colour

Warm paper, blue ink, one orange spark. The surfaces are warm off-whites, not
grey. Blue is for actions and the brand. Orange is kept for the hint: the
helper, highlights of what's new, and the mark. Used sparingly, it means
"here's an idea".

### Core

| Name | Light | Dark | Use |
| --- | --- | --- | --- |
| Ink Blue | `#2F4A8A` | `#93AEEB` | primary actions, links, focus, selection (`--accent`) |
| Deep Ink | `#22326B` | `#B6C8F3` | pressed and hovered actions, the brand tile (`--accent-strong`, `--brand-tile`) |
| Ink Wash | `#E7EDF8` | `#232F4C` | selected rows, pressed toolbar buttons (`--accent-soft`) |
| Spark | `#D4613A` | `#F2936B` | the writing helper, the tip, new things (`--spark`) |
| Spark (logo) | `#E8774B` | `#E8774B` | the caret and spark in the icon only |
| Spark Wash | `#FBE9E1` | `#3A2620` | the tip bar, helper backgrounds (`--spark-soft`) |

### Surfaces and text

| Name | Light | Dark | Use |
| --- | --- | --- | --- |
| Parchment / Night | `#F5F2EB` | `#14161B` | the desk behind the page (`--bg`) |
| Paper | `#FFFDF8` | `#1C1F26` | the page, cards, panels (`--paper`) |
| Raised | `#FFFFFF` | `#23272F` | menus, popovers (`--raised`) |
| Graphite | `#1F1D1A` | `#ECE9E2` | body text (`--ink`) |
| Pencil | `#56524A` | `#B6B1A7` | secondary text (`--ink-2`) |
| Faint | `#8A857B` | `#8A867E` | hints, placeholders (`--ink-3`) |
| Rule | `#E7E1D5` / `#D6CFC1` | `#2B2F38` / `#3A3F4A` | lines, borders (`--line`, `--line-2`) |

### Status

| Name | Light | Dark |
| --- | --- | --- |
| Good | `#3F7A4A` on `#E3F0E4` | `#8CC496` on `#1F3226` |
| Warn | `#9A5B13` on `#F6EAD9` | `#E0B073` on `#3A2F22` |
| Danger | `#B3402E` on `#F8E4DF` | `#F08A78` on `#3B2320` |

**Spelling and grammar underlines** are the conventional colours, because
people already know them: wavy red `#D93025` for spelling and wavy blue
`#2F6FD6` for grammar (lighter in dark mode). AI proofreading is the helper, so
it's wavy Spark. Words it fixed have a Spark Soft background and a dotted Spark
underline, so nothing changes unseen. Words it adds to the dictionary are
announced, and carry a Spark dot in Settings.

**Rules:** text meets WCAG AA contrast on its surface. Never use Spark for
errors (that's Danger) or for ordinary buttons (that's Ink Blue). Dark mode
is not inverted: it's a separate, warm-tinted palette, and the page stays
easy on the eyes.

## 4. Type

| Role | Font | Notes |
| --- | --- | --- |
| The page, titles, the wordmark | **Charter** → Iowan Old Style → Palatino → Georgia (`--serif`) | a book face: calm, readable at length |
| Interface | the system sans: Segoe UI Variable, SF Pro, system-ui (`--sans`) | feels native on every computer |
| Keys and code | Cascadia Mono, SF Mono, Consolas (`--mono`) | only for shortcuts (`<kbd>`) and paths |

- The page's normal text is Charter at 1.65 line height. It's called 12 pt,
  shown larger on screen (19 px by default, adjustable), and printed and
  exported at 12 pt. Writers can choose 13 fonts and any size, but the
  interface itself never changes font.
- Interface sizes: 15 px base, 13 px in toolbars and menus, 12 px small text,
  and 11 px labels in capitals with letter spacing. Headings in overlays use
  the serif.
- Use sentence case everywhere: "Save a backup", not "Save A Backup". The
  desktop menus are the exception, which follow each platform's title case.

## 5. Shape, space and motion

- **Corners:** 6 px (buttons, inputs), 9 px (cards, menus), 14 px (dialogs),
  and about 23% of the size for the app tile.
- **Spacing:** a 4 px grid. Toolbar buttons are 28 px square; groups are
  separated by a thin rule.
- **Shadows:** soft and warm (Graphite-tinted, never pure black): `--shadow-sm`
  for cards, `--shadow` for menus and dialogs, `--sheet-shadow` for the page.
- **Motion:** short and quiet, 120–200 ms with `--ease`. Nothing bounces.
  Everything respects *reduce motion*.

## 6. Components

- **Toolbar:** the mark, the paper's title and save state; the helper buttons
  (in Spark); then view, export and panel buttons. Icons first, labels when
  there's room.
- **Formatting bar:** the familiar word-processor order: undo, then style,
  font and size, then bold, italic, underline, colour and highlight, then
  insert, then paragraph and lists, then more. Spelling and grammar sits at
  the far right with its count. On narrower windows the least-used buttons
  move into **More**. It never wraps onto two rows at normal sizes.
- **Side panel:** three tabs (Guide, Outline, Revise) with an Ink Blue
  underline. "Next up" is the one card, because it's the one thing to do. A
  part with nothing in it isn't shown; one short list, "When you're ready",
  offers what could be added.
- **Kinds of writing:** four cards at the top of setup. A kind renames and
  hides parts; it never removes what the writer has written. New features say
  which kinds they suit, and use that kind's words (a story has a premise, not
  a thesis).
- **Plan:** the writer's words are the largest thing on it. Roles, tools and
  optional boxes stay quiet until a paragraph is in use.
- **Home:** each paper is a card with the top of its page drawn small. The
  latest one is the wide card at the top.
- **Buttons:** primary is Ink Blue with white text; secondary is a quiet
  outline; destructive actions use Danger and always offer undo.
- **Menus and popovers:** Raised surface, 9 px corners, `--shadow`; a tick
  for the current choice; shortcuts right-aligned in Faint.
- **Toasts:** bottom centre, one line, with an action when one helps ("Undo").
  They go away on their own.
- **Dialogs and overlays:** a serif title, one plain sentence under it, and
  the keys at the bottom. Esc always closes.
- **Focus:** a 2 px Ink Blue ring, always visible when using the keyboard.

## 7. Icons

- 24 px grid, 1.75 px stroke, round caps and joins, no fills (except tiny
  dots). They're drawn to match in `src/components/Icon.tsx`.
- One idea per icon, using conventions people know (a paint bucket for
  highlight, a chain for link, a table grid for table).
- Icons stand beside a label or carry an `aria-label` and a tooltip with the
  shortcut. An icon never stands alone without a name.

## 8. Voice

Inkling talks like a calm, helpful friend sitting next to you: **plain, short
and direct, in the second person.**

| Do | Don't |
| --- | --- |
| "Saved." | "Your document has been successfully saved!" |
| "Couldn't read it. Try saving it as .docx." | "Error 415: unsupported media type." |
| "No spelling or grammar issues." | "Congratulations! Your text is flawless 🎉" |
| "Type a web address, like example.com" | "Invalid URL" |
| "Delete again to remove" | "Are you sure you want to permanently delete this item?" |
| "Update now" | "Proceed with installation" |

- **Say what happened and what to do next.** Errors say what went wrong in
  plain words and how to fix it. They never blame the writer.
- **Short words, short sentences.** Write for someone in a hurry, mid-thought.
- **No hype.** No exclamation marks, no "magic", no "AI-powered".
- **Never claim authorship.** The helper "suggests", "offers" and "points
  out". It doesn't "write" or "improve your essay". We never put a full
  sentence into the writer's paper.
- **Name things the same way everywhere.** Paper (not document or file),
  sources, the side panel, the writing helper, Settings, Home.
- **Shortcuts are written** `Ctrl+K`, `Ctrl+Shift+>` (`⌘` on a Mac) and shown
  as `<kbd>` keys in the interface.

## 9. Quick checklist for anything new

1. Uses the tokens in `src/styles.css`, with no new colours.
2. Works in light and dark, and with the keyboard alone.
3. Has a name in the command palette and, if it's common, a shortcut shown
   in its tooltip.
4. Its words pass the voice table above.
5. Keeps the writer the author.
