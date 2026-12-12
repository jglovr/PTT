# Purple Team — Twitch Intermission Visualizers

Three passive, UI-free Three.js intermission/coming-soon graphics built for OBS Browser Sources on `#5e17eb` purple with a subtle 30% `8×8` JPEG compression filter.

## Versions

- **`index.html`** — Minimalist DVD screensaver glide with tight path-following drop shadow & echoes (instant phrase swap on wall impact).
- **`trail.html`** — Frozen Windows-popup stepped stamp trail that slowly fades back into `#5e17eb` purple.
- **`feedback.html`** — Large bold text with a ping-pong framebuffer infinite hazy video-feedback tunnel and slow organic wobble/tilt.

## Run Locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

Includes a GitHub Actions workflow (`.github/workflows/deploy.yml`) to auto-publish all three pages to GitHub Pages on push to `main`.
