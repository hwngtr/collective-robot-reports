# 001 — Unify route-out easing on the site ease token

- **Status**: DONE (executed in the /animate step of the animation chain)
- **Commit**: 8941a52 (written against the working tree of the animation chain; line refs verified at write time)
- **Severity**: LOW
- **Category**: Cohesion & tokens (AUDIT.md §2 Easing & duration, §7 Cohesion)
- **Estimated scope**: 1 file, 1 line

## Problem

Every UI transition in src/styles.css uses the site token var(--ease)
(src/styles.css:39, cubic-bezier(0.22, 1, 0.36, 1)) except the route exit,
which carries a one-off material curve. Two curves for the same job make
the exit feel subtly unrelated to everything else on the page.

Current code (src/styles.css, ::view-transition-old(root)) verbatim:

    animation: route-out 100ms cubic-bezier(0.4, 0, 0.2, 1) both;

The route-in rule directly below already uses the token:

    animation: route-in 150ms var(--ease) both;

## Target

    animation: route-out 100ms var(--ease) both;

Duration unchanged (100ms exit, under the 300ms UI budget). cubic-bezier
(0.22, 1, 0.36, 1) is a strong ease-out; exits use ease-out per AUDIT.md §2.

## Repo conventions to follow

- All small UI transitions use var(--ease), e.g. src/styles.css .rfl-seg:
  transition: background 120ms var(--ease), color 120ms var(--ease);
- The drawer is the documented exception with its own curve
  cubic-bezier(0.32, 0.72, 0, 1) (AUDIT.md --ease-drawer). Do not touch it.

## Steps

1. In src/styles.css find the ::view-transition-old(root) rule (grep -n
   'route-out' src/styles.css; expect it near the other view-transition
   rules). Replace cubic-bezier(0.4, 0, 0.2, 1) with var(--ease) in the
   animation declaration only.
2. Change nothing else in the file.

## Boundaries

- Do NOT touch the drawer curves (.rfl-popup / .rfl-backdrop, 500ms
  cubic-bezier(0.32, 0.72, 0, 1)) — documented exception.
- Do NOT change durations, keyframes, or the viewTransition setting in
  src/entry.ts.
- Do NOT add new easing tokens.
- If the declaration text differs from the excerpt above (drift), STOP
  and report instead of improvising.

## Verification

- **Mechanical**: npx tsc --noEmit passes; npx vite build passes.
- **Feel check**: navigate index -> any report and back; the exit should
  feel identical in character to the entrance (same curve family). In
  DevTools Animations panel at 10% playback, route-out and route-in
  should show the same easing shape.
- **Done when**: grep shows cubic-bezier(0.4, 0, 0.2, 1) nowhere in
  src/styles.css and route-out uses var(--ease).
