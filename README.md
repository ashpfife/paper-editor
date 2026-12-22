# Inkling

**A hint when you're stuck. The writing stays yours.**

Inkling is a writing app for essays, reports, stories and everything else you'd
write in Word or Google Docs. It has the tools you expect: fonts, sizes, lists, tables, pictures,
links, and spelling and grammar checking. It also has a quiet helper for the
moments you're stuck: a better word, a way to start the next sentence, which
direction to take next. It writes in your page only when you ask it to, and
anything it changes can be undone.

It runs on your own computer, as a desktop app or in your browser. Your papers
stay on your computer. The spelling and grammar check runs on your computer
too. Only the text the AI helper needs is sent, to the AI provider you pick, with
your own API key. [Privacy](#privacy) says what is sent, and when.

![Inky, an ink drop with eyes and a glowing orange tip](public/icon.png)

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
  `Ctrl+/`). The AI reads each paragraph once you finish it and marks in orange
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
one paper with *Turn parts on or off* in its setup. Settings → *Kinds of writing*
holds your own defaults for each kind: the order of the side panel, which parts
show, the citation style, and a font, spacing and checks of its own.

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

**Started somewhere else?**

- *Bring in your writing*, on the new-paper screen, puts a Word, Markdown or text
  file on the page. The file itself isn't changed.
- *Bring in a plan* (the new-paper screen, the paragraph plan, the ⋯ menu or
  `Ctrl+/`) takes a plan in any form: notes, an outline, a chat with another AI.
  Paste it and choose *Fill in the fields*. The AI sorts it into your thesis,
  points, sections and paragraph plans, in your own words. You check what was
  found before anything is filled in.
- Planned it with another AI? Copy the prompt from the same screen into that
  chat, and it answers with a small file, `inkling-plan.md`, that Inkling reads
  on your computer, with no AI. Opening one from Home starts a paper with it.

**Ask for changes, in the chat** (`| c`)

- Say what you want: "sharpen my thesis", "add a paragraph on cost to the plan",
  "look for more on training in the Chen report", "make it double spaced",
  "write the opening from my plan". Inkling does it, and lists each change under
  its reply with *Undo*. It writes in the page only when you ask, and the page
  from before is kept in Earlier versions.
- A chat belongs to its paper. It reads everything in that paper and nothing in
  the others. Anything else you ask, it hands to Inky.
- The setup, plan and sources screens have a box for the same thing.
- Keep as many chats as you like for each paper. Up to three can be open at once,
  beside each other or each in its own window. Click a chat's title for the list.

**Inky, your assistant** (`Ctrl+J`, `| i`, or click Inky)

- Inky looks after everything around your papers. It changes settings and
  shortcuts ("use dark mode", "use y for synonyms"), finds, opens and starts
  papers, and explains how things work. Each change can be undone.
- It sees a line about each paper: the title, kind, length, dates and headings.
  It never sees what a paper says. (A paper with no heading is named by its first
  words, so Inky sees up to 48 characters of those.) Ask it about the writing and
  it passes the question to that paper's own chat.
- It has a pose and a small animation for each moment: listening, thinking,
  reading, writing, done, stuck and asleep.
- Make it yours in Settings → *Inky*, or by asking: its name, five inks, glasses,
  a beret, a scarf or a bow tie. Turn its animations off there, or hide it.
- The first time you open Inkling, Inky helps you set it up (an AI key, its name
  and looks, your account if you have one, colors, what you write, the spelling
  check) and shows you around. Skip it with `Esc`. To see it again,
  type *Show me around* in `Ctrl+/`.

**Ask for a feature**

- *Request a feature or report a problem* is in `Ctrl+/` and in Inky's menu. Or
  tell Inky, and it writes the request down for you.
- Requests are kept on your computer. *Post on GitHub* opens a filled-in form
  there, which you check and submit yourself. It's public.

**Help when you're stuck** (press `|`, then a letter)

- `| s`: synonyms for a word, or better wordings for a phrase.
- `| o`: three ways to start the next sentence, which you then finish yourself.
- `| n`: three directions for what to say next.
- `| c`: chats about your paper that answer from your own sources, with quotes,
  and can make changes for you (see above).
- `| r`: your sources (PDFs, Word files, text, photos of pages), read in full.
- `| l`: a plan for each section and paragraph.
- `| t`: a citation (see above).

**Easy to find your way around**

- A toolbar and formatting bar for everything, with the shortcut in each tooltip.
- `Ctrl+/` opens the command palette: type what you want to do.
- `F1` opens the guide, which lists every shortcut.
- A home screen with your papers: double-click one to open it. Search, duplicate,
  delete (with undo), settings and backups are there too.
