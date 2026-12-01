# Articulated 2D designs

Approved scope: nine bundled Blender exports, native Canvas, design selection
in popup/settings and preview in settings. No GLB, external package upload,
new framework, browser permission, backend decision, or navigation change.

## User journey

Choose Spider and a Blender design under Design. The overlay changes once the
atlas decodes, preserving position, hunt, activation and logs. Choose Original
to restore the procedural renderer. Octopus/slime keep their existing renderer.
The design retains its baked colors; skin colors still control effects/HUD.
Both existing smooth and 8-bit modes work. A failed load falls back to Original
without overwriting the saved selection.

## Design

`shared.js` owns the stable bundled catalog and saved `design` setting.
`sprite-renderer.js` validates the manifest, loads only the selected atlas,
builds a projected rest rig and draws parts using solved hip/knee/foot positions.
`content.js` owns the selected asset lifecycle, page-space IK and hunt state.
It re-plants legs on appearance changes without rebuilding the crawler state.
SCORPIO-7 uses sampled claw/tail layers for collect, wrap, walk and idle;
its walking legs use the same live IK as the spiders.
A whole-creature WebP would detach the feet from the page; a WebGL renderer
would add an unnecessary runtime dependency. Neither is used.

```mermaid
stateDiagram-v2
    [*] --> Procedural
    Procedural --> Loading: valid bundled design selected
    Loading --> Active: manifest validated and images decoded
    Loading --> Fallback: load fails
    Loading --> Loading: newer selection cancels old load
    Active --> Loading: new design selected
    Active --> Procedural: Original or another creature
    Fallback --> Loading: selection changes or tab restarts
    Loading --> Disposed: tab disabled
    Active --> Disposed: tab disabled
    Procedural --> Disposed: tab disabled
    Disposed --> Procedural: tab enabled
```

## Gates

1. Check every bundled manifest and atlas against source hashes.
2. Test loading, invalid input, cancellation, rig and segment transforms.
3. Test selection and existing tab lifecycle/hunt behavior.
4. Verify actual extension in an isolated desktop browser at 1920x1080.
   Keep existing profiles and servers untouched.
5. Record results and remaining limitations. Do not promote a WebGL path.

## Implementation and evidence

Bundled assets: `assets/designs/catalog.json` and nine manifest/preview/atlas
directories. All ten atlas files match their exported SHA-256 hashes.
The renderer uses the existing Canvas context; no runtime dependencies were
added. Only the selected design's bitmaps are decoded. A selection change
aborts the old request and releases its decoded bitmaps. The original
procedural renderer remains the default.

The isolated PPM profile rendered all nine designs in Chromium at
1920×1080, with nonempty canvas pixels and active design IDs. Verified
settings previews, persisted design choices, Original, octopus, slime,
SCORPIO-7 8-bit mode, invalid-ID fallback, rapid selection changes and
deactivation. The extension's own local playground logged four finds
and six wraps with SCORPIO-7; no live crawl database was used. The
pre-correction gallery exposed inherited canvas shadows; clearing shadow
state resolved this, and Ballista was rechecked in the actual browser.
The final targeted Node run passed 29 tests and the backend preview
route test passed. No browser console errors were reported during the
recorded scenarios. Both the disposable profile and its project server
were stopped.

Evidence: `.design/evidence/2d-sprites/` contains per-design screenshots
and observed Canvas state. `browser-review.png` is the pre-shadow-fix
gallery; `ballista-final.png` and `ballista-final-crop.png` show the
corrected render. No FPS or browser memory benchmark was performed.
At extreme stride/turn poses, projected limbs may stretch to follow
the existing IK targets; the top-down scorpion tail remains foreshortened.
External/custom package upload and native 3D rendering are out of scope.

## V4 pose-sampled integration (development candidate)

