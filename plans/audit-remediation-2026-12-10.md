# Audit remediation: 2026-12-10

Source: `vgu_collective_robotics_repo_audit_report.md` (independent audit of
`hwngtr/collective-robot-reports` against the 16 VGU lecture PDFs and primary
literature).

Definition of done: every P0/P1/P2 item is fixed with numerical or browser
evidence matching the audit's predicted correct values, verified false, or
explicitly deferred. `tsc` and production build pass; live site verified after
deploy.

## Units

- U1 DWA (`dwa.ts`): convex weights (slider capped at 0.58, score clamped),
  VMAX 0.95, WMAX pi/2, admissible = horizon-clear + linear and rotational
  braking within arc-length reach.
- U2 MCL (`02.ts`): kidnap applied mid-run at floor(steps/2); particle and KF
  prediction use signed trueDir. KF door update kept as the teaching model
  (single-Gaussian pull to nearest mode); the audit's continuous-update
  variant would change the pedagogy, so only the motion bug is fixed.
- U3 BEECLUST (`04.ts`): y init/clamp [14, h-14]; half-wait ring at
  sigma*sqrt(ln2) drawn as ellipse, omitted for dim lamps; lamp flip
  continues robot state at tick 110 instead of restarting.
- U4 Halloy (`04.ts`): Cn = 16 - M (total group held at 16); deterministic
  mean-field wording.
- U5 DD (`dd.ts`): defaults swapped to L4 G2 (Right 6, Left 4); G1-G5 preset
  radio from L4 p.22 (track 0.3 m, so half-track l = 0.15).
- U6 PF + banana sigma points: rho unit cm; UKF sigma points rendered.
- U7 formulas/03: drift caption Phi=1.0 to match code; phase/traj summaries
  and content captions rewritten; Buffon rescaled to cm, probe lines removed,
  crossings renamed k.
- U8 content text: Schmickl/Hamann attribution; OCR note corrected; Halloy
  12+4 counts and captions; PDE 1/2 factor and phi rename plus slide-bug
  callouts; locust bias fix; Buffon k/n separation; L13 citation pp.29-30;
  RHINO 95 cm/s; Wavefront 8-connected clarification; omitted-syllabus note.
- U9 verification: Python replication (Halloy outputs, DWA weight scan,
  drift roots, bee bounds), tsc/build, browser probes per figure.
- U10 deploy, vault sync, commit, push.

Deferred by design: new interactive figures for SLAM, synchro-drive, Arrow's
theorem, UCB1 partitioning, and phonotaxis. These are syllabus-expansion
chapters, not defects; the omitted-topics note (U8) records them honestly.

## Round 2 (auditor recheck of b72b977)

- MCL: steps slider 12-16 (default 12), kidnap at steps-5, injection before
  weighting. Python mirror and live aria agree: 8% gap 1 m, 0% gap 57 m at
  steps=12 (also passing at 14 and 16).
- BEECLUST: labels/ring derive from the lamp actually sensed at the current
  tick; flips only for P3/P4 from the P2 default (P1 no longer backwards).
- PDE: stopping rate written phi(rho) in prose and both equations; callout
  corrected (density-dependent collision frequency is the nonlinearity).
- Buffon: step cap raised to 1364; slider live to 1500 cm (crossings and
  estimate change; frame times stay at vsync).
- DWA: slider max 0.55 (every grid point reachable, weights sum to 1);
  objective comment aligned with code; admissibility limit is the
  arc-collision distance.
- DD: active presets disable and sync the sliders including numeric
  readouts; content half-track corrected to l = 0.15 m (track 0.3 m).

## Round 3 (auditor recheck of aa42eb5, zero criticals)

- MCL steps slider back to min 0 (default 12) so the caption walkthrough
  works (steps=1 keeps 3 hypotheses, steps=2 collapses to the true door);
  kidnapAt changed to floor(0.6*steps), which separates 8% from 0% at every
  setting in 12-16 with no seed dips (steps=15 included).
- PDE wake-up terms now carry phi(rho(r, t-w(r))) in both equations, so the
  pair conserves mass; loss terms carry phi(rho(r, t)).
- DD preset sync dispatches input without bubbling, so readouts still
  update with no re-entrant redraw cascade.

## Round 4 (auditor recheck of 3218ed0, zero critical/high)

- Caption step numbers corrected: the split is the initial door sense and
  the collapse lands as the robot reaches x = 42 m, with no per-step claim.
