# Inkling

**A hint when you're stuck. The writing stays yours.**

Inkling is a writing app for essays, reports, stories and everything else you'd
write in Word or Google Docs. It has the tools you expect: fonts, sizes, lists, tables, pictures,
links, and spelling and grammar checking. It also has a quiet helper for the
moments you're stuck: a better word, a way to start the next sentence, which
direction to take next. It never writes your sentences for you.

It runs on your own computer, as a desktop app or in your browser. Your papers
stay on your computer. The spelling and grammar check runs on your computer
too. Only the text the AI helper needs is sent to Anthropic (the company behind
Claude), with your own API key. [Privacy](#privacy) says what is sent, and when.

![The Inkling mark: an ink drop with a caret and a spark](public/icon.png)

## What it does

**A full word processor**

- **Fonts and sizes:** 13 fonts (Charter, Georgia, Times New Roman, Arial,
  Calibri, Garamond and more) and any size from 4 to 200 pt, for any text you
  select. `Ctrl+Shift+>` / `<` make selected text bigger or smaller.
- **Styles:** Normal, Title, Heading 1–3 and Quote, plus bold, italic,
  underline, strikethrough, superscript and subscript.
- **Colour:** text colour and highlighter, with a palette or any custom colour.
- **Paragraphs:** align left, centre, right or justify; line spacing; indent;
  first-line indents.
- **Lists:** bulleted, numbered and checklists, nested with Tab and Shift+Tab.
  Typing `- `, `* ` or `1. ` at the start of a line starts one.
- **Insert:** links (`Ctrl+K`), pictures (pick, paste or drop them in, then
  resize by the corners), tables (pick a size, Tab moves between cells, add or
  remove rows and columns), horizontal lines and page breaks (`Ctrl+Enter`).
- **Spelling and grammar:** red underlines for spelling, blue for grammar.
  Click or right-click one for suggestions, *Ignore*, or *Add to dictionary*.
  `F7` jumps to the next one. Choose American, British, Canadian, Australian
  or Indian English in Settings → Spelling & grammar. It runs offline, on your
  computer. Names from your sources, your assignment and your citations aren't
  marked, nor is a name you use more than once.
- **AI proofreading**, if you turn it on (the spelling menu, Settings or
  `Ctrl+/`). Claude reads each paragraph once you finish it and marks in orange
  what the offline check can't see: a wrong word, a slip in tense, a sentence
  that broke. It can suggest fixes, or fix clear mistakes as you write. Every
  fix is marked, with your own words one click away. It leaves quotations and
  your style alone. It also looks up words the spelling check doesn't know and
  adds the real ones (names, terms, foreign words) to your dictionary, so they
  stop being marked. Settings shows which ones it added. A word you take out
  stays out.
- **Find and replace** (`Ctrl+F`, `Ctrl+H`), undo and redo, word count, and
  a focus mode that hides everything but the page.
- **Export** to Word (.docx), PDF, Markdown or plain text. The Word export
  keeps fonts, sizes, colours, highlights, lists, checklists, tables, links,
  pictures, alignment and page breaks. Copying as rich text pastes cleanly
  into Word and Google Docs.

**For any kind of writing**

Pick what you're writing when you start: an **essay**, a **report**, a **story**
or something **freeform**. The boxes, the plan and the AI follow. A story has a
premise and events instead of a thesis and points, scenes and a climax instead
of body paragraphs, and no assignment or citations. Turn any part on or off for
one paper with *Turn parts on or off* in its setup.

**Plan it in sections** (`| l`)

- Write an idea for each paragraph, with notes under it. Add a goal if it helps.
- Group paragraphs under a titled section ("Introduction", "Methods", "The
  storm") with a role. Naming it is often enough: "Methods" picks its own role.
- *Save and add the titles to the page* puts the titles in as headings. The side
  panel then follows the headings, so an extra paragraph in one section doesn't
  shift the plan for the next.
- Start from your points, from a ready-made structure, or from the headings
  already in your draft.

**Everything a class paper needs**

- **Citations** in MLA 9, APA 7 or Chicago author-date. `| t` cites a source, or
  a quote from it with the quotation marks and page. The Works Cited or
  References list builds itself, and everything follows when you change style.
  Sources can also be typed in by hand or pasted as BibTeX or RIS. Inkling
  finds a source's details by reading it, so check them against the source.
- **Paper format:** the MLA heading or an APA or Chicago title page, page
  numbers, and Times New Roman double spaced, in the page, Word and PDF.
- **Revise:** a tab in the side panel that points out long sentences, wordy and
  vague phrases, repeated words, passive voice and paragraphs that need a
  source. It runs on your computer. You make the changes.
- **Outline:** your headings and the first sentence of every paragraph, to
  check the argument and jump around.
- **Read aloud**, with your computer's own voices, a sentence at a time.
- **Earlier versions**, kept as you write. See what changed, word by word, and
  go back to any of them.
- **Open Word, Markdown and text files** (`Ctrl+O`) and carry on writing. The
  file itself isn't changed.

**Planned it with another AI?**

Choose *Bring in a plan* (in the new-paper screen, the paragraph plan, the ⋯
menu or `Ctrl+/`). Copy the prompt it gives you into the chat where you planned
the paper. The AI answers with a small file, `inkling-plan.md`. Drop it into
Inkling (or paste the answer), check what was found, and your thesis, points,
sections and paragraph plans are filled in. The prompt tells the AI to use only what you
planned and not to write any of the paper. Reading the file happens on your
computer. Opening a plan file from Home starts a new paper with it.

**Help when you're stuck** (press `|`, then a letter)

- `| s`: synonyms for a word, or better wordings for a phrase.
- `| o`: three ways to start the next sentence, which you then finish yourself.
- `| n`: three directions for what to say next.
- `| c`: a chat about your paper that answers from your own sources, with quotes.
- `| r`: your sources (PDFs, Word files, text, photos of pages), read in full.
- `| l`: a plan for each section and paragraph.
- `| t`: a citation (see above).

**Easy to find your way around**

- A toolbar and formatting bar for everything, with the shortcut in each tooltip.
- `Ctrl+/` opens the command palette: type what you want to do.
- `F1` opens the guide, which lists every shortcut.
- A home screen that shows each paper as its page: search, duplicate, delete (with undo), and backups.
- Light and dark themes, zoom, adjustable margins, and pop-out windows for the
  chat and side panel.

## Get started

### The desktop app (easiest)

Download the installer for your computer from the
[Releases page](https://github.com/ashpfife/paper-editor/releases/latest):

- **Windows:** `Inkling-Setup-….exe`. Run it. It installs in a few seconds
  and adds Inkling to the Start menu and the desktop. The app isn't signed with
  a paid certificate, so Windows may say it protected your PC: click *More
  info* → *Run anyway*.
- **Mac:** the `.dmg` for your Mac: `arm64` for Apple silicon (M1 and later),
  `x64` for older Intel Macs. Drag Inkling to Applications. The first time,
  right-click it → *Open* → *Open*. If macOS says it is damaged, run
  `xattr -cr /Applications/Inkling.app` in Terminal once.
- **Linux:** the `.AppImage`. Make it executable (`chmod +x`) and run it.

Nothing else is needed (no Node.js). To use the AI helper, add your API key:
click **demo AI · add key** in the bottom bar, paste the key under **AI**, and
press Enter (see [the browser version](#the-browser-version) for how to get a
key). Without a key everything else works, and the helper runs in demo mode
with sample answers.

### Updating: one click

The desktop app checks for a new version when it starts and every few hours.
When there is one, an **Update** button appears in the toolbar. Click it, then
**Update now**: Inkling downloads the new version, closes, installs it and opens
again, with your papers, settings and key all kept. You can also check any time
in Settings → Updates, or from the menu (Help → Check for Updates…; on a Mac,
Inkling → Check for Updates…).

- **Windows** and **Linux** install the new version in place.
- **Mac:** the new version is swapped in when Inkling closes. If the app is
  running from the disk image instead of Applications, the download page
  opens instead.
- **Coming from Paper Editor 0.1.x?** Those versions can't update themselves.
  Install the newest Inkling from the Releases page once (it keeps your papers and
  settings). Every update after that is one click.

### Moving papers between the browser and the app

Each keeps its own papers. In the one that has them, open Settings → **Your
papers** → **Save a backup of all papers**. In the other, use **Restore from a
backup…** and pick that file. Restoring only adds papers: if a paper is already
there, it's kept, unless the backup's copy is newer.

### The browser version

You need two things:

1. **Node.js 22 or newer.** Download the LTS version from
   [nodejs.org](https://nodejs.org) and install it with the default options.
2. **An Anthropic API key**, for the AI helper. Make an account at
   [platform.claude.com](https://platform.claude.com), add some credit, and
   create a key under *Settings → API keys*. You pay Anthropic for what you
   use, usually a few cents a session (see [Cost](#cost)).

Then:

1. **Download this project.** On GitHub, click the green **Code** button, then
   **Download ZIP**, and unzip it somewhere you'll find it again. Or use
   `git clone`.
2. **Start it.**
   - **Windows:** double-click **`Start Inkling.bat`**. If Windows says it
     protected your PC, click *More info* → *Run anyway*.
   - **Mac:** double-click **`Start Inkling.command`**. If macOS says it can't
     be opened, right-click it → *Open* → *Open*.
   - **Linux:** run `./start.sh` in the folder.

   The first start installs what the app needs and builds it, which takes a
   minute or two. After that it starts in a few seconds. Keep the window that
   opens while you write, and close it to stop. Your browser opens Inkling at
   http://localhost:8787.
3. **Add your API key.** Click **demo AI · add key** in the bottom bar, paste
   the key under **AI**, and press Enter. The key is kept only on your
   computer, in `.paper-editor/settings.json` in your home folder, and is sent
   only to Anthropic.

To update the browser version, download it again and start it the same way.

## Privacy

- Your papers are saved on your computer: in the app's own storage, or in the
  browser's storage for the browser version.
- The spelling and grammar check ([Harper](https://writewithharper.com)) runs
  entirely on your computer.
- AI proofreading is off until you turn it on. While it's on, each paragraph is
  sent to Anthropic once you finish it, and again if you change it. So is each
  word the spelling check doesn't know, once, with a few of the words around it
  (these can come from a quotation). The answers are kept on your computer.
- Revise, versions, citations and plan files are worked out on your computer.
  Read aloud uses only voices installed on it.
- The AI helper sends only what each request needs (for example, the
  paragraph you're in, your thesis, and your sources) to Anthropic, using
  your own key. That happens when you ask for help, when you add an assignment
  or a source, and, if the paper has an assignment or points, after a new
  paragraph, to tick off what the draft covers.
- The desktop app checks GitHub for new versions. That sends no data about you
  or your writing.

## Shortcuts

`Ctrl` is `⌘` on a Mac. Press `F1` in the app for the full list. The writing
helper's trigger and letters can be changed in Settings → Keys.

| Keys | Does |
| --- | --- |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | Bold / italic / underline |
| `Ctrl+Shift+S` | Strikethrough |
| `Ctrl+.` | Superscript |
| `Ctrl+Shift+>` / `Ctrl+Shift+<` | Bigger / smaller text (the selection, or the whole page when nothing is selected) |
| `Ctrl+\` | Clear formatting |
| `Ctrl+Shift+8` / `7` / `9` | Bulleted / numbered list / checklist |
| `Tab` / `Shift+Tab` | Indent / outdent (in a list, nest; in a table, next / previous cell) |
| `Ctrl+Shift+L` / `E` / `R` / `J` | Align left / centre / right / justify |
| `Ctrl+Shift+B` | Quote |
| `Ctrl+K` | Insert or edit a link (`Ctrl+click` opens one) |
| `Ctrl+Enter` | Page break |
| `F7` | Next spelling or grammar issue |
| `Ctrl+F` / `Ctrl+H` (`⌘+⌥+F` on a Mac) | Find / find and replace |
| `Ctrl+/` | Command palette |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `F1` | The guide |
| `\|` then a letter | The writing helper (see below) |

### The writing helper

Press the trigger (`|` by default), then a letter. A hint at the cursor lists them.

| Keys | Does |
| --- | --- |
| `\| s` / `\| s >` / `\| s <` | Synonyms / stronger / weaker. For a highlighted phrase (2–40 words), better wordings instead |
| `\| a` | Antonyms (`>` and `<` work too) |
| `\| n` | What next: three directions. Nothing is inserted |
| `\| o` | Three sentence openers (4–8 words). A number inserts one; you finish the sentence |
| `\| c` | Chat about your paper, on the left (Esc goes back to writing) |
| `\| r` | Sources: the sources folder, add files, paste text, see each source's points |
| `\| l` | The plan: titled sections, and an idea and notes for each paragraph |
| `\| t` or `Ctrl+Alt+C` | Cite a source or a quote |
| `Ctrl+O` | Open a Word, Markdown or text file |
| `\| p` | Show or hide the side panel |
| `\| d` | Your papers |
| `\| e` | Edit the setup (assignment, thesis, points, sources folder) |
| `\| ,` | Settings |
| `\| \|` | Type a `\|` |

In the picker: `1`–`5` accept, the arrow keys and Tab move, Enter accepts, and
Esc closes. Any other key closes it and is typed. One `Ctrl+Z` undoes a
replacement.

## Sources

Give each paper the reading it draws on, so the helper works from what your
sources actually say.

- **A folder (easiest).** A new paper's setup offers a folder for its
  sources. Drop PDFs, Word files (.docx), text, Markdown or images in it.
  Inkling checks the folder every 3 seconds and reads new or changed files.
- **Pick or paste.** `| r` → "Add files" or "Paste text".

Each source is read in full once (up to about 250,000 characters). Up to 30
passages are kept, each with a quote checked word for word against the source,
with page numbers for PDFs. The 8 that best fit your thesis and points are
shown in the side panel. Change the thesis and the 8 are picked again from the
kept passages, without reading the source again.

Photos of pages and scanned PDFs are read from the picture. They're marked
"read from a picture": check a quote against the page before you cite it.

## Cost

Help with a word or a sentence opener costs a fraction of a cent. Reading a
typical article costs well under $0.05; a very long source about $0.15–0.25,
once. A chat message with a few articles costs a cent or two. The spelling and
grammar check is free and offline. AI proofreading, if you turn it on, makes a
small request for every paragraph or so.

## Settings → AI: a model for each task

Each job the helper does can use its own model. By default, synonyms use
**Claude Haiku 5.5** (quick, with a 2-second limit), and everything that needs
judgment uses **Claude Sonnet 5.5**. You can choose Haiku, Sonnet, Opus or
Fable for any task. Bigger models cost more and are slower, and on the quick
commands a slow model can run out of time. "Check key and models" tests your
choices for free.

## For developers

```bash
npm install
npm run dev       # Vite on http://localhost:5173 with hot reload, API server on 8787
```

The API key can also come from `.env` (copy `.env.example`). `npm start` is the
one-port production run that the start files use. `AI_MODE=mock` forces demo
mode.

**The desktop app** (Electron, `electron/main.mjs`) runs the same server inside
the app, on `127.0.0.1:47615`.

```bash
npm run electron         # build, then run the app from this folder
```

```bash
npm run dist:win         # the Windows installer, into release/ (dist:mac and dist:linux too)
```

**Publishing a release.** Bump `version` in `package.json` and push a tag to
match (`git tag v0.2.1 && git push --tags`). `.github/workflows/release.yml`
builds all three installers and the update files (`latest.yml`,
`latest-linux.yml`, the Mac `.zip`s), and attaches them to a GitHub release.
Installed copies then offer the update.

### Tests

```bash
npm test            # Vitest: unit tests, including formatting and the Word, Markdown and text exports
npm run typecheck
npm run test:e2e    # Playwright: the app in a browser, and the desktop app
```

The e2e tests start their own API server in demo mode. They use your installed
Microsoft Edge; set `PW_CHANNEL=chrome` for Chrome, or `PW_EXECUTABLE` for any
Chromium. `tests/e2e/electron.spec.ts` starts the desktop app (after
`npm run electron:build`).

### Layout

- `src/editor/formatting.ts`: fonts, sizes, colours, alignment, lists, tables,
  pictures, links and page breaks (TipTap extensions and commands).
- `src/editor/check.ts`, `src/lib/checker.ts`, `src/lib/checkWorker.ts`: the
  spelling and grammar check (Harper, in a worker) and its underlines.
- `src/components/`: the toolbar, formatting bar, palette, guide, popups,
  home screen, settings, side panel and chat.
- `src/lib/actions.ts`: every command, with its label, icon and keys. The
  toolbar, palette, guide and desktop menus all use it.
- `src/lib/exporters.ts`: Word, PDF, Markdown and plain text.
- `src/commands/`, `src/editor/controller.ts`: the `|` writing helper.
- `server/`: the API server (Hono). `prompts.ts` holds every prompt;
  `mock.ts` is demo mode.
- `electron/`: the desktop app. `updater.mjs` handles one-click updates.
- `BRAND.md`: the brand and design guide.
