# YT Part Player

[日本語版 / Japanese](README.md)

A Chrome extension that plays only a specified segment of particular YouTube videos.
Segment settings are stored in `chrome.storage.sync`, so they sync automatically across devices signed in to the same Google account.

## Features

- Register a start–end range per video
- When you open a registered video, it automatically jumps to the start and, at the end, advances to the next video (falls back to pausing if there is no next video)
- Register from a panel on the watch page (type seconds/timestamps directly, or use the "current position" button)
- View and delete entries from the options page
- Import / export settings (JSON)

## Installation (developer mode)

1. Open `chrome://extensions` in Chrome
2. Turn on "Developer mode" (top right)
3. Click "Load unpacked" and select this folder

## Usage

1. Open a YouTube video page (a "⏱ Segment Play" panel appears on the right)
2. Enter the start and end (formats like `0:42`, `1:35.5`, `90` are supported; the "current position" button fills in the current playback time)
3. Use "Play this segment" to preview, then "Save" once it looks right
4. From then on, opening that video plays only the segment

## Data format

Stored in `chrome.storage.sync` under a per-video key.

```
vid:<videoId> = { start: <seconds>, end: <seconds>, enabled: <bool> }
```

Export JSON format:

```json
{
  "format": "yt-part-player",
  "version": 1,
  "exportedAt": "2026-06-15T00:00:00.000Z",
  "videos": {
    "dQw4w9WgXcQ": { "start": 42, "end": 95.5, "enabled": true }
  }
}
```

## Project structure

```
manifest.json          Manifest / settings
src/storage.js         Storage abstraction layer (sync / import & export)
src/content.js         Segment playback logic + input panel
src/panel.css          Panel styles
options/               List / import & export UI
icons/                 Icons (regenerate with scripts/generate_icons.py)
```

## Known limitations

- The end-of-segment check relies on `timeupdate` (~250 ms interval), so it may overshoot by up to ~0.25 s
- Due to the `chrome.storage.sync` quota, you can register roughly up to 1,000 videos
