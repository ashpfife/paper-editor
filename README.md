# Paper Editor

A keyboard-first writing editor for class papers. You write the paper; the
editor helps when you need a word or are stuck on what to say next. It never
inserts a full sentence.

It runs on your own computer, as a desktop app or in your browser. Your papers
stay on your computer. The text the AI needs is sent to Anthropic
(the company behind Claude), using your own API key.

## Get started

### The desktop app (easiest)

Download the installer for your computer from the
[Releases page](https://github.com/ashpfife/paper-editor/releases/latest):

- **Windows:** `Paper-Editor-Setup-….exe`. Run it; it installs in a few
  seconds and adds Paper Editor to the Start menu and the desktop. The app
  isn't signed with a paid certificate, so Windows may say it protected your
  PC: click *More info* → *Run anyway*.
- **Mac:** the `.dmg` for your Mac (`arm64` for Apple silicon, M1 and later;
  `x64` for older Intel Macs). Drag Paper Editor to Applications. The first
  time, right-click it → *Open* → *Open*. If macOS says it is damaged, run
  `xattr -cr "/Applications/Paper Editor.app"` in Terminal once.
- **Linux:** the `.AppImage`. Make it executable (`chmod +x`) and run it.

Nothing else is needed (no Node.js). Then add your API key: click **demo AI ·
add key** in the bottom bar, paste the key under **AI** and press Enter (see
below for getting a key). The desktop app and the browser version share the
key and AI settings.

**Moving papers between the browser version and the app.** Each keeps its own
papers. In the one that has them, open Settings (`|` then `,`) → **Your
papers** → **Save a backup of all papers**. In the other, **Restore from a
backup…** and pick that file. Restoring only adds: a paper already there is
kept unless the backup's copy is newer. A backup now and then is a good idea
anyway.

The desktop app opens on a home screen listing your papers (with word counts
and when each was last edited): pick one with the arrow keys and Enter, or
click it, or start a new paper. It also has **Restore from a backup…**, for
bringing papers in on first use.

In the desktop app, chat and side panel pop-outs are ordinary windows, and the
ones you had popped out open again, where you left them, next time. Right-click
a misspelled word for suggestions.

### The browser version

You need two things:

1. **Node.js 22 or newer.** Download the LTS version from
   [nodejs.org](https://nodejs.org) and install it with the default options.
2. **An Anthropic API key** (for the AI). Make an account at
   [platform.claude.com](https://platform.claude.com), add some credit, and
   create a key under *Settings → API keys*. You pay Anthropic for what you
   use, usually a few cents a session (see [Cost](#sources)). Without a key the
   app still runs, in **demo mode** with canned sample answers.

Then:

1. **Download this project.** On GitHub, click the green **Code** button, then
   **Download ZIP**, and unzip it somewhere you'll find it again (for example
   Documents). Or, if you use git: `git clone` it.
2. **Start it.**
   - **Windows:** double-click **`Start Paper Editor.bat`**. If Windows says it
     protected your PC, click *More info* → *Run anyway*.
   - **Mac:** double-click **`Start Paper Editor.command`**. If macOS says it
     can't be opened, right-click it → *Open* → *Open*. (Or open Terminal in
     the folder and run `npm start`.)
   - **Linux:** run `./start.sh` (or `npm start`) in the folder.

   The first start installs what the app needs and builds it, which takes a
   minute or two. After that it starts in a few seconds. A window stays open
   while the app runs: **keep it open while you write**, and close it to stop.
   Your browser opens the app at http://localhost:8787.
3. **Add your API key.** Click **demo AI · add key** in the bottom bar (or
   press `|` then `,` for Settings), paste the key under **AI** and press
   Enter. It is checked with Anthropic straight away. The key is kept only on
   your computer, in `.paper-editor/settings.json` in your home folder, and
   sent only to Anthropic.

To update to a newer version, download it again and start it the same way:
your key, settings and papers are kept (papers live in the browser, so use the
same browser).

### Settings → AI: the model for each task

Each job the AI does can use its own model: synonyms and antonyms, rewording a
phrase, openers, what next, requirement checking, reading the assignment,
reading sources, and chat. The defaults are **Claude Haiku 5.5** for synonyms
(a quick word lookup with a 2-second limit) and **Claude Sonnet 5.5** for
everything that needs judgment. You can pick Haiku, Sonnet, Opus or Fable for
any task, or type any other model id. Bigger models cost more and are slower;
on the quick commands (synonyms 2 s, openers 3 s, next 4 s, rewording 6 s) a
slow model can run out of time, and then nothing appears. "Check key and
models" tests the key and every chosen model (free; no tokens used).

### For developers

```powershell
npm install
npm run dev       # Vite on http://localhost:5173 with hot reload, API server on 8787
```

The API key can also come from `.env` (copy `.env.example`); a key saved in
Settings takes its place. `npm start` is the one-port production run the start
files use (`scripts/start.mjs`): it installs, builds when the code changed,
then serves the built app and the API together. `PORT=…` picks another port;
`AI_MODE=mock` forces demo mode; `PAPER_EDITOR_CONFIG=…` moves the settings file.

**The desktop app** (Electron, `electron/main.mjs`) runs the same server inside
the app on `127.0.0.1:47615` and shows the built client from it.

```powershell
npm run electron         # build, then run the app from this folder
npm run dist:win         # build the Windows installer into release/ (dist:mac, dist:linux too)
```

`scripts/build-electron.mjs` builds the client and bundles the server into
`electron-dist/server.mjs`, so the packaged app needs no `node_modules`. To
publish a release, bump the version and push the tag (`npm version patch` then
`git push --follow-tags`): `.github/workflows/release.yml` builds all three
installers and attaches them to a GitHub release. `scripts/make-icon.mjs`
redraws `build/icon.png`.

## Sources

Give each paper the reading it draws on, so next, openers and the side panel
work from what your sources actually say rather than from the thesis alone.

- **Folder (easiest).** A new paper's setup offers a folder such as
  `Documents\Paper Editor Sources\Paper 2026-12-07 1430` (change it to any
  full path). Drop PDFs, Word (.docx), text, Markdown or images (PNG, JPG,
  WebP, GIF) in it. The app
  checks the folder every 3 seconds: new files are read, changed files are read
  again, and files you take out leave the list. `T r` → top row opens the
  folder in Explorer (or gives an older paper a folder).
- **Pick or paste.** `T r` → "Add files" or "Paste text"; setup also has an
  "Add source files…" button.

Each source is read in full once (up to about 250,000 characters). That
reading keeps up to 30 of its passages, each with a quote that is checked word
for word against the source and its page for PDFs. From those, the 8 that best
fit your thesis and points are picked: you get a summary and up to 8 points,
each marked with which of your points it supports or whether it challenges your
thesis. Change the thesis or points and the 8 are picked again from the kept
passages; the source itself is not read again (only if its file changes).

**Pictures.** Photos or screenshots of pages, slides, charts and tables, and
scanned PDFs (no text in them), are read by Sonnet from the picture itself.
Images are scaled down to 1568 px on the longest side first. Scanned PDFs can
be up to 100 pages and 20 MB; split bigger ones. There's no text to check the
quotes against, so these readings are marked "read from a picture": check a
quote against the page before you cite it. iPhone HEIC photos need exporting
as JPG. Old `.doc` files need saving as `.docx`.

**Cost.** Sonnet 5.5 costs $2 per million input tokens and $10 per million
output. A long source (250,000 characters, about 60,000–80,000 tokens) costs
roughly $0.15–0.25 per reading; a typical article well under $0.05. A photo is
about 1,500 tokens (under $0.01); a 20-page scanned PDF about $0.10. Changing
the thesis or points only re-picks from the kept passages: a few thousand
tokens per source, about a cent, however long the source is. Folder sync itself
makes no model calls.

## Chat

`T c` opens a chat on the left. Each message sends Sonnet 5.5 your assignment,
thesis, points, requirements, the draft as it is now, and every source in full
(images and scanned PDFs as pictures; up to about 200,000 tokens of sources, past
which the rest go as their key points). It answers from your sources with
citations and exact quotes, gives feedback on the draft and argument, and says
when your sources don't cover something. It writes example sentences when you
ask (topic sentences, ways into a quote, transitions, a sharper version of one
of yours), with figures cited from your sources, but not whole paragraphs or
the essay.

Each paper keeps its own chat. The sources are cached between messages, so a
follow-up costs about a tenth as much for them as the first message (the cache
lasts 5 minutes between messages). With a few articles a message costs a cent
or two; with a stack of long sources, the first message can be $0.20–0.40.

## Commands

Press the trigger (default `|`), then a letter. A hint at the cursor lists them.

| Keys | Does |
| --- | --- |
| `T s` / `T s >` / `T s <` | Synonyms / stronger / weaker. A highlighted phrase (two words or more, up to 40) gets rewordings instead: the same job in the sentence, cleaner or a better fit for your thesis and the paragraph's plan, from Sonnet in about 1–2 s (`>` more forceful, `<` more measured). Then highlight the words (Shift+arrows, then Enter; or drag or double-click with the mouse, which runs at once). Enter with nothing highlighted uses the word before the cursor or a `[bracketed phrase]`. Text already highlighted before `T s` is used straight away. Esc cancels |
| `T a` | Antonyms, the same way (`>` and `<` work too) |
| `T n` | What next: three directions. A number sets the active direction (shown in the status bar; nothing is inserted) |
| `T o` | Three sentence openers (4–8 words). A number inserts one; you finish the sentence |
| `T p` | Show or hide the side panel |
| `T d` | Document list (arrow keys, Enter; "New document" at the top) |
| `T r` | Sources: the folder, add files, paste text, open one to see its points (Delete twice removes) |
| `T l` | Paragraph plan: for each paragraph, a type (Introduction, Body, Background, Counterargument, Rebuttal, Transition, Conclusion, Other), its Idea, its Goal, and a large Info box (evidence, quotes, figures, notes). Tab moves, Shift+Tab from Idea reaches the type, Alt+Enter adds a paragraph, Alt+↑/↓ moves one, Esc saves. The side panel shows the plan for the paragraph your cursor is in; next, openers and the chat follow it |
| `T c` | Chat about your paper, on the left. Enter sends, Shift+Enter new line, Esc back to writing (twice hides it), Ctrl+L new chat, Ctrl+. stops a reply |
| `T e` | Edit setup (assignment, thesis, points, sources folder) |
| `T ,` | Settings: your API key and the model for each task, remap keys, page options, copy as rich text, download Markdown, export the usage log |
| `T T` | Type one literal trigger character |

In the picker: `1`–`5` accept, arrows / Tab move, Enter accepts, Esc closes,
and any other key closes it and is typed. Typing while a request is pending
cancels it. One Ctrl+Z undoes a replacement.

## Page view

| Keys | Does |
| --- | --- |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` (or Ctrl+wheel) | Zoom the page, 50%–200%: text and page width together. Also the `− 100% +` buttons in the status bar (click the number for 100%) |
| `Ctrl+Shift+>` / `Ctrl+Shift+<` | Text size, 13–32 px, keeping the page width (more or fewer words per line). Also the `A 19px A` buttons (click the number to reset) |
| `Tab` / `Shift+Tab` | Indent the paragraph the cursor is in (or every paragraph you've highlighted): first Tab indents the first line, more Tabs move the whole paragraph in (up to 4 steps). Shift+Tab takes it back out; Ctrl+Z undoes one step |
| Drag the left or right edge of the text | Change the page's margins: both sides move together, so the text stays centred (320–1600 px of text). A faint line shows the edge when you point at it; double-click it to reset. Also Settings → Page → Page width |
| Scrolling | No scroll bars in the way: a thin, see-through, frosted bar appears only while you scroll, then fades. Point at the right edge of anything that scrolls to bring it up and drag it |
| **Pop out ⧉** (top of the chat or side panel) | Opens it in its own window: put it anywhere, on another monitor, at any size. It stays live (the panel follows your cursor, replies stream in), and `T c` brings the chat window forward with the cursor in it. **Dock** or closing that window puts it back beside the page. Each window opens where you last left it. If nothing opens, allow pop-ups for the app's address in your browser |
| Drag the edge of the chat or side panel | Make it wider or narrower (the page always keeps about 340 px). Or Tab to the edge and use ←/→ (Shift for bigger steps); double-click or Enter puts it back |

Settings (`T ,`) → Page has "Indent the first line of every paragraph" (as
most papers want) and a button that resets zoom, text size and widths. Zoom,
text size, widths and that setting are remembered on this computer for every
paper; each paragraph's own indent is saved with the paper, and copying as rich
text carries indents into Word or Google Docs (0.5 inch steps).

## Tests

```powershell
npm test            # Vitest: command parser, target resolver, settings validation
npm run test:e2e    # Playwright: the spec's acceptance script, sources, the sources folder
npm run typecheck
```

The acceptance test uses your installed Microsoft Edge (no browser download)
and starts its own API server in mock mode on port 8790, which it kills for
step 14. Its sources folders go in a temp folder, not your Documents. Set
`PW_CHANNEL=chrome` to use Chrome instead.

`tests/e2e/electron.spec.ts` starts the desktop app itself (after `npm run
electron:build`), in demo mode with its own storage; set
`PAPER_EDITOR_EXE` to a packaged `Paper Editor.exe` to test that instead.

## Layout

- `src/commands/` — the command registry, the key parser (a pure state machine) and the target resolver
- `src/editor/controller.ts` — runs commands inside TipTap/ProseMirror; the trigger never enters the document
- `src/components/` — command popups, side panel, setup, document list, settings
- `src/lib/` — IndexedDB/localStorage storage and the API client (time limits, cancel on typing, synonym cache)
- `src/lib/extract.ts`, `src/lib/useSources.ts` — text from PDF/Word/text files in the browser (images and scanned PDFs kept as pictures); the reading queue and folder sync
- `scripts/bench-sources.ts` — compares the two-stage reading with the older one-request reading (the whole source against each thesis, still at `/api/source`) on real files; needs a key
- `tests/fixtures/` — source files for the tests; `make-fixtures.mjs` and `make-image-fixtures.mjs` regenerate them
- `server/` — Hono server: `llm.ts` (the one provider wrapper), `prompts.ts` (all prompts), `handlers.ts` (no-prose checks, one retry, time limits), `mock.ts` (demo mode), `folders.ts` (the sources-folder routes, answered only for localhost JSON requests)
- `shared/` — request/response types and the length rules, used by both sides
- `electron/main.mjs` — the desktop app: starts the server, the window, pop-out windows, menus, spelling suggestions

## Where this differs from the spec

- **A model per task, not one.** The spec names a single fast model. Each task
  can now use its own (Settings → AI); by default synonyms keep
  Haiku 5.5; the commands that need judgment use Sonnet 5.5, which measured
  about as fast here (next 2.0–2.3 s, openers about 1 s median).
- **Sources** (`T r`, the folder, the panel's picks) are an addition to the spec.
- **No `temperature` for synonyms.** Claude Haiku 5.5 rejects non-default
  sampling values, so the low-temperature rule is replaced by thinking off,
  `effort: "low"` and server-side filtering.
- **Synonyms and openers ask for JSON in the prompt instead of using structured
  outputs.** Measured on Haiku 5.5, structured outputs added about 0.5 s per call
  (median 1.4 s vs 0.94 s). The reply is still checked against the same zod
  schema, and a bad one gets the one retry. Next, coverage and setup keep
  structured outputs: they have 4–8 s and nested schemas.
- **The server opens its API connection at start-up** (a free model lookup), so
  the first command doesn't pay about 0.8 s for connection setup.
- **The synonym request also sends the paragraph**, so words already used there
  can be filtered out in code.
- **`T s >` is logged as one event** (the `>` re-run replaces the first request).
  Utility commands (panel, documents, setup, settings) are logged as `accepted`.
- **Each document remembers its cursor** (`Doc.cursor`), for switching back.
- Copy as rich text and Markdown download live in Settings (no command key in the spec).