The V4 bundle is isolated under assets/designs-v4 (schema 2); V1 remains
unchanged. The selected design loads V4 first, with cancellation-aware
V1 fallback on load failure. The original procedural renderer remains
available. No change to page navigation, gait solver, or Jev behavior.
For a limb, select the native sprite whose projected endpoint distance
best matches its current page-space length, then transform axially
while preserving width at the creature's overall display scale.
The schema 1 path retains the original uniform transform. Backend
preview routes allowlist both asset versions. PNG atlases remain local,
versioned, bounded, and loaded only for the selected design.

479 sprites / nine pages / 3,932,883 atlas bytes. All nine atlas hashes
verified. 25 focused Node tests and one backend route test passed.
At 1920x1080 in the dedicated managed Chromium profile all nine
designs loaded schema 2, reported active, and rendered nonempty pixels.
Observed p95 rAF intervals 16.7–16.8ms (45 intervals per design).
Eight designs were walking at the observation point; Amethyst was idle.
No page errors reported. Test used the existing local dashboard with
link targets temporarily removed and Jev disabled; settings restored,
dashboard reloaded, and test profile stopped. Wikipedia was blocked by
a CAPTCHA and was not used. Screenshots and measured state:
.design/evidence/v4-sprites/. This is a short smoke check, not a
sustained or isolated renderer benchmark; strict 16.7ms target not
demonstrated on all variants. Arbitrary live reach, frame switching,
SCORPIO action playback, render-engine comparison, remaining native
ground/UV warnings and promotion remain open. Do not claim runtime
5% coverage outside the sampled native pose domain. V1 fallback path
is retained, but fault injection of actual V4 loading remains outstanding.

No third-party runtime dependency added. Modern web guidance consulted:
performance, versioned static assets and avoiding unnecessary loads.
Deslop workspace detection failed (plain JS project); Repowise unindexed.

Capture limitation: page CSS viewport was 1920x1080, but headed CDP
screenshot output was 1908x878. Gallery uses approximate state-centered
crops, not full FHD screenshot proof. Both test browser and project
server were stopped.

## V4 release verification — bounded gait

Real SCORPIO collect/wrap testing initially found 809 of 6,720
segment draws over 5%, worst 33.45%. The page knee solver clamped the
distance but drew toward an unreachable foot. V4 now clamps swing
placement to the same reachable annulus before planting, schedules
recovery for unreachable planted targets, and retains a render guard.
Reachable planted feet are unchanged. Prefer the rest sprite while
it meets the 5% budget to avoid unnecessary discrete switches.
V1/procedural gait and navigation behavior remain on their prior path.

Three new focused regression cases reproduce the failure and pass;
14 focused Node tests pass after the final gait change. Nine final
180-interval speed-2 runs and a separate real SCORPIO action run
verify 35,056 segment draws, maximum 4.81% residual scaling, no
over-budget segments, no observed sample switching, and no planted
visual corrections in the nine-model run. Final action test exercised
all twelve claw/stinger frames and all twelve snap/tail-strike frames
and recorded two bites and one wrap in a disposable database. Network
fault injection verified schema 1 fallback. Four earlier test log
entries removed; final test restored its crawl-log snapshot and
settings. Dedicated profile and servers stopped. No page errors.

The 600-interval-per-design sustained runs preceded the final swing
planner change; the final 180-interval-per-design run is shorter.
Both reached p95 16.8ms at worst, narrowly missing the strict 16.7ms
gate. Earlier capture issue resolved: nine actual 1920x1080 screenshots.
Evidence: .design/evidence/v4-release/summary.json, planner-stress.json,
final-action-report.json, final-fallback-report.json, browser-report.json.
No canonical promotion or commit/push performed.


### R2 candidate status (2026-12-01)

Exact native R2 masters and atlases are integrated; animated SCORPIO wrap uses the stinger, reduced motion uses the claw. Browser contact/material/lifecycle/fallback checks pass. See v4-definition-of-done.md and the completion evidence index for the remaining continuous native acceptance and strict performance blockers. No production promotion.
