# V4 definition of done

The approved corrected anatomy and canonical hashes are immutable. Release
readiness and explicit production approval are separate decisions. Never
lower the 16.7 ms p95 requirement to make a result pass.

## Architecture

Keep page-space hunting, planted foot simulation and backend action ownership
in content.js. The native sampler produces hash-linked projection frames;
the packer places a compact interaction motion contract inside each V4
manifest. The renderer selects one pose from the interaction clock and maps
native root, leg and contact coordinates into the page. Effects consume the
same selected pose; they do not independently predict contact. V1 remains
unchanged. No new targets, permissions or automatic navigation.

Alternatives: flatten entire creatures into frames (breaks planted feet and
requires larger atlases); author offsets separately in Canvas (drifts from
native anatomy). Use native samples with segmented rendering. Preserve
stationary feet during the action; front feet and body follow the sampled
delta from the interaction's rest pose. Reject unreachable contacts before
committing rather than teleport the creature or fake a hit.

R1 used claw contact for both actions because its native tail retracted.
R2 corrects the native strike and uses the rendered stinger vertex for
animated wrap. Reduced motion retains static claw contact. The runtime atlas
and contact projections derive from the exact R2 native master.

## Required gates

| Gate | Pass criterion | Evidence |
| --- | --- | --- |
| G1 source protection | All 74 canonical hashes unchanged; saved dirty scene copy; nine paired native sources hashed | canonical verification, checkpoint, contact-projection JSON |
| G2 contact projection | Actual fixed mesh vertices projected for every native interaction frame; runtime/release XY agreement <0.0005 model units; tracked source identities | native sampler and Python regression |
| G3 playback and commit | All nine variants, both actions, shared clock; rendered anchor reaches target within 3 CSS px; exactly one database record; no record for cancelled pre-contact; full motion and reduced motion; V1 fallback | focused Node tests and real browser probes/recordings |
| G4 material reaction | Text, same-origin image, explicitly marked card and rule within existing link targets; bounded overlay-only marks, no content/style/keyboard access changes from new effects; cross-origin safe; restore/cancel | focused and browser tests |
| G5 integration | Removal/reflow, stop, hunt/design change, retro, reduced motion, page reload; no stale overlay or timers; real FHD captures and motion recordings | dedicated managed browser, disposable database, restored settings |
| G6 native motion | Continuous native grounding and collision review; resolved deviations; no new mesh QA errors; render comparison acceptance, not pixel identity | per-frame measurements and visual review |
| G7 provenance | Runtime atlas hashes and corrected release source mapping reconciled; no silent substitution; fallback works | generated manifest/catalog and native evidence |
| G8 performance | Final 600+ intervals per variant with sustained effects, strict p95 <=16.7 ms, projected segment stretch <=5%, no frame/correction regressions | actual browser measurement, raw intervals |
| G9 delivery | Targeted tests/lint/build, review diff, scoped commit; release remains staged until explicit user promotion approval | test output, Git commit, approval |

Each gate is open until fresh evidence from the final candidate supports it.
G1/G2 native sampling can pass independently of G3 browser contact. A
successful unit test cannot substitute for a browser or visual gate.


## R2 candidate evidence — 2026-12-01

Native R2 is isolated in the sibling Blender workspace at
`blender/refined/v4-release/r2`; originals and all 74 canonical hashes remain
unchanged. At 48 Hz, 4,650 sampled poses have zero grounding failures and zero
major-part collision pairs. All nine mesh QA reports pass. Nine fresh
Eevee/Cycles render pairs and nine reconstruction sheets were visually
reviewed, together with three changed-clip sheets. Engine silhouette IoU
ranges from 0.9597 to 0.9952. This is sampled evidence, not continuous
collision certification or user visual approval. G6 remains open.

The exact R2 candidate passes full/reduced contact, material, lifecycle,
retro, fallback and provenance checks. Each motion mode commits 36 actions
exactly once; maximum contact gap is 0.217269 px, with zero rendered-vertex
gap. Sustained measurements cover 108 further actions and 924–1,032 active
effect intervals per variant. Every RAF/effect p95 is 16.800 ms; the visible
inactive baseline is also 16.800 ms. G8 fails the unchanged 16.7 ms limit.
No threshold adjustment or promotion is authorized.

Evidence is selected explicitly in `.design/evidence/v4-completion/index.json`.
Failed R2 runs remain preserved: mx4eflg5 (capture stall), mx4el2bh and
mx4eqitq (unexpected scale changes). The passing runs use an inert options
controller and a dedicated disposable QA profile. The original profile
configuration was restored. Test/lint/build output is in r2-validation.log.

## Locomotion speed synchronization

The speed control now retimes the entire locomotion simulation rather than
changing translation, swing duration, and appendage playback independently.
A single accumulated, scaled delta drives body translation, turning, IK
swing progression and secondary motion. The existing reach constraints,
stance thresholds, anatomy and atlas sources remain unchanged. The
follow-target interpolation uses a time-based coefficient. Reduced motion
applies its existing 0.6 multiplier to the whole gait.

```mermaid
stateDiagram-v2
    Idle --> Walk: target assigned
    Walk --> Walk: speed adjustment / retain pose and phase
    Walk --> Anticipate: target and stance aligned
    Anticipate --> Collect: native contact
    Collect --> Idle: settle or next target
    Anticipate --> Idle: invalid target
```

Contact and host-page effect deadlines intentionally remain on real time.
No native action or mesh is re-baked just to change playback rate.

At 0.5x / 1x / 2x the nominal swing durations are 240 / 120 / 60 ms.
All nine R2 variants passed 27 live speed cases; report
`.design/evidence/v4-completion/mx4govhh/report.json` records RAF timestamps,
actual foot phases, body positions and candidate hashes. The regression
tests also exercise a mid-stride rate change and reduced-motion timing.
Prior release browser reports belong to the previous candidate and cannot
be reused to certify the updated runtime. Native acceptance, strict
performance and production promotion remain outstanding.
