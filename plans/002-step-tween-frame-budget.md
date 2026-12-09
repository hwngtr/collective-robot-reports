# 002 — Cap figure step-tween redraws with t-quantization

- **Status**: DONE (executed in the /animate step of the animation chain)
- **Commit**: 8941a52 (written against the working tree of the animation chain; line refs verified at write time)
- **Severity**: LOW
- **Category**: Performance (AUDIT.md §5 Performance)
- **Estimated scope**: 1 file, ~8 lines

## Problem

Storyboard stepping tweens the story parameter over 350ms and redraws the
full canvas simulation on every animation frame (src/figures/host.ts,
#animateTo). Heavy figures recompute their whole simulation per redraw
(e.g. 500 Monte Carlo samples in src/figures/02.ts banana draw, full MCL
replay per redraw). At 120Hz that is up to ~42 recomputations for one
step click; the visible difference between adjacent frames is below what
the eye can use. Current code verbatim (src/figures/host.ts #animateTo):

    const duration = 350
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2
      this.#displayT = from + (target - from) * eased
      this.#figure?.redraw()

## Target

Same 350ms duration and same easeInOutCubic curve (on-screen movement
takes ease-in-out per AUDIT.md §2), but redraw at most once per 0.02 of t:

    let lastDrawnT = Number.NaN
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2
      this.#displayT = from + (target - from) * eased
      if (progress === 1 || Number.isNaN(lastDrawnT) || Math.abs(this.#displayT - lastDrawnT) > 0.02) {
        lastDrawnT = this.#displayT
        this.#figure?.redraw()
      }

Keep the existing completion branch (progress === 1 sets displayT = target
and redraws) consistent with the snippet: the final frame must always draw.

## Repo conventions to follow

- Retarget-from-current-t behaviour in #animateTo is documented in the
  method comment (src/figures/host.ts, #animateTo doc comment) — preserve
  it exactly; interruption correctness was verified by probe.
- Keyboard steps are instant by design (step(delta, true) path) — do not
  route them through the tween.

## Steps

1. In src/figures/host.ts #animateTo, add the lastDrawnT declaration
   before const tick, and wrap the this.#figure?.redraw() call inside
   tick exactly as in Target. Keep every other line identical.
2. Confirm the progress === 1 completion path still redraws at target.t
   (the existing else branch sets displayT and redraws; keep it).

## Boundaries

- Do NOT change duration (350), the easing formula, or step() call sites.
- Do NOT touch figure draw functions or add caching inside them.
- Do NOT change the instant keyboard path.
- If #animateTo text differs from the Problem excerpt (drift), STOP and
  report instead of improvising.

## Verification

- **Mechanical**: npx tsc --noEmit passes; npx vite build passes.
- **Feel check**: click Next frame on the banana figure (report 02) a
  few times; motion should look identical (quantization step 0.02 is
  invisible at 350ms). Rapid-click next/next/prev mid-tween still lands
  on the correct frame (existing interruptible behaviour). DevTools
  Performance panel: during one step tween, redraw count drops from
  ~21-42 to at most ~18 (one per 0.02 t plus first/last).
- **Done when**: step tween visual result unchanged, redraws quantized,
  keyboard steps still instant, click steps still tween.
