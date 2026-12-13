# LocalRead (Web)

An offline-first, local read-it-later article archive, reader, and highlight vault ported from LocalRead for Android to React, Vite, and Express.

No account, OAuth, or login screen is required. Saved links, article HTML bodies, highlights, folders, tags, and reading preferences are stored directly in a local browser IndexedDB database (`localread.db`), and web links are fetched and sanitized through a local Express extraction route (`/api/extract`).

## Scripts

- `npm run dev` — Starts the Express + Vite development server on port `3000`.
- `npm run build` — Builds the production client bundle into `dist/`.
- `npm run start` — Serves the built app and `/api/extract` endpoint via Node.js.
- `npm run lint` — Runs TypeScript type checking (`tsc --noEmit`).

## Features

- **Adaptive 3-Pane Layout**: Sections/Folders sidebar, Article/Highlights list, and sandboxed offline Reader pane (collapses cleanly below 840px).
- **Web Article Extraction & Offline Notes**: Save any public `http://` or `https://` URL (stripped of tracking parameters and sanitized) or compose offline local notes.
- **Reader & Highlights**: Supports `light`, `sepia`, `dark`, and `black` themes, 6 font families, font size (1–7), column width (1–3), justification, scroll progress tracking, and multi-color text highlights.
- **Organization**: Reading List, Liked, Archive, Highlights vault, custom folders, article tags, and live search.
- **URL Share Parameters**: Open `/?shareUrl=<url>` or `/?shareText=<text>&subject=<title>` to save content directly into your library.
