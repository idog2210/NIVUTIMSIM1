# Terrain Simulator Gameplay Parity — Spec

## Why

`Terrain3DSimulatorTerrainPrototype01` ("Terrain") and `NIVUTIMSIM1` ("Nivutim" / מצפן השטח) are sibling
terrain-engine projects under the same parent effort. Terrain is a free-exploration terrain viewer built on
react-three-fiber. Nivutim is a land-navigation trainer built on a hand-rolled Three.js engine
(`src/engine/`) with no react-three-fiber. The request: bring Nivutim's *gameplay mechanics* — player
movement, mouse/keyboard controls, and specific physics/graphics rules (light-ray hits, object placement,
water movement, other physics) — into line with Terrain's, **without changing Nivutim's content** (missions,
terrain data, curriculum text, translations).

Because the two projects have different architectures, "port" means matching formulas/behavior, not copying
files.

## Decisions (confirmed with the product owner, 2026-09-01)

1. **Water scope.** Port Terrain's animated water shader/physics (waves, flow-mapped ripples, Fresnel
   reflectivity, depth-driven color, foam, wading speed penalty), but apply it only to
   `ChannelNetwork.majorChannels` (Strahler order 0 — the network's principal streams). Most of Nivutim's
   ~470 procedurally carved channels stay dry wadis: reading a dry riverbed from a ridge is a deliberate
   land-navigation terrain-reading exercise and must not be erased map-wide.
2. **Jump.** NOT added. Nivutim stays ground-locked. Terrain's Space-bar jump/gravity is explicitly excluded
   because it would let a trainee bypass slope-blocking (`MAX_APPROACH_SLOPE_DEGREES` /
   `MAX_LOCAL_SLOPE_DEGREES`), which exists specifically to teach realistic route-finding around obstacles.
3. **Movement/camera control scheme for free-roam missions** (`mode==='play' && mission.movement==='free'`):
   full parity with Terrain — the mouse drives heading (walking direction) directly, and `A`/`D` +
   `ArrowLeft`/`ArrowRight` strafe relative to the current view instead of rotating heading. Quoting the
   product owner: "בניווטים זה צריך לעשות סימולציה לניווטים רגליים, לא בטנק, אני רוצה שהתנועה תהיה זהה לזאת
   בסימולטור שטח" (this must simulate foot navigation, not tank movement — movement should be identical to
   the terrain simulator). `movement==='static'` (academy/identification) missions are **unaffected**: they
   already route mouse yaw directly to `heading` and never translate, so nothing about them changes.

## Non-goals (explicitly out of scope)

- No changes to mission content, terrain JSON, translations, or curriculum text — **except** the minimal
  onboarding/debrief copy that literally names which key does what (Task 1), which decision 3 makes
  factually wrong and must be corrected to stay truthful. No other wording changes.
- No changes to Nivutim-only pedagogical systems: fatigue, passive compass drift, the Tobler hiking-speed
  model, trail speed bonus, pace-count/step-length model, gamepad support. These are training content, not
  the "gameplay mechanism" the request targets, and several research subagents flagged them as intentional
  design, not gaps.
- Terrain's circular wander-boundary + visible fence (guided-tour-only feature) is **not** ported — Nivutim
  has no mission concept equivalent to Terrain's guided concept tour.
- Vertical look-pitch clamp, default mouse sensitivity, FOV run-kick, and camera-bob lateral sway are **not**
  changed — treated as intentional Nivutim behavior (azimuth-strip usability, motion-sickness gating,
  step-counter sync respectively), not gaps to close.

## Scope (from the Terrain-vs-Nivutim parity research, 2026-09-01)

1. **Movement & camera control** (decision 3): mouse drives heading; `A`/`D`/arrows strafe in free-roam;
   static missions untouched; the passive drift mechanic keeps working under its new option name.
2. **Collision**: rocks and trees become solid (push-out on overlap); short rocks are climbable (the ground
   height smoothly rises onto them). Today the player can walk through all scatter geometry.
3. **Rock placement**: cluster small/large rocks into jittered outcrop groups instead of independent
   singles, matching Terrain's placement rule.
4. **Rendering physics**: terrain chunks cast shadows onto each other/themselves (currently off everywhere,
   even though Nivutim's own code comments call terrain self-shadowing "the strongest visual cue for
   identifying bumps and gullies"); the post-processing grade pass currently hard-clips HDR to `[0,1]`
   *before* tone-mapping runs, destroying the Bloom pass's HDR headroom on the sun disc and torch — reorder
   so ACES tone-mapping runs first, exactly like Terrain's effect chain.
5. **Water**: a new animated water mesh/shader over major channels only (geometry, waves, flow-mapped
   ripples, Fresnel reflectivity, depth-driven color/alpha, foam, glint), plus a wading/submersion walking
   -speed penalty reusing the same water-surface data.

## Reused Terrain constants (exact values, ported for behavioral fidelity)

| Constant | Value | Used by |
|---|---|---|
| `PLAYER_COLLISION_RADIUS_METERS` | `0.35` | collision push-out |
| `STEP_HEIGHT_METERS` | `0.65` | climbable-rock threshold |
| `ROCK_COLLIDER_RADIUS_FACTOR` | `0.8` | rock collider radius |
| `TRUNK_COLLIDER_RADIUS_FACTOR` | `1.15` | tree collider radius |
| collider resolve iterations | `4` | push-out convergence |
| water clearance above bed | `0.25` m | water surface height |
| water flow-speed clamp | `[0.55, 1.7]` | ripple/wave/foam speed |
| wading depth→speed anchors | `[0,1.0] [0.12,0.925] [0.45,0.8] [0.7,0.65] [1.0,0.475] [1.3,0.325]` (floor beyond) | wading speed |
| water base color | `(0.05, 0.16, 0.19)` | water material |
| water roughness / metalness | `0.18 / 0.05` | water material |
| water envMapIntensity | `1.45` | water material |
| vertex wave formula | `sin(v·0.9 − uTime·flow·2.2)·0.05 + sin(v·2.3 − uTime·flow·3.6 + 1.7)·0.02` | water vertex shader |
| grade-pass exposure | `1.02` | tone-mapping fix |

Constants with no Terrain equivalent (new, judgment calls made during planning, documented inline where
defined): `CLUSTER_JITTER_METERS = 3.6` and cluster-count logic (ported from Terrain's `ImprovedRocks.tsx`
verbatim), `WATER_REFERENCE_HALF_WIDTH_METERS = 6` (Nivutim's channel half-widths are hydrology-simulated,
not Terrain's synthetic noise-based taper, so flow speed is re-derived from real channel width instead of
porting Terrain's width-noise model).
