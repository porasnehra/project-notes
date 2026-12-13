# LectureSnap AI — YouTube Lecture to Study Notes

A **Manifest V3 Chrome Extension** that converts any YouTube lecture video into structured, exam-ready study notes with the clearest whiteboard/slide screenshots ("best angle"), key takeaways, KaTeX-rendered formulas, definitions, and one-click A4 PDF export.

---

## Demo

[Watch the LectureSnap AI Demo Video](./demo%20video.mp4)

---

## Features

- **YouTube Player Integration & Side Panel**: Injects a quick-launch button directly into the YouTube player controls (`ytp-right-controls`) to open the Chrome Side Panel without disturbing YouTube's layout.
- **Smart Transcript & Chapter Segmentation**: Extracts captions (`json3`, `srv3`, XML, Innertube transcript fallback) and splits lectures by chapter markers or 2–4 minute semantic intervals. Automatically falls back to **visual-only board/slide analysis** when a video has no captions.
- **Client-Side "Best Angle" Frame Scoring**: Captures candidate frames onto an offscreen `<canvas>`, ranks them locally using Laplacian variance sharpness, Sobel edge density, and RMS contrast, and removes near-identical frames with 64-bit `dHash` + pixel-difference filtering.
- **Manual Frame Override**: Click any section image or angle pill to swap between the top 3 captured frames, or click **Capture Frame** to grab the current video frame at any moment.
- **Gemini Vision Structured Notes + KaTeX**: Sends each segment's transcript and top candidate frames directly from your browser to the Gemini API (`gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, or `gemini-4-argon`) and renders all LaTeX formulas locally using bundled **KaTeX**.
- **Clean A4 PDF Export**: Opens a print-ready A4 layout (`print.html`) with cover metadata, `Compact` / `Spacious` density toggle, `Black & White Print` mode, and `break-inside: avoid` rules so images, formulas, and definitions never split across pages.
- **100% Client-Side & Private**: Zero backend server. Your Gemini API key is stored locally in `chrome.storage.local` and study guides are persisted in IndexedDB.

---

## Installation

### Option 1: Quick Install from GitHub Releases (No Node.js Required)

1. Go to the [Releases](https://github.com/porasnehra/project-notes/releases) page and download the latest `lecturesnap-ai-extension.zip`.
2. Extract the `.zip` into a permanent folder on your computer (make sure `manifest.json` is inside the extracted folder).
3. Open `chrome://extensions` in Google Chrome.
4. Enable **Developer mode** using the toggle in the top-right corner.
5. Click **Load unpacked** and select the extracted folder.

---

### Option 2: Build from Source (For Developers)

> **Prerequisites**: [Node.js](https://nodejs.org/) (v20+ recommended) and Google Chrome.
> `node_modules/` and `dist/` are excluded from Git and generated locally by the commands below.

1. **Clone the repository**
   ```bash
   git clone https://github.com/porasnehra/project-notes.git
   cd project-notes
   ```

2. **Install dependencies** (creates `node_modules/`)
   ```bash
   npm install
   ```

3. **Build the extension** (creates `dist/`)
   ```bash
   npm run build
   ```

4. *(Optional)* **Run unit tests**
   ```bash
   npm test
   ```

5. **Load `dist/` in Chrome**
   - Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the generated `dist/` folder.

---

## How to Use

1. **Configure Your API Key**
   - Click the **LectureSnap AI** toolbar icon (or the whiteboard icon inside a YouTube video's player bar) to open the Side Panel.
   - Switch to the **Settings** tab, paste a Gemini API key from [Google AI Studio](https://aistudio.google.com/), choose your preferred Gemini Vision model (defaults to **Gemini 3.8 Flash**), and click **Save Settings**.

2. **Generate Study Notes**
   - Open any YouTube lecture video (`https://www.youtube.com/watch?v=...`).
   - Open the Side Panel and click **Generate Notes**.
   - Watch the live progress bar: `Fetching Transcript` → `Sampling Best Frames` → `Generating AI Notes` → `Ready`.

3. **Review & Refine**
   - Click any section's `MM:SS` timestamp badge to jump the YouTube video to that exact topic.
   - Click a section image (or the **Angle 1 / 2 / 3** buttons) to cycle through the top 3 sharpest frames captured for that segment, or pause the video at a clearer moment and click **Capture Frame**.

4. **Export to PDF**
   - Choose **Spacious** or **Compact** layout and optionally enable **B&W Print Mode**.
   - Click **Export PDF** to open the formatted A4 study guide and save it as a PDF via Chrome's print dialog.

---

## Project Structure

```text
├── public/
│   ├── manifest.json             # Manifest V3 configuration
│   └── icons/                    # Bundled extension icons
├── src/
│   ├── background/index.ts       # Service worker & side panel trigger
│   ├── content/
│   │   ├── index.ts              # YouTube player button injection & message handler
│   │   ├── youtubeTranscript.ts  # Caption, Innertube & chapter extraction
│   │   └── frameSampler.ts       # Offscreen <canvas> video frame sampler
│   ├── core/
│   │   ├── transcript.ts         # Caption parsing & 2–4 min / chapter chunking
│   │   ├── frameScoring.ts       # Laplacian sharpness, edge density & dHash dedup
│   │   ├── gemini.ts             # @google/genai client & JSON schema parser
│   │   └── storage.ts            # chrome.storage.local settings & IndexedDB cache
│   ├── sidepanel/                # React + Tailwind + KaTeX Side Panel UI
│   └── print/                    # Dedicated A4 PDF print layout
└── tests/                        # Vitest unit tests
```

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run build` | Typecheck and build all extension bundles into `dist/` |
| `npm test` | Run Vitest unit tests |
| `npm run typecheck` | Run `tsc --noEmit` |
