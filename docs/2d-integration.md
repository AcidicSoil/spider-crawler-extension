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
