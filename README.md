<div align="center">

<img src="web/public/icon-192.png" width="88" alt="StudyFlow AI logo">

# StudyFlow AI

**Your own university courses, turned into lessons, flashcards, quizzes and a last-minute revision plan.**

Every AI answer cites the course page it came from.

**[Visit the website and watch how it works](https://aymndev.github.io/studyflow-ai/en/)**<br>
Also in [French](https://aymndev.github.io/studyflow-ai/) and [Arabic](https://aymndev.github.io/studyflow-ai/ar/)

![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-5FA04E?logo=nodedotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-full--text_search-003B57?logo=sqlite&logoColor=white)
![Claude](https://img.shields.io/badge/AI-Claude-D97757)
![Languages](https://img.shields.io/badge/interface-FR_%7C_EN_%7C_AR-6366F1)
[![MIT licence](https://img.shields.io/badge/licence-MIT-22C55E)](LICENSE)

[Quick start](#quick-start) · [Put it online](#put-it-online) · [Contributing](#contributing)

<br>

<img src="docs/screenshots/dashboard.webp" width="900" alt="Dashboard with the daily goal, study streak, revision plan progress and recommended next steps">

</div>

## Why

Courses arrive as a pile of PDFs, slides, scans and phone photos. StudyFlow sorts them into modules, chapters and
lessons, then helps you learn from **those documents**, not from the general internet. When the course doesn't cover
something, the AI is told to say so instead of making it up.

## Features

| | Feature | What it does | Needs AI key |
|:-:|---|---|:-:|
| 📚 | **Course library** | Modules by year and semester, page viewer, search across every course | |
| 🗂️ | **Flashcards** | Made from the definitions in your courses, reviewed with spaced repetition | |
| 🚨 | **Rattrapage mode** | A plan for the last 3 days before an exam, with a countdown and priorities | |
| ⏱️ | **Focus tools** | Pomodoro timer, notes, bookmarks, streak and statistics | |
| 👩‍🏫 | **AI professor** | Interactive lessons at 4 levels: beginner, intermediate, advanced, exam | ✅ |
| 💬 | **Study chat** | Answers from your module, with links to the source pages | ✅ |
| 🧮 | **Exercise solver** | Step by step from text, a photo or a PDF page, or hints only | ✅ |
| 📝 | **Quizzes and exams** | Practice quizzes and timed exam simulations, kept apart from official exams | ✅ |
| 🔎 | **Scans and photos** | Reads the text on scanned pages and photos of exams | ✅ |

The interface is in French, English and Arabic (right to left). Explanations also come in **Darija**.
There is a light and a dark theme, and the app installs on Android and iPhone.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/revision.webp" alt="Rattrapage plan with countdown, daily tasks and priorities"></td>
    <td width="50%"><img src="docs/screenshots/flashcard.webp" alt="Flashcard answer with its source page and four grading buttons"></td>
  </tr>
  <tr>
    <td align="center"><b>Rattrapage mode</b><br>What to study each day, most important first</td>
    <td align="center"><b>Flashcards</b><br>Each answer links to its course page</td>
  </tr>
</table>

<div align="center">
  <img src="docs/screenshots/viewer.webp" width="900" alt="Course page viewer with the outline, key definitions and the study assistant">
  <p><b>Course viewer</b><br>Outline and key definitions on one side, the assistant on the other</p>
  <img src="docs/screenshots/mobile-ar.webp" width="260" alt="Dashboard in Arabic on a phone">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-dark.webp" width="260" alt="Revision plan in the dark theme on a phone">
  <p><b>On a phone</b><br>Arabic, and the dark theme</p>
</div>

<sub>Screenshots use a demo account with a sample course written for this page.</sub>

## Quick start

You need **Node.js 20+** and **poppler-utils**, which reads the PDFs. On Ubuntu, Debian or Linux Mint:

```bash
sudo apt install poppler-utils
```

Then:

```bash
git clone --depth 1 https://github.com/aymndev/studyflow-ai.git
cd studyflow-ai
npm run setup          # install everything and build the web app
cp .env.example .env   # your settings
npm start
```

Open **http://localhost:4000** and create your account. The first account becomes the administrator, or the one
matching `ADMIN_EMAIL` if you set it. Then click **Importer des documents** to add your courses.

### Turn on the AI

1. Create a key in the [Claude Console](https://platform.claude.com/). Usage is billed to that account.
2. Put it in `.env` as `ANTHROPIC_API_KEY=...` and restart.
3. For documents you already added, click **Retraiter** in the module's **Documents** tab. The AI then builds proper
   chapters and reads the scanned pages.

The key stays on the server. The browser never receives it.

### Settings

All settings live in `.env`, which git ignores.

| Setting | Purpose | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Turns on the AI features | off |
| `STUDYFLOW_MODEL` | Claude model to use | `claude-opus-5-5` |
| `APP_URL` | Address people use to open the app | `http://localhost:4000` |
| `ADMIN_EMAIL` | The only account that becomes administrator | first account |
| `ALLOWED_EMAILS` | Who may sign up: emails or `@domain.com`, separated by commas | anyone |
| `PORT` | Port the server listens on | `4000` |
| `DATA_DIR` | Where the database and files are kept | `data/` |
| `TRUST_PROXY` | Set to `1` behind a hosting provider's proxy | this computer only |
| `SMTP_URL`, `MAIL_FROM` | Send password-reset emails | link printed in the terminal |

> [!IMPORTANT]
> Back up the `data/` folder. It holds every account, course and review, and it is not in this repository.

## Put it online

> [!WARNING]
> Set `ADMIN_EMAIL` and `ALLOWED_EMAILS` first. Otherwise anyone can sign up, use your AI credit and fill your disk.

<details open>
<summary><b>Free: from your own computer, with Tailscale Funnel</b></summary>

<br>

You get a public `https://….ts.net` address, and your files stay on your computer. The site is up only while the
computer is on, online and running StudyFlow.

1. [Install Tailscale](https://tailscale.com/docs/install/linux), then connect the computer:
   ```bash
   sudo tailscale up --operator=$USER
   ```
2. Turn on the public address. The first time, this prints a link where you allow it:
   ```bash
   tailscale funnel --bg 4000
   ```
3. Set `APP_URL` in `.env` to the address it shows, then restart StudyFlow.

To take the site offline:

```bash
tailscale funnel reset
```

</details>

<details>
<summary><b>Always on: a paid host such as Render, Railway or Fly.io</b></summary>

<br>

The app needs a host that runs a container **with a persistent disk**. Vercel, and free plans that erase files, would
lose your accounts and courses.

**Render:** fork this repository, then choose **New → Blueprint** and pick your fork. `render.yaml` sets up the service and its disk, and
Render asks for `APP_URL`, `ANTHROPIC_API_KEY`, `ADMIN_EMAIL` and `ALLOWED_EMAILS`.

**Anywhere else:** use the `Dockerfile`, mount a disk at `/data`, and set the same values plus `TRUST_PROXY=1`.

Your local `data/` folder is not part of the repository, so the online copy starts empty.

</details>

### Install it on a phone

Open the site's `https://` address on the phone:

- **Android (Chrome):** menu ⋮ → **Install app**
- **iPhone (Safari):** Share → **Add to Home Screen**

Pages you have already opened stay readable offline.

## Import a whole folder of courses

`scripts/import-courses.js` adds many files at once from `~/Downloads`, or another folder with `--root`. First describe
your modules in your own copy of the example list, which git ignores:

```bash
cp scripts/courses.example.js scripts/courses.local.js
```

Create your account in the app, then preview what would be added, without changing anything:

```bash
npm run import-courses -- --email you@example.com --dry-run
```

Run it again without `--dry-run` to import. It works in two passes:

1. **Module folders**, the ones you named in the list, go straight to their module.
2. **Loose files** are placed by the "Module :" or "Cours :" line on their first pages, then by keywords. Files it can't
   place are listed, never guessed.

Files you already have are skipped. Archives (`.zip`, `.rar`) and `.pptx` files are not imported: extract them, or
export them to PDF first.

## How it works

```mermaid
flowchart LR
    A[PDF, scan or photo] --> B[Text of each page]
    B --> C[Chapters, lessons, definitions]
    B --> D[(SQLite search index)]
    C --> E[Flashcards and revision plan]
    Q[Your question] --> D
    D -->|matching pages| F[Claude]
    F --> G[Answer with page links]
```

- **Server:** Node.js, Express 5 and SQLite. Documents are processed in the background.
- **Web app:** React 19 and Vite, with KaTeX for formulas and Mermaid for diagrams.
- **AI:** Claude, called only from the server. It gets the matching course pages with each question, and the items it
  extracts are checked against the page they claim to come from.
- **Security:** hashed passwords, sessions in a cookie scripts can't read, limits on sign-in attempts, and courses
  private to each account.

## Development

```bash
npm run dev                # server with auto-reload on :4000
npm --prefix web run dev   # web app with hot reload on :5173
npm test                   # all tests; AI calls go to a local stand-in, so they cost nothing
npm run website            # builds the presentation website into website/dist
npm run website:preview    # shows it on http://localhost:4300
```

```
server/     API routes, and services for PDF, search, AI, plans and spaced repetition
web/        React app: pages, components, translations, styles
scripts/    Bulk course import
website/    Presentation website: texts, design and page builder (the videos are on the gh-pages branch)
tests/      API, sign-up and unit tests
```

## Good to know

- **Plans:** new accounts are on **Free**, which leaves out the solver, exam simulations and Rattrapage mode. An
  administrator can change an account's plan, or what each plan includes, under **Administration**. The app takes no
  payments.
- **AI testing:** the AI features have been tested against a local stand-in, not yet with a real key.
- **Scans need the AI key.** There is no offline text recognition.
- **Translations:** the whole interface is in French, English and Arabic. Courses stay in the language you uploaded.
- **Phones:** it installs from the browser. There is no Play Store or App Store version.
- **No promises:** the revision plan helps you prepare. It doesn't guarantee a result.

## Contributing

Bug reports, ideas and pull requests are welcome. Good places to start:

- improving a translation in `web/src/i18n-text.js`
- testing the AI features with a real key
- trying the `Dockerfile` on a hosting provider

Please run `npm test` before opening a pull request. Don't add course files you have no right to share: the sample PDF
in `tests/fixtures/` was written for this project.

## Licence

[MIT](LICENSE) © 2026 Aymane El M'hamdi. You can use, change and share the code, as long as you keep the copyright notice
and the licence text.
