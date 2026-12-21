# Defter

**Your lecture PDFs, notebook photos and AI summaries, as books on the shelves of a 3D study room.**

Read them, write on them with a pen, search them and open two side by side. The files stay in your own Google Drive.

![A tour of Defter: the room by day and evening, the bookcase, a book opening on the desk, and a second book opened next to it](docs/demo.webp)

**[▶ Try the live demo](https://mydefter.app/?demo&lang=en)** (sample library, no sign-in) · **[Open Defter](https://mydefter.app)** (with your Google Drive)

`TypeScript` · `three.js` · `Blender` · `PDF.js` · `Google Drive API` · built for the iPad, works on phone and laptop

**Contents:** [What's new](#whats-new) · [Room styles](#coming-next-room-styles) · [Features](#features) · [Roadmap](#roadmap) · [Getting started](#getting-started) · [How it works](#how-it-works) · [Run locally](#run-locally)

---

## What's new

**December 2026: two books side by side**

![Two books open side by side: a summary with pen notes on the left, a lecture PDF on the right](docs/iki-kitap.png)

Keep the lecture open on one side and your own summary on the other.

- **Pick the second book from the shelf.** *Open alongside* brings up a small live view of your bookcase; tap a shelf, then a book.
- **Two full readers.** Each side has its own pages, zoom, search and pen. Drag the divider to resize, or swap the sides.
- **Fits the screen.** Side by side in landscape, one above the other on an upright iPad.
- **Open search results on either side**, straight from the library search.
- **Safe with one file in both halves.** Notes and new pages show up on both sides, and saves to Drive go through one queue so they can't overwrite each other.

**Also new since autumn**

- **English and Turkish**, switchable at any time
- **Library setup in the app**: sign in, press one button, and create books from a simple list of units and topics
- **Rearrange a book** by dragging topics and units, including moving a topic to another unit
- **More than one summary per topic**, blank note pages between slides, and page removal with undo
- **Write with a finger** when there is no Apple Pencil at hand

## Coming next: room styles

![Previews of three new room styles: a wizard's study, a castle hall and a greenhouse](docs/oda-stilleri.webp)

The next big step is choosing the room you study in. Three styles are in the works, each modelled and rendered in Blender:

- **Wizard's study**: a fireplace, candles and a moonlit valley outside the window. This one comes first.
- **Castle hall**: torches, banners and a suit of armour.
- **Greenhouse**: daylight, a glass roof and climbing plants.

*These are work-in-progress renders and not in the live app yet. The wall is left free on purpose: that is where the app places your own bookcase.*

## Why

As a student my notes live in three places at once: handwritten notebooks, lecture PDFs on my laptop, and summaries I create with AI tools. Each course ends up scattered across folders, photos and chat exports, and there is no single place that shows *what I have for a course and how far I am with it*.

Defter turns one Google Drive folder into a personal library. Every course or topic is a **book**; its units and topics point to the PDFs, notebook photos, AI outputs and links that belong together. The files stay in your own Drive; Defter organises them and saves the changes you make through the app.

## Features

| | |
|---|---|
| ![Study room by day](docs/oda-gunduz.png) | **A 3D study room.** Desk, plants, window and a bookcase, rendered with three.js and lit in Blender. |
| ![Study room in the evening](docs/oda-aksam.png) | **Day and evening.** Switch by hand or automatically after 18:00: the sun sets, the moon rises and the desk lamp turns on. |
| ![Bookcase](docs/raf.png) | **Your shelves.** Every course is a book with its own cover. Drag books between shelves; books you haven't opened in weeks gather dust. |
| ![Open book](docs/kitap.png) | **Open a book.** It flies to the desk and opens on a table of contents with units, topics and a status for each (unread → reading → read → studied → review). |
| ![Adding notebook photos](docs/foto-ekle.png) | **Add your notebook.** Photograph handwritten pages; Defter finds the page, straightens it and adds it to the topic's summary PDF. PDFs, images, Word and PowerPoint files can be added too. |
| ![Search inside a PDF](docs/okuyucu-arama.png) | **Search everything.** Books, topics and files by name, and the words inside your PDFs, with matches highlighted on the page. |

- **Pen notes that stay in the PDF.** Apple Pencil, highlighter and eraser. Notes are standard PDF annotations, so other PDF readers show them too.
- **Your files, your Drive.** Defter keeps no copy of your documents. Normal accounts use Google's narrow `drive.file` permission, so the app only sees files it created itself.
- **Careful with your data.** Notes are kept on the device first, then saved to Drive. Nothing is permanently deleted: removed items go to the Drive trash, with undo.
- **Made for the iPad.** Touch gestures, palm rejection, installable to the home screen.
- **Make it yours.** Two to six shelves, shelf names, cover colours, wall and floor.
- **Handwriting reading (owner account only for now).** Claude can read notebook pages on request, so handwriting becomes searchable.

## Roadmap

**Done**

- [x] **Foundation:** 3D room, bookcase and books, Google sign-in, shelf layout saved to Drive
- [x] **Visual quality:** light baked in Blender for day and evening, smaller files for mobile
- [x] **Reading:** PDF rendering, book and PDF modes, zoom, ribbons and reading status
- [x] **Pen:** Apple Pencil notes saved into the PDF as standard annotations
- [x] **Notebook and adding:** notebook photos with automatic page crop, PDFs, images, Word and PowerPoint
- [x] **Search and handwriting:** library and in-document search, handwriting reading with Claude (owner)
- [x] **Open to everyone:** library setup, book creation, English and Turkish
- [x] **Two books side by side**

**Next**

- [ ] **Wizard's study** as the first new room style, then the castle hall and the greenhouse, one at a time
- [ ] **Simpler handwriting reading**
- [ ] **Quizzes and summaries** made from your own material

**Exploring**

- A mobile app for iPad and phone
- Magic Pen, already teased in the app

## Getting started

1. **Try it first.** The [live demo](https://mydefter.app/?demo&lang=en) opens a sample library without an account and writes nothing to Drive.
2. **Sign in.** Open [mydefter.app](https://mydefter.app), choose *Sign in with Google* and review the requested permission.
3. **Set up your library.** Press *Set up library*. Defter creates a *Defter Library* folder in your Drive and leaves your other files untouched. A sample book is optional.
4. **Create a book.** Open *Customize → ＋ New book*, choose a name, shelf and colour, then list its contents: a line such as `# Basics` starts a unit, and the lines below it (`Variables`, `Conditions`) are its topics.
5. **Add your files.** Open a topic and use *Add file* or *Add photo*.

Files you put into the folder directly in Google Drive are not visible to Defter, because `drive.file` only covers files the app created. Add them through *Add file* instead.

[Privacy policy](https://mydefter.app/privacy.html) · [Terms of use](https://mydefter.app/terms.html)

## How it works

- **TypeScript + Vite**, plain DOM, no UI framework
- **three.js** for the room, **Blender (Cycles)** for its baked light
- **PDF.js** for reading, **pdf-lib** for writing pen notes into the PDF
- **Google Identity Services** and the **Google Drive REST API** for sign-in and storage
- **Vercel** for hosting
- **More than 2,600 automated tests**, plus browser checks at phone, iPad and laptop sizes in both languages
- **Minimum browser:** Safari / iPadOS 16 or a current Chrome, Edge or Firefox

### Architecture

The app runs in the browser and talks to Google directly with a short-lived access token. There is no user database: the library is the JSON and PDF files in your own Drive. Two small Vercel functions are the only server code: one reads handwriting with Claude (owner account only), one keeps an anonymous daily usage count without any user, device or document data.

```mermaid
flowchart LR
  subgraph Browser["Browser (iPad / laptop)"]
    UI["UI<br/>top bar, panel, reader"]
    Scene["3D scene<br/>three.js"]
    Model["Data model<br/>parse · validate · serialize"]
    Auth["auth.ts<br/>token in memory + tab sessionStorage until expiry"]
    Drive["drive.ts<br/>fetch wrapper"]
  end
  GIS["Google Identity Services<br/>(sign-in popup)"]
  API["Google Drive API v3"]
  Folder[("My Drive / Kitaplık<br/>kitaplik.json<br/>kitaplar/&lt;id&gt;/kitap.json")]

  UI --> Scene
  UI --> Model
  Scene --> Model
  Auth <-->|access token| GIS
  Drive -->|Bearer token| API
  Auth --> Drive
  Model <--> Drive
  API <--> Folder
```

### Two books, one screen

Two books are two complete readers on one screen, not a second window.

- **Two instances of one reader.** The reader was first refactored from a single global object into a class, with frame-by-frame comparisons proving that the single-book view did not change. The second side is another instance of the same class.
- **Shared memory budget.** Both sides draw from one canvas budget, so the iPad's limits hold with two PDFs open.
- **One write queue per file.** If the same PDF is open on both sides, strokes, new pages and removed pages pass through one queue, and a shared "file changed" message refreshes both readers.
- **Live bookcase.** The picker shows a picture taken from the real 3D bookcase, with a tap area over each book.
- **Divider limits.** Each side keeps at least 30 % of the screen and about 392 px, so toolbars never collapse. Phones in portrait stay with one book.

### Baked light: from three.js to Blender and back

![Before and after: the same room with real-time light (left) and with baked light (right)](docs/once-sonra.png)

The room got realistic lighting without changing its design:

- **Same room, better light** — the room is exported from three.js to Blender exactly as it is (same objects, colours, textures and layout). Only the light is computed again.
- **Baked with Cycles** — Blender's path tracer bakes soft sunlight, bounced light and soft shadows into two lightmaps: **day** and **evening** (desk lamp and moonlight). The lightmaps hold only light, no colour, so changing the wall or floor colour needs no new bake.
- **Blended by time** — three.js mixes the two lightmaps with a smooth transition when the room switches between day and evening (manually or automatically at 18:00).
- **Live where it matters** — the bookcase and books are not baked: they stay real-time, with live lights and shadows, so shelves, drag-and-drop and opening books work as before.
- **Light on mobile** — iPads and phones load 1024 px lightmaps instead of 2048 px (about 1 MB instead of 3 MB) and keep 30–60 fps.
- **Safe fallback** — if the baked room cannot be loaded within 15 s, the original real-time room is shown (`?oda=eski` forces it).

The room geometry has one source: the three.js scene. Blender only adds light.

```mermaid
flowchart LR
  App["three.js room<br/>(dev export)"] -->|oda-kaynak.glb| Build["Blender<br/>build_room.py<br/>day + evening lights"]
  Build --> Bake["bake.py<br/>Cycles (OptiX)<br/>diffuse light, no colour"]
  Bake -->|"2 lightmaps<br/>2048 px PNG + scale"| Models[("public/models<br/>oda.glb<br/>lightmap_gunduz.png<br/>lightmap_aksam.png")]
  Bake -->|"glTF, 2nd UV set"| GT["gltf-transform<br/>meshopt + WebP"]
  GT --> Models
  Models --> Mobile["mobil.py<br/>1024 px copies"]
  Mobile --> Models
  Models --> Room["three.js<br/>colour × mix(day, evening)"]
  Live["bookcase + books<br/>live lights & shadows"] --> Room
```

### More details

Click a title to open it.

<details>
<summary><b>Data model: how a library is stored in Drive</b></summary>

A folder named `Kitaplık` in the root of My Drive:

```
Kitaplık/
  kitaplik.json                  ← shelves (in order) and room settings
  kitaplar/<book-id>/            ← one folder per book; folder name = book id
    kitap.json                   ← title, spine, code, course, cover, units and topics
    Unite-01-.../Konu-01-.../    ← one folder per topic
      orijinal.pdf               ← lecture material
      ozet.pdf                   ← summary (or brifing.pdf + sorular.pdf)
      Uebungen/*.pdf             ← exercise sheets
      Oedevler/*.pdf             ← assignments
```

`kitaplik.json` — the library:

```json
{
  "surum": 1,
  "raflar": [{ "id": "dersler", "ad": "Dersler", "kitaplar": ["programlamaya-giris", "lineer-cebir"] }],
  "oda": { "duvar": "#efe6d8", "zemin": "mese", "mod": "otomatik" }
}
```

`kitap.json` — one book:

```json
{
  "surum": 2,
  "baslik": "Programlamaya Giriş",
  "sirt": "Programlama",
  "kod": "PRG",
  "ders": "Bilgisayar Bilimi",
  "kapak": { "renk": "#24476b", "stil": "kumas" },
  "sonAcilis": null,
  "kurdele": { "konu": "Unite-01-Temeller/Konu-02-Kosullar", "materyal": "ozet", "dosya": "ozet.pdf", "sayfa": 7 },
  "uniteler": [
    {
      "baslik": "Temeller",
      "konular": [
        { "baslik": "Değişkenler ve veri tipleri", "klasor": "Unite-01-Temeller/Konu-01-Degiskenler", "durum": "calisildi" },
        {
          "baslik": "Koşullar ve döngüler",
          "klasor": "Unite-01-Temeller/Konu-02-Kosullar",
          "durum": "tekrar",
          "kurdeleler": { "ozet": { "dosya": "ozet.pdf", "sayfa": 7 } }
        }
      ]
    }
  ]
}
```

- A book has **units** (`uniteler`), a unit has **topics** (`konular`). `klasor` is the topic's folder, relative to the book folder.
- **Materials are found by looking into the topic folder** — files are not listed in `kitap.json`. Names are case-insensitive: `orijinal.pdf` (original), `ozet.pdf` or else `brifing.pdf` + `sorular.pdf` (summary), `Uebungen/*.pdf` and `Oedevler/*.pdf` (alphabetical). `X_cozum.pdf` is the solution of `X.pdf` in the same folder. Missing materials are hidden; a topic without any shows *no material yet*.
- `durum` (topic status), in this order: `okunmadi` (unread) → `okunuyor` (reading) → `okundu` (read) → `calisildi` (studied) → `tekrar` (review). Tapping cycles through them; the reader only moves a topic forward on its own (unread → reading → read).
- **Ribbons**: `kurdeleler` keeps the last page per material of a topic (`orijinal` · `ozet` · `uebungen` · `oedevler`); the book-level `kurdele` points to the last place read in the whole book.
- Older `surum: 1` books (a flat `bolumler` list with `kaynaklar`) still open: their chapters appear as topics of a single unit called *Genel*.
- A book folder without `kitap.json` still appears (folder name, grey cover). Books that are on no shelf appear in the *new arrivals* pile.
- Missing or broken fields fall back to defaults; unknown fields are kept and written back unchanged.

</details>

<details>
<summary><b>Reading</b></summary>

A topic opens its lecture PDF, summary, exercise sheets and assignments as tabs, straight from Drive.

- **PDF.js rendering** — pages are drawn with PDF.js in a web worker. The library is loaded only when the first PDF opens, so the 3D room starts without it.
- **Virtual page list** — a 60-page script does not mean 60 canvases. Only the visible pages and two on each side are drawn; pages further away release their canvas memory, and every canvas stays under 16 megapixels (the iPad Safari limit). Pages keep their real size from the start, so the list never jumps.
- **PDF cache** — downloaded PDFs are stored in IndexedDB, keyed by file id and `modifiedTime`, so a changed file is fetched again automatically. Above 500 MB the least recently opened files are removed.
- **Book mode and PDF mode** — two pages side by side with page turns, or one continuous scroll. Landscape slides stay landscape. Pinch zoom scales the page with CSS first and redraws a sharp version of the visible part when the fingers lift.
- **Ribbons and reading status** — the reader remembers the page you stopped at for each material, and topics move forward on their own (unread → reading → read) as you open them and reach the last page.
- **Careful writes to Drive** — changes collect in a small patch. Before writing, Defter reads the latest `kitap.json`, applies only the fields that changed in this session, and checks `modifiedTime` again; if another device wrote in between, it retries. It always updates the same file (never creates a copy), keeps unknown fields, and holds the patch in memory while offline.

The live demo uses two PDFs generated by `scripts/demo-pdf-uret.mjs` (a 64-page portrait document and 24 landscape slides). Their text was written for the demo, so no lecture material is published.

</details>

<details>
<summary><b>Pen and annotations</b></summary>

With an Apple Pencil (or a mouse on the laptop) you can write straight onto any page, and the notes are saved inside the PDF itself, not in a separate format.

- **Tools** — pen, highlighter and eraser; 6 pen and 5 highlighter colours, three widths, undo / redo (Ctrl+Z, Ctrl+Shift+Z). Apple Pencil pressure shapes the line; without pressure (mouse, finger) it is estimated from the speed. Palm rejection: once the Pencil has been used, fingers only scroll and zoom. Without a Pencil, *Write with finger* turns finger writing on.
- **Standard PDF annotations** — every stroke is written as a standard Ink annotation with an appearance stream (`/AP`), so the notes also show up in the Drive preview, Preview, Acrobat and other readers. Defter marks its own notes with a `/DefterId` key and only ever adds, changes or removes those. The page content, other annotations, form fields, metadata and page order stay untouched; signed PDFs are never written.
- **Live SVG layer** — while drawing, strokes live in an SVG layer above the page. Their coordinates are stored in PDF user space, so zoom, page rotation and crop boxes don't move them. The outline is drawn with [perfect-freehand](https://github.com/steveruiz/perfect-freehand); the live stroke, the reading layer and the `/AP` stream all come from the same shape function, so what you see is what is saved.
- **Saved twice, carefully** — strokes are first kept on the device as a net diff in IndexedDB, so closing the tab loses nothing. Uploading to Drive then reads the latest version of the file, merges the diff by stroke id, rewrites only the pages it touched, and updates the same file id (`PATCH`, resumable above 5 MB). If the file changed in between, it starts again (up to three times). Before the very first write, the original version is kept forever in Drive's revision history (`keepForever`). Offline, the diff waits and is retried.
- **Lazy pdf-lib** — [pdf-lib](https://pdf-lib.js.org/) is loaded only when the pen is switched on, or when a file already has Defter notes or unsaved strokes. Nothing else pays for it.

```mermaid
flowchart LR
  Pen["Apple Pencil / mouse"] --> Layer["SVG layer<br/>PDF user space"]
  Layer --> IDB[("IndexedDB<br/>net diff per file")]
  IDB --> Read["read latest PDF<br/>from Drive"]
  Read --> Merge["merge by stroke id<br/>(pdf-lib)"]
  Merge --> Write["write touched pages<br/>Ink + /AP"]
  Write --> Patch["PATCH same file id"]
  Patch -->|changed meanwhile| Read
  Patch -->|offline / 5xx| IDB
```

**Try it:** open the [demo](https://mydefter.app/?demo), choose *Introduction to Programming* → *Variables and data types* → the *Summary* tab. The summary already has a few handwritten notes; tap the pen button to add your own. The demo never writes to Drive — your strokes stay in your browser.

</details>

<details>
<summary><b>Notebook photos and adding files</b></summary>

A photo of a handwritten page becomes a real page at the end of the topic's summary PDF, and lecture files, exercise sheets or solutions can be added to a topic straight from the reader.

- **Notebook photos** — *Add photo* takes one or more photos. Each one is cropped to the page and its perspective is straightened automatically (plain TypeScript, no OpenCV). If the page edge is unclear, the whole photo is used; one tap switches between *cropped* and *whole photo*. Photos can be reordered or removed before adding; images are scaled to 2000 px on the long side and saved as JPEG. A colour correction (soft shadows, white balance, contrast) is on by default and can be switched off per photo.
- **Fix the corners by hand** — tapping a thumbnail opens a corner editor with a magnifier, so the four corners can be dragged exactly onto the page; *Automatic* goes back to the detected ones.
- **Device first, then Drive** — the prepared photos are first stored in IndexedDB on the device and only removed after the upload has succeeded, so a lost connection or a closed tab loses nothing. If the topic has a summary, the pages are appended to its end; if it has none, a new `ozet.pdf` is created in the topic folder.
- **Pages only at the end** — existing pages, their order, Defter's pen notes, ribbons and page numbers stay exactly as they were. Adding pages goes through the same write queue as the pen (pending strokes first), with the same safety: the original version is kept forever (`keepForever`), and if the file changed in between, Defter starts again.
- **Add a file** — *Add file* accepts a PDF, or one or more images that become a single PDF (reorder, remove, add more). The target is chosen in the panel: *Exercises*, *Assignments*, a solution (`X_cozum.pdf` next to `X.pdf`), the *Original* when the topic doesn't have one yet, a new separate summary, or the end of an existing summary. Missing `Uebungen/` or `Oedevler/` folders are created only when the first file is added, after checking the library and parent folders. A file with the same name is never overwritten or renamed — you pick another name. A pre-allocated Drive file id and an operation id make sure a retry never creates a second copy. Files are limited to 50 MB; Keynote and Pages files get the hint *save as PDF, then add*.
- **The reader follows at once** — new pages and new files appear in the open reader immediately, without closing it; the page you are on and the pen stay where they were.
- **Made for the iPad** — the photo and file pickers open directly from the tap (as Safari requires), the panels sit at the top on touch screens, and the page no longer stays shifted after the on-screen keyboard closes.
- **Word / PowerPoint → PDF** — a single Word or PowerPoint file (docx, doc, odt, rtf, pptx, ppt, odp) is converted with Google Drive: it is uploaded as a temporary Google file into the topic folder, exported as PDF, and the app's temporary file is moved to the trash. Conversion works in the Drive library only; Drive's export limit is 10 MB of PDF.
- **Strict write rules** — uploaded study materials are stored as PDFs inside the book's own folder (`kitaplar/<book>/`); conversion uses a temporary Google file. Defter can also create library folders and JSON settings, and trash selected items after confirmation, with undo. Created items are marked with `appProperties.defter = "1"`; the app does not permanently delete Drive files.

| | |
|---|---|
| ![Corner editor](docs/kose-duzelt.png) | ![Adding several images as one PDF](docs/dosya-ekle.png) |
| Corner editor: drag the four corners onto the page. | *Add file*: three images become one PDF. |

The screenshots come from the demo library, where adding is shown as a preview only (*Add* is disabled); the photos in them are generated, not real notes.

```mermaid
flowchart LR
  Photo["photo / image / PDF"] --> Crop["find page + straighten<br/>(or corner editor)"]
  Crop --> IDB[("IndexedDB<br/>until uploaded")]
  IDB --> Queue["write queue<br/>(after pending strokes)"]
  Queue --> Has{"summary<br/>exists?"}
  Has -->|yes| Append["append pages<br/>PATCH same file id"]
  Has -->|no| Create["create ozet.pdf<br/>pre-allocated id"]
  Append -->|changed meanwhile| Queue
  Append --> Reader["open reader<br/>refreshes"]
  Create --> Reader
```

</details>

<details>
<summary><b>Search</b></summary>

*Search* (or `/`, `Ctrl+F`) opens one panel for the whole library; inside the reader, the search bar looks through the open file.

| | |
|---|---|
| ![Library search panel](docs/arama.png) | ![Search in the reader with highlights](docs/okuyucu-arama.png) |
| The library panel: books, topics and files. | In the reader: matches highlighted, *6/25* and arrows to move between them. |

- **Names on the device** — book titles, topic titles and file names are matched as you type, as substrings ("blatt" finds `blatt-01_cozum.pdf`), from a tree of the library that is built once and kept for ten minutes.
- **Text through Drive** — words inside PDFs are found with Drive's `fullText` search. Drive matches **whole words** only (no prefixes), and needs some time to index a newly added file. The query is limited to the folders of the library, results are kept only if they belong to a known book, and Defter's temporary conversion files are left out. Search only ever *reads* from Drive (GET requests).
- **Search in the reader** — the first search in a file extracts its text with pdf.js; after that every query is instant. Matches are highlighted in yellow (the current one in orange), with widths measured from the real letters, in both book and PDF mode.
- **Jump to the result** — a file result opens the reader at the right topic, tab and file; a book result flies the book to the desk. While a book lies open on the desk, the library search is off.
- **Handwriting too** — pages read with *Read handwriting* are found as well, in the library (a "handwriting" badge on the file) and in the reader (a note above the page). German spellings are searched both ways (ä ↔ ae, ö ↔ oe, ü ↔ ue, ß ↔ ss). This works for every account; only reading new pages is limited to the owner.
- The sample library has no Drive, so it searches names only.

</details>

<details>
<summary><b>Languages</b></summary>

The whole interface is available in English (default) and Turkish. Use **EN | TR** on the sign-in screen or in the library's top bar to switch languages. The choice is remembered on the device and, for a connected Drive library, in `kitaplik.json` → `ayarlar.dil`.

Use `?lang=en` or `?lang=tr` to open a particular language; this URL override does not read or write the Drive language preference. Add new text to `src/dil/tr.ts` (the source dictionary) and `src/dil/en.ts`, then run `npm run dil` to check for missing keys and untranslated text.

`npm run dil` is a fast check without a browser. After `npm run build`, `npm run dil:ekran` checks both languages at phone, iPad portrait/landscape and laptop widths; unexpected overflow fails the command. It uses local demo data and writes screenshots and `rapor.json` to the configured output folder.

</details>

## Run locally

This section is for developers running their own copy. To just use the app, see [Getting started](#getting-started) above. You need **Node.js 20+** and a Google account.

1. **Clone and install**
   ```bash
   git clone https://github.com/denizyarpinar/defter.git
   cd defter
   npm install
   ```
2. **Try it without Google** — `npm run dev`, then open <http://localhost:5173/?demo>. The sample library comes from `public/ornek/`.
3. **Create a Google OAuth Client ID** (for your own Drive) in the [Google Cloud Console](https://console.cloud.google.com/):
   1. Create a project.
   2. *APIs & Services → Library* → enable **Google Drive API**.
   3. *OAuth consent screen* → User type **External**, keep it in **Testing**, add your Google account under **Test users**.
   4. *Credentials → Create credentials → OAuth client ID* → type **Web application** → add `http://localhost:5173` under **Authorized JavaScript origins**.
4. **Add the Client ID** — create `.env.local` in the project root (it is git-ignored):
   ```
   VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   VITE_SAHIP_EPOSTA=you@gmail.com
   ```
   `VITE_SAHIP_EPOSTA` (optional): this account asks for full Drive access; everyone else gets `drive.file`. Without it, everyone gets `drive.file`.
5. **Choose your library path** — for the new setup flow, no manual folder or JSON preparation is needed. An owner account can continue using its existing `Kitaplık/kitaplar/` library; that legacy layout is described above.
6. **Run** — `npm run dev`. For normal setup testing, open [the local app without parameters](http://localhost:5173/), then sign in with Google. Setup starts only when you press its button. For diagnostics, add `?olcum=1`; do not force the scope or owner when testing a real second account.

Other scripts: `npm run build` (production build into `dist/`), `npm run typecheck` (`tsc --noEmit`), `npm run preview`, `npm test` (unit tests), `npm run screenshots` (regenerates the images and the older `demo.gif` in `docs/`; needs Chrome and ffmpeg).

To deploy on Vercel, import the repository, set `VITE_GOOGLE_CLIENT_ID` as an environment variable, and add the Vercel URL to the Client ID's authorized JavaScript origins.

## Built with Claude Code and Codex

Defter is my first larger project, and I built it together with two AI coding agents: **[Claude Code](https://claude.com/claude-code)** from Anthropic and **[Codex](https://openai.com/codex/)** from OpenAI.

The product and architecture decisions are mine: the idea, the study-room concept and a clickable prototype I approved before writing the app, the Drive folder structure and JSON data model, the "no user data on a server, token in memory and this tab's sessionStorage until expiry, never localStorage" approach, and the rules for what the app may write to Drive. I split the work into small tasks, reviewed the plan for each one, and tested every step myself.

Most of the code was written by Claude Code and Codex from those plans. The two also check each other: work written by one is reviewed by the other or by a different model before I test it. Working this way taught me a lot about three.js, OAuth and the Drive API, and about describing software precisely enough that it can be built.

## About

**Deniz Yarpinar** — Informatik @ Universität Bremen

## Kurzbeschreibung (Deutsch)

Defter ist eine Web-App, die Lernunterlagen aus Google Drive – PDFs, Fotos aus handschriftlichen Heften und KI-Zusammenfassungen – als Bücher in einem 3D-Arbeitszimmer darstellt. Jedes Fach ist ein Buch mit Einheiten und Themen; Bücher lassen sich per Drag-and-drop zwischen Regalen verschieben, und die Anordnung wird zurück nach Google Drive gespeichert. PDFs werden direkt aus Drive gelesen und mit dem Apple Pencil beschriftet; Fotos aus dem Heft werden automatisch zugeschnitten und an die Zusammenfassung angehängt, und PDFs oder Bilder lassen sich einem Thema hinzufügen. Word- und PowerPoint-Dateien werden über Google Drive automatisch in PDF umgewandelt. Zwei Bücher lassen sich nebeneinander öffnen, jedes mit eigenem Stift und eigener Suche. Als Nächstes kommen neue Raumstile: ein Zauberer-Arbeitszimmer, ein Burgsaal und ein Gewächshaus. Die App läuft im Browser (TypeScript, three.js, Google Identity Services, Drive API) und ist für das iPad optimiert. Konzept, Datenmodell und Architektur stammen von mir; der Großteil des Codes wurde mit Claude Code und Codex geschrieben.

---

© 2026 Deniz Yarpinar. All rights reserved.
