# Collective Robot VGU - research reports

Four Distill-style research reports built from the Collective Robotics lecture
notes, with interactive canvas figures. The site is a Foldkit + Effect app
bundled by Vite.

https://reports.hwngtr.dev/

## Requirements

- Node.js 20 or newer
- npm

## Run locally

```sh
npm install
npm run dev
```

## Build

```sh
npm run build        # site into dist/
npm run build:vault  # build, then inline everything into one self-contained dist/index.html
```

The inlined build works from `file://` and needs no network: the fonts are
embedded and there are no external assets.

## Checks

```sh
npm run typecheck
```

## Deploy

`wrangler.jsonc` points the Worker at `reports.hwngtr.dev`.

```sh
npx wrangler deploy
```

## Layout

- `src/content/` - the four reports as typed blocks
- `src/figures/` - canvas figures, the drawing kernel and the storyboard host
- `src/view.ts` - page rendering
- `src/styles.css` - design tokens and layout
- `tools/inline-dist.mjs` - inlines the built assets into one HTML file
