# V4 interaction effects parity
Status: implemented link-effects candidate; see verification below. Requested: user explicitly asked to retain effects whenever creatures collect links or interact, using both upstream projects.

## Evidence
- AlungranPJ/spider-crawler-extension content.js blob ff00e58c284b20304b311cade8bb7716aa17fec7: target outline, animated silk, impact rings, chip-to-HUD, tightening cocoon, ink/goo alternatives.
- funsaized/cr4wler src/effects.ts blob 2d6b86e2fbdfc435a5d1639dc0331025954c2d70: contact-directed peel/shear/scatter/disassemble/erase, bounded text shards, image tiles and material rim/thread effects, shared grip/settle clock, overlay-only aftermath.
- funsaized/cr4wler src/engine.ts blob 2850a9770fc078acf3de41643c6a9ed19cc492dc and hunt-profiles.ts: acquisition, notice, lock, anticipation, strike, settle, rest.
- Local content.js: arrive, ripChip, drawFx, drawScene. Existing original effects run before sprite drawing; silk uses fixed local (-62 * scale, 0) rather than actual spinneret/contact. Ring and chip start at arrival, not synchronized contact. Existing browser tests verified actions and sprite frames, not effect pixels or cleanup.

## Proposed statechart
idle -> acquire -> approach -> anticipation -> contact -> collect|wrap -> settle -> idle
acquire|approach|anticipation -> cancelled -> idle
any -> disabled -> cleanup
One action identity and clock per interaction; exactly one commit at contact. Preserve current backend contract, target selection, V1 behavior and canonical assets. No automatic link clicking. Use read-only DOM geometry, inert pointer-transparent bounded effects in existing overlay; cancel all timers and effects on stop, target removal, hunt change or navigation. No destructive page edits or new permissions.

## Proposed review journey
Select any V4 variant; approach a local link, show target lock, creature-specific reach/tension, visible impact at contact, then directional text fragments pulled to HUD or tightening cocoon on rejection; settle, release, resume gait. Restore removes visual effects without losing the collected-link record. Other materials (text, images, cards, rules) only on explicitly supported targets, with no cross-origin image read or expanded crawling permissions. Proposed styles: biological silk/peel, mechanical shear/sparks, crystal shards, spectral dissolve, SCORPIO claw/stinger strike. Final palette/anchors validated against each art design. Reduced-motion path uses brief non-moving feedback.

## Acceptance
- All nine variants x collect/wrap, actual contact anchor, shared animation clock.
- No effects on cancelled or uncommitted contacts; one logical action per contact.
- Visible start/impact/settle frames; verify through FHD screenshots and short motion recordings.
- Original effect parity plus overlay-only directional text fragments; separate non-link material scope.
- DOM, link destination, keyboard access and host styles preserved; stop/restore/reflow and reduced-motion tested.
- Bounded effects and no regression in final sustained frame intervals. Earlier animation, dynamic ground/collision and promotion gates remain open.

## Implementation and verification
Status: implemented link-effects candidate; release gates remain open.
V4 loads interaction-effects.js before content.js, including the options
preview and allowlisted backend preview. Nine authored model-space contact
profiles drive anticipation, one contact commitment, collect/wrap, settle,
and cancellation. Existing silk, rings, chip-to-HUD and cocoon effects
remain; new bounded directionally displaced text fragments and individual
impact geometry/colors run in the existing canvas overlay. Reduced-motion
interactions display static target feedback and suppress moving effect
layers and action appendage playback. No new permissions or link clicks.
Contact positions are authored anatomical reference landmarks, not tracked
animated mesh tips. Creature-specific full-body strike/anticipation clips
are not integrated into the browser (SCORPIO existing appendages retained).
Non-link material targeting, actual image/card/rule deformation and
persistent CR4WLER material scars were not added.

Evidence: .design/evidence/v4-effects/summary.json, browser-report.json,
backend-actions.json, reduced/ and interaction-gallery.png. 18 collect/wrap
cases in each motion preference, all 36 exactly-once database records,
36 actual FHD captures, maximum authored contact landmark gap <1px.
Both runs used isolated temporary SQLite databases, no Jev calls, with
settings/crawl-log restored and temporary DOM fixtures reloaded. Every
variant had visible anticipation/contact/collect-or-wrap/settle and stop
cleanup with link text/destination unchanged. Original profile had reduced
motion; full motion tested separately using a temporary media override.
No reported page errors; profile and test backend stopped. Screenshots
are sampled moments, not recordings or sustained performance evidence.
19 focused regression tests passed; final active-target-only cancellation
cleanup and effect ownership correction covered by regression tests after
the browser runs, not separately rerun in browser. Live target-removal/
reflow scenarios, 8-bit effect review, final motion recording, animated
contact geometry and sustained performance remain to verify.
No canonical asset edits or promotion. Existing uncommitted V4 changes
preserved. Repowise unindexed, deslop no TypeScript workspace.


### R2 candidate status (2026-12-01)

Exact native R2 masters and atlases are integrated; animated SCORPIO wrap uses the stinger, reduced motion uses the claw. Browser contact/material/lifecycle/fallback checks pass. See v4-definition-of-done.md and the completion evidence index for the remaining continuous native acceptance and strict performance blockers. No production promotion.
