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

The native SCORPIO Tail Strike currently retracts the stinger behind the
body. A forward strike requires a native motion correction and projection
review; do not report a stinger hit merely because a tail sprite plays.
The first pass uses claw contact for both actions and the native tail as
secondary motion.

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