- A side panel you can arrange: drag a heading, or use its menu, to move or hide
  a part.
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
press Enter (see [Choosing an AI](#choosing-an-ai) for how to get a key). Without a key everything else works, and the helper runs in demo mode
with sample answers.

### Updating: one click

The desktop app checks for a new version when it starts and every few hours.
When there is one, a card in the corner asks if you want it. **Update now**
downloads the new version, saves your paper, closes, installs it and opens again,
with your papers, settings and key all kept. **Later** reminds you in an hour,
tomorrow or next week, or skips that version. Closing the card reminds you
tomorrow. The card never takes your cursor, and it waits while a dialog or focus
mode is open. The **Update** button in the toolbar stays unless you skip the
version. You can also check any time in Settings → Updates, or from the menu (Help → Check for Updates…; on a Mac,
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

### The website

[inkling.asherpfeifer.com](https://inkling.asherpfeifer.com) is the same app in
a browser, with an account, so your papers are there on any computer.

- **Make an account** with an email and a password. The email is only for signing
  in; nothing is sent to it. If you add your first name, Inky uses it. You get a **recovery code**, once: save
  it. It's the only way back in if you forget the password.
- **It works without a connection** once it's open. What you write is kept in
  the browser first and sent to your account a few seconds later. If something
  can't be sent, the bar at the bottom says so.
- **Two devices:** a paper that's open on both follows along when you come back
  to the window. If both changed it, the later one stays, and the other is kept
  under Earlier versions as "Changed on two devices".
- **The AI** uses a key of your own, or a **code word** if the site's owner gave
  you one (Settings → AI). A code word has a limit each month.
- **Signing out** takes your papers out of that browser. Each account has room
  for 100 MB.

The desktop app doesn't need an account. If you sign in under Settings →
Account, the papers from your account come to the computer, but the papers on
the computer stay there until you put them online. You choose for each paper,
or for all of them:

- **Only on this computer.** The paper isn't sent anywhere. This is how every paper starts.
- **Online, without full sources.** The paper, its plan, chats and named
  versions go online, and of each source only what the AI took from it: its
  summary, points and quotes. The full text, pictures and scans stay on the
  computer.
- **Online, with everything.** The full sources go too.

You can change it later. Taking a paper off the website removes it there and
from your other devices, and leaves it on the computer. Deleting it on the
website leaves it on the computer too. Chats with Inky aren't sent from the
desktop app. After signing out, the papers stay on the computer. Sources folders
and models on your own computer are only in the desktop app.

### The browser version

You need two things:

1. **Node.js 22 or newer.** Download the LTS version from
   [nodejs.org](https://nodejs.org) and install it with the default options.
2. **An API key**, for the AI helper: see [Choosing an AI](#choosing-an-ai).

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
   only to the provider it's for.

To update the browser version, download it again and start it the same way.

## Privacy

- Your papers are saved on your computer: in the app's own storage, or in the
  browser's storage for the browser version. They go nowhere else unless you
  use the website, or sign in and put papers online.
- **Online papers**, with their sources, chats and named versions, are also
  kept on the website's server (Cloudflare). From the desktop app that's only
  the papers you choose, with or without their full sources. They are not end-to-end encrypted:
  whoever runs the site could read them. Your password never leaves your
  device, only a one-way calculation from it. An AI key you save on the website
  is stored encrypted and never shown again, and what the AI works on passes
  through the site's server on its way to the provider. Deleting the account
  deletes all of it.
- The spelling and grammar check ([Harper](https://writewithharper.com)) runs
  entirely on your computer.
- AI proofreading is off until you turn it on. While it's on, each paragraph is
  sent to your AI provider once you finish it, and again if you change it. So is each
  word the spelling check doesn't know, once, with a few of the words around it
  (these can come from a quotation). The answers are kept on your computer.
- Revise, versions, citations and plan files are worked out on your computer.
  Read aloud uses only voices installed on it.
- The AI helper sends only what each request needs (for example, the
  paragraph you're in, your thesis, and your sources) to the provider you
  picked, using your own key. With a model on your own computer, it stays there. That happens when you ask for help, when you add an assignment
  or a source, when you have a plan sorted into the fields, and, if the paper has
  an assignment or points, after a new paragraph, to tick off what the draft
  covers. A chat message sends that paper's setup, plan, draft and sources, the
  chat so far, and Inkling's settings and shortcuts.
- A message to Inky sends your first name if your account has one, the line about
  each paper described above, Inkling's
  settings and shortcuts, the titles of your feature requests, and the
  conversation so far.
- **Token counts.** Inkling counts the AI tokens each feature uses, and shows you
  them in Settings → Token usage. The desktop app keeps its counts on your
  computer. If you sign in there, it also shares the counts from then on with the
  person who makes Inkling, by month and feature, with your account's name and
  email, to help improve the app. One switch in Token usage turns that off. On
  the website the counts are kept with your account, and the person who runs it
  can see them. None of this includes your writing, your sources or your key.
- Feature requests stay on your computer until you submit one on GitHub.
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
| `Ctrl+J` | Inky |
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
| `\| i` | Inky, for everything outside the paper |
| `\| c` | Chat about this paper, on the left (Esc goes back to writing; in the chat, `Ctrl+L` starts a new one) |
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
once. A chat message with a few articles costs a few cents, and one that makes
changes a little more, since it takes a few steps. The spelling and
grammar check is free and offline. AI proofreading, if you turn it on, makes a
small request for every paragraph or so.

These are rough figures for the default Claude models. Other providers set their
own prices.

## Choosing an AI

Settings → *AI* has the provider, its key and its models. Each provider keeps its
own key and models, so you can switch back and forth.

| Provider | Where to get a key |
| --- | --- |
| Anthropic (Claude), the usual one | [platform.claude.com](https://platform.claude.com/settings/keys) |
| OpenAI (GPT) | [platform.openai.com](https://platform.openai.com/api-keys) |
| Google (Gemini) | [aistudio.google.com](https://aistudio.google.com/apikey) |
| xAI (Grok) | [console.x.ai](https://console.x.ai) |
| Mistral | [console.mistral.ai](https://console.mistral.ai/api-keys) |
| DeepSeek | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| OpenRouter (many models, one key) | [openrouter.ai](https://openrouter.ai/settings/keys) |
| Another one, or a model on this computer | Type its address, such as `http://localhost:11434/v1` for Ollama. It has to speak OpenAI's Chat Completions |

Make an account, add some credit and create a key. You pay the provider for what
you use. A subscription to a chat app, such as ChatGPT Plus or Claude Pro, isn't
an API key.

Each job the helper does can use its own model, from the list or typed in. With
Claude, synonyms use **Claude Haiku 5.5** by default (quick, with a 2-second
limit); help while you write uses **Claude Sonnet 5.5**; and reading sources and
assignments, sorting plans, and the chats use **Claude Sonnet 5.6**. Bigger models
cost more and are slower, and on the quick commands a slow model can run out of
time. *Check key and models* tests your choices.

Scanned PDFs can be read with Claude, OpenAI and OpenRouter. With the others, add
photos of the pages instead.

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

```sh
npm run test:web    # the website: accounts, two devices, the code word, the app signed in
```

### The website

The same code, on a Cloudflare Worker (`web/`, `wrangler.jsonc`) with D1 for
accounts and papers, and R2 for large sources.

```sh
npm run web:dev     # the whole site on http://localhost:8788, with its own accounts
npm run web:deploy  # build it and put it online
```

- **The code word:** it works once both secrets are set. Each command asks for
  the value, and goes live at once. To change the word, set it again: everyone
  using the old one stops.

  ```sh
  npx wrangler secret put CODE_WORD
  npx wrangler secret put SHARED_ANTHROPIC_KEY
  ```

- **What the shared key may spend** is in `wrangler.jsonc`:
  `SHARED_MONTHLY_EACH` ($2 a person) and `SHARED_MONTHLY_ALL` ($20 in all).
  Set a limit on the key itself too, in the Claude Console.
- **Everyone's token usage**, by account and feature, is in Settings → Token
  usage on the website, for an account marked as the owner's. Make your account
  first, then mark it, with your own email in place of this one:

  ```sh
  npx wrangler d1 execute inkling --remote --command "UPDATE users SET owner = 1 WHERE email = 'you@example.com'"
  ```

- **Never change `SITE_SECRET`.** Passwords and saved keys are locked with it,
  so a new one shuts everybody out.
- **Changing the database:** add a file to `web/migrations/`, then
  `npx wrangler d1 migrations apply inkling --remote` before deploying.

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
- `src/lib/useChats.ts`, `src/lib/chatEdits.ts`, `src/editor/chatWrite.ts`: the
  chats, the changes they can make, and undoing them.
- `src/lib/inky.ts`: what Inky is told and what it can do. `src/lib/me.ts` is its
  name and looks; `src/components/Inky.tsx` and `src/inky.css` draw and move it.
- `src/lib/requests.ts`: feature requests.
- `shared/providers.ts`: the AI providers and their models. `server/wire.ts`
  talks to the ones that aren't Anthropic.
- `server/`: the API server (Hono). `prompts.ts` holds every prompt;
  `chat.ts`, `inky.ts` and `chatTools.ts` are the chats, Inky and what each can
  change; `mock.ts` is demo mode.
- `electron/`: the desktop app. `updater.mjs` handles one-click updates.
- `BRAND.md`: the brand and design guide.
