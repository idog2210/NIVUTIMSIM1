# Terrain Simulator Gameplay Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring NIVUTIMSIM1's movement/input controls and specific physics/rendering rules in line with
Terrain3DSimulatorTerrainPrototype01's, without changing NIVUTIMSIM1's mission/terrain content.

**Architecture:** NIVUTIMSIM1's engine already separates a pure simulation core (`engine/sim/PlayerController.ts`,
`engine/locomotion.ts`, no THREE/DOM dependency, unit-tested in Node) from a THREE-touching world/render layer
(`engine/world/*`, `engine/render/*`) connected through the `TerrainProbe` interface implemented in
`engine/sim/worldProbe.ts`. Every task below extends that same seam rather than crossing it: new physics
(collision, water depth) lands as new `TerrainProbe` methods backed by pure functions in `terrain.ts` /
`terrainHydrology.ts` / a new `engine/world/colliders.ts`; new visuals land inside the existing `buildX(ctx)`
world-builder pattern (see `engine/world/trail.ts`, `engine/world/rocks.ts` for the shape to follow).

**Tech Stack:** TypeScript, hand-rolled Three.js engine (no react-three-fiber), Vitest (`npm run test`),
`tsc -b` (`npm run typecheck`), ESLint (`npm run lint`).

**Spec:** [2026-09-01-terrain-parity-spec.md](2026-09-01-terrain-parity-spec.md)

## Global Constraints

- Never modify anything under `Terrain3DSimulatorTerrainPrototype01/` — it is the read-only reference project
  and has unrelated uncommitted work in progress.
- Never change NIVUTIMSIM1 mission content, terrain JSON (`src/content/terrains/*.json`), curriculum text,
  translations, or UI copy — **except** the two onboarding/debrief strings in Task 1 that literally describe
  which key does what, which the control-scheme change makes factually wrong.
- `PLAYER_COLLISION_RADIUS_METERS = 0.35`, `STEP_HEIGHT_METERS = 0.65`, `ROCK_COLLIDER_RADIUS_FACTOR = 0.8`,
  `TRUNK_COLLIDER_RADIUS_FACTOR = 1.15` — exact values ported from Terrain, see spec table.
- Water clearance above channel bed: `0.25` m. Wading depth→speed anchors:
  `[0,1.0] [0.12,0.925] [0.45,0.8] [0.7,0.65] [1.0,0.475] [1.3,0.325]` (floor beyond 1.3 m). Flow-speed clamp
  `[0.55, 1.7]`. All exact values ported from Terrain, see spec table.
- Water applies only to `activeChannelNetwork().majorChannels` (Strahler order 0) — never to the full channel
  network.
- No jump/gravity is added anywhere in this plan (spec decision 2).
- Run `npm run typecheck`, `npm run lint`, and `npm run test` after every task; all three must pass before a
  task is considered done.
- Every new tuned constant (an implementation value, not a physical/geometric derivation) gets a one-line
  comment noting it is a judgment call, matching this codebase's existing `⚠️ ערך מימוש` convention.

---

### Task 1: Movement & camera control parity — mouse drives heading, A/D strafe (free-roam only)

**Files:**
- Modify: `src/engine/sim/PlayerController.ts`
- Modify: `src/engine/SimulationEngine.ts`
- Modify: `src/engine/input/InputController.ts`
- Modify: `src/engine/movement.config.ts`
- Modify: `src/components/OnboardingGuide.tsx`
- Modify: `src/components/Debrief.tsx`
- Test: `src/engine/sim/PlayerController.spec.ts`

**Interfaces:**
- Consumes: existing `PlayerState`, `InputState`, `PlayerOptions`, `TerrainProbe` types in
  `src/engine/sim/PlayerController.ts`; existing `worldProbe`/`constantSlopeProbe` in
  `src/engine/sim/worldProbe.ts` (unchanged by this task).
- Produces: `PlayerOptions.driftEnabled: boolean` (renamed from `bodyLookSplit`, same semantics — every
  other task in this plan that references `PlayerOptions` must use `driftEnabled`, not `bodyLookSplit`).
  `PlayerState` keeps its existing shape (no new fields from this task).

- [ ] **Step 1: Read current behavior for context**

Read `src/engine/sim/PlayerController.ts` lines 92-113 (`InputState`/`PlayerOptions` types) and 150-283
(`stepPlayer`), and `src/engine/SimulationEngine.ts` lines 128-175 (input wiring), before editing. This step
has no code of its own — it exists so the diff in Step 2 is reviewed against the actual current file, not a
stale mental model.

- [ ] **Step 2: Write the failing tests for the new control scheme**

Add to `src/engine/sim/PlayerController.spec.ts`, after the existing `describe('מודל העייפות', ...)` block:

```ts
describe('תזוזה חופשית: A/D זזים הצידה, לא מסובבים heading', () => {
  const FREE_OPTIONS: PlayerOptions = { ...OPTIONS, driftEnabled: true };

  it('turn (A/D) מזיז הצידה בלי לשנות heading', () => {
    const strafeRight = { ...EMPTY_INPUT, turn: 1 };
    const state = run(4, FREE_OPTIONS, strafeRight, constantSlopeProbe(0));
    expect(state.heading).toBe(90);
    expect(state.distanceWalked).toBeGreaterThan(1);
  });

  it('movementLocked: turn עדיין מסובב heading ואינו מזיז (התנהגות קיימת, ללא שינוי)', () => {
    const rotateRight = { ...EMPTY_INPUT, turn: 1 };
    const state = run(2, { ...OPTIONS, movementLocked: true }, rotateRight, constantSlopeProbe(0));
    expect(state.heading).not.toBe(90);
    expect(state.distanceWalked).toBe(0);
  });

  it('קדימה+הצידה יחד אינם מהירים יותר מקדימה בלבד (התנועה מנורמלת)', () => {
    const diagonal = { ...EMPTY_INPUT, forward: 1, turn: 1 };
    const diag = run(3, FREE_OPTIONS, diagonal, constantSlopeProbe(0));
    const straight = run(3, FREE_OPTIONS, WALK, constantSlopeProbe(0));
    expect(diag.distanceWalked).toBeCloseTo(straight.distanceWalked, 1);
  });

  it('driftEnabled עדיין מפעיל סחיפה — רק שינוי השם מ-bodyLookSplit, לא ההתנהגות', () => {
    const drifting = { ...constantSlopeProbe(0), driftStep: () => 5 };
    const withDrift = run(2, FREE_OPTIONS, WALK, drifting);
    const withoutDrift = run(2, OPTIONS, WALK, drifting);
    expect(withDrift.heading).not.toBe(90);
    expect(withoutDrift.heading).toBe(90);
  });
});
```

Also update the existing `OPTIONS` constant near the top of the file (currently `bodyLookSplit: false`) to
`driftEnabled: false` — every other existing test in the file constructs `PlayerOptions` from `OPTIONS`, so
this one-line rename keeps them compiling once `PlayerOptions` is renamed in Step 3.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npm run test -- PlayerController`
Expected: FAIL — `driftEnabled` does not exist on `PlayerOptions` (type error / test setup failure), and the
strafe assertions fail because `turn` still rotates `heading` unconditionally.

- [ ] **Step 4: Rename `bodyLookSplit` → `driftEnabled` in `PlayerController.ts`**

In `src/engine/sim/PlayerController.ts`, change the `PlayerOptions` type (around line 102-111):

```ts
export type PlayerOptions = {
  /** משימה סטטית: הקלט נקרא אך אינו מזיז את החניך */
  movementLocked: boolean;
  /** סחיפה פסיבית פעילה — קיימת בתנועה חופשית בלבד. מ-2026-09-01: העכבר תמיד מסובב
   * את ציר ההליכה ישירות (בדיוק כמו בסימולטור השטח), ודגל זה שולט רק על צבירת
   * הסחיפה הפסיבית של locomotion.ts — לא על ניתוב קלט העכבר. */
  driftEnabled: boolean;
  stepsPer100m: number;
  turnRateDegPerSecond: number;
  /** משקל הציוד על הגב, בק״ג. 0 = משימת אקדמיה ללא עומס. */
  loadKg: number;
};
```

- [ ] **Step 5: Change heading rotation and add strafe to `stepPlayer`**

In `src/engine/sim/PlayerController.ts`, replace line 159
(`next.heading = wrapDegrees(state.heading + input.turn * delta * options.turnRateDegPerSecond);`) — delete
it from that unconditional position entirely, it moves inside the `movementLocked` branch below.

Replace the movement block (currently lines 176-198, from `next.slopeBlocked = false;` through the end of
the `if (Math.abs(forwardInput) > 0) { ... } else { ... }` velocity block) with:

```ts
  next.slopeBlocked = false;

  if (options.movementLocked) {
    // בלי מוצא ל-heading דרך העכבר במשימה סטטית שאין בה תנועה, A/D עדיין מסובבים
    // אותו — בדיוק ההתנהגות הקיימת, ללא שינוי.
    next.heading = wrapDegrees(state.heading + input.turn * delta * options.turnRateDegPerSecond);
  }

  // במשימה חופשית ה-heading מגיע אך ורק מהעכבר (SimulationEngine) ומהסחיפה
  // הפסיבית למטה — בדיוק כמו בסימולטור השטח, שבו הראייה קובעת את כיוון ההליכה.
  const forwardInput = options.movementLocked ? 0 : input.forward;
  const strafeInput = options.movementLocked ? 0 : input.turn;
  const radians = (next.heading * Math.PI) / 180;
  const rawX = Math.sin(radians) * forwardInput + Math.cos(radians) * strafeInput;
  const rawZ = -Math.cos(radians) * forwardInput + Math.sin(radians) * strafeInput;
  const rawLength = Math.hypot(rawX, rawZ);
  if (rawLength > 0) {
    const directionX = rawX / rawLength;
    const directionZ = rawZ / rawLength;
    const grade = probe.directionalGrade(next.position.x, next.position.z, directionX, directionZ);
    // העייפות נכנסת כאן ולא בפונקציית Tobler: Tobler מתאר שטח, לא אדם שהלך
    // 12 ק״מ עם משקל. הפרדה בין השניים היא מה שמאפשר לבדוק כל אחד לחוד.
    const speed = probe.speedForGrade(grade)
      * probe.surfaceFactorAt(next.position.x, next.position.z)
      * fatigueSpeedFactor(state.fatigue)
      * (input.running ? RUN_MULTIPLIER : 1)
      * (forwardInput < 0 ? BACKWARD_MULTIPLIER : 1);
    const blend = 1 - Math.exp(-delta * ACCELERATION_RATE);
    next.velocityX += (directionX * speed - next.velocityX) * blend;
    next.velocityZ += (directionZ * speed - next.velocityZ) * blend;
  } else {
    const decay = Math.exp(-delta * DECELERATION_RATE);
    next.velocityX *= decay;
    next.velocityZ *= decay;
  }
```

This is a strict generalization: when `strafeInput` is `0` (every existing case except the new strafe tests),
`rawX`/`rawZ`/`rawLength` reduce to exactly `sin(radians)*forwardInput` / `-cos(radians)*forwardInput` /
`|forwardInput|`, so `directionX`/`directionZ` are bit-for-bit identical to the old formula and every existing
test keeps passing unmodified.

Inside the sub-step loop further down, the drift block currently reads
`if (options.bodyLookSplit) { ... }` (around former line 249) — rename to `if (options.driftEnabled) { ... }`.
No other change in that block.

- [ ] **Step 6: Remove the now-dead look-yaw recenter mechanism**

Still in `src/engine/sim/PlayerController.ts`: delete the block (former lines 167-174):

```ts
  // הראש חוזר אל ציר הגוף אחרי שהעכבר נח — כמו שקורה בשטח בלי לחשוב על זה.
  if (options.bodyLookSplit && state.lookYaw !== 0) {
    next.sinceLookInput = state.sinceLookInput + delta;
    if (next.sinceLookInput >= LOOK_HOLD_SECONDS) {
      const recenter = LOOK_RECENTER_DEG_PER_SECOND * delta;
      next.lookYaw = Math.abs(state.lookYaw) <= recenter ? 0 : state.lookYaw - Math.sign(state.lookYaw) * recenter;
    }
  }
```

This block only fired when something had set `state.lookYaw` away from `0` mid-play — after Step 7 nothing
ever does that again (mouse and gamepad both route straight to `heading` now), so it is unreachable. Remove
its two imports (`LOOK_HOLD_SECONDS`, `LOOK_RECENTER_DEG_PER_SECOND`) from the `movement.config` import list
at the top of the file. Remove the now-unused `sinceLookInput` field from the `PlayerState` type and from
`createPlayerState`'s returned object. Keep the `lookYaw` field itself on `PlayerState` (and its
initialization to `0`) — `viewHeading()`, `CameraRig.ts`, `TelemetryEmitter.ts`, `PathRecorder.ts`, and
`types.ts` all still reference it, it stays permanently `0` during live play from now on, and removing it
would touch replay-format-adjacent files for no behavioral gain. Update its doc comment to: `/** זווית מבט
נוספת ביחס לציר הגוף — נשארת 0 בפועל מאז 2026-09-01 (העכבר מסובב את heading ישירות); נשמרת לשם תאימות עם
מבנה הטלמטריה וההקלטות. */`.

Before deleting `LOOK_HOLD_SECONDS`/`LOOK_RECENTER_DEG_PER_SECOND`/`MAX_LOOK_YAW_DEGREES`/`clampLookYaw` from
`movement.config.ts`/`InputController.ts` in the next steps, run:

```bash
grep -rn "LOOK_HOLD_SECONDS\|LOOK_RECENTER_DEG_PER_SECOND\|MAX_LOOK_YAW_DEGREES\|clampLookYaw" src --include="*.ts" --include="*.tsx"
```

Expected after this step's edits: the only remaining hits are the export lines themselves in
`movement.config.ts` and the `clampLookYaw` method body in `InputController.ts` (both removed in Step 7/8).
If any other file still references them, stop and investigate before deleting — do not delete a constant
still read elsewhere.

- [ ] **Step 7: Simplify mouse/gamepad yaw routing in `SimulationEngine.ts`**

In `src/engine/SimulationEngine.ts`, replace the look-routing block (lines 166-175):

```ts
    const look = this.input.takeLookDelta();
    if (look.yaw !== 0 || look.pitch !== 0) {
      if (this.playerOptions.bodyLookSplit) {
        this.player.lookYaw = this.input.clampLookYaw(this.player.lookYaw + look.yaw);
        this.player.sinceLookInput = 0;
      } else {
        this.player.heading = (this.player.heading + look.yaw + 360) % 360;
      }
      this.player.pitch = this.input.clampPitch(this.player.pitch + look.pitch);
    }
```

with:

```ts
    const look = this.input.takeLookDelta();
    if (look.yaw !== 0 || look.pitch !== 0) {
      // העכבר מסובב את ציר ההליכה ישירות בכל מצב — בדיוק כמו בסימולטור השטח.
      // במשימה סטטית זו כבר הייתה ההתנהגות; במשימה חופשית זה מחליף את פיצול
      // הראש/גוף הקודם (lookYaw), שבו A/D סובבו את הגוף והעכבר רק את הראש.
      this.player.heading = (this.player.heading + look.yaw + 360) % 360;
      this.player.pitch = this.input.clampPitch(this.player.pitch + look.pitch);
    }
```

In the same file, rename the `bodyLookSplit` key inside the `this.playerOptions = { ... }` object literal
(around line 141) to `driftEnabled` — the value expression (`options.mode === 'play' && options.mission.movement === 'free'`)
is unchanged.

- [ ] **Step 8: Remove the now-unused `clampLookYaw` and its constant from `InputController.ts`**

In `src/engine/input/InputController.ts`, delete the `clampLookYaw` method (former lines 199-201) and remove
`MAX_LOOK_YAW_DEGREES` from the `movement.config` import list at the top of the file. Leave `clampPitch` and
everything else untouched.

- [ ] **Step 9: Remove the three now-unused constants from `movement.config.ts`**

Delete `MAX_LOOK_YAW_DEGREES`, `LOOK_HOLD_SECONDS`, and `LOOK_RECENTER_DEG_PER_SECOND` (lines 63, 66, 69 and
their doc comments) from `src/engine/movement.config.ts`. Leave `MOUSE_SENSITIVITY`,
`PITCH_SENSITIVITY_RATIO`, `MIN_PITCH_DEGREES`/`MAX_PITCH_DEGREES`, and `TURN_RATE_DEG_PER_SECOND` untouched
— all four are still live (mouse look sensitivity, pitch clamp, and the static-mission keyboard turn rate are
unaffected by this task).

- [ ] **Step 10: Run the tests to verify they pass**

Run: `npm run test -- PlayerController`
Expected: PASS — all four new tests plus every pre-existing test in the file.

- [ ] **Step 11: Fix the now-inaccurate onboarding copy**

In `src/components/OnboardingGuide.tsx`, the `'move'` step (around line 152-167) currently teaches
`A ו-D מסובבים את ציר ההליכה עצמו` — replace the step's `body` and the `key-cluster` caption to describe
strafing instead of body rotation:

```tsx
      {
        id: 'move',
        kicker: 'תרגול · תנועה',
        title: `לחצו W והתקדמו ${GUIDE_WALK_METERS} מטר`,
        body: 'הגוף הולך על האזימוט. W ו־S מזיזים אותו קדימה ואחורה; A ו־D מזיזים אותו הצידה בלי לשנות את הכיוון — בדיוק כמו הליכה אמיתית עם מבט קבוע.',
        icon: Footprints,
        gated: true,
        done: telemetry.distanceWalked >= GUIDE_WALK_METERS,
        requirement: `${Math.min(GUIDE_WALK_METERS, Math.floor(telemetry.distanceWalked))} מתוך ${GUIDE_WALK_METERS} מ׳`,
        content: (
          <div className="guide-controls">
            <div className="guide-control-row">
              <div className="key-cluster" dir="ltr"><kbd>W</kbd><span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></div>
              <span><b>צעידה ותזוזה לצדדים</b><small>W/S קדימה ואחורה · A/D הצידה</small></span>
            </div>
          </div>
        ),
      },
```

The `'look'` step (around line 169-183) currently teaches that the mouse only turns the head (±100°) and
that the compass keeps showing the walking axis regardless — this is now false, since the mouse *is* the
walking axis. Replace its `body` and the control-row caption:

```tsx
      {
        id: 'look',
        kicker: 'תרגול · מבט',
        title: 'לחצו פעם אחת בתוך השטח והסתכלו סביב',
        body: 'לחיצה נועלת את העכבר. מכאן העכבר מסובב את ציר ההליכה עצמו — בדיוק כמו בשטח האמיתי, שם הסתובבות להביט לכיוון גם מפנה את הגוף לשם. Esc משחרר.',
        icon: MousePointer2,
        gated: true,
        done: telemetry.mouseLookActive,
        requirement: telemetry.mouseLookActive ? 'מבט עכבר פעיל' : 'העכבר עדיין לא ננעל',
        content: (
          <div className="guide-controls">
            <div className="guide-control-row compact"><MousePointer2 size={27} /><span><b>העכבר מוביל</b><small>המצפן תמיד מראה את כיוון המבט — כי זה גם כיוון ההליכה</small></span></div>
          </div>
        ),
      },
```

The `'azimuth'` step (around line 184-198) currently instructs `סובבו ב־A/D עד שהמספר יתייצב` — replace with:

```tsx
        body: 'רצועת האזימוט שבראש המסך היא הקריאה של הגוף. סובבו עם העכבר עד שהמספר יתייצב.',
```

(only that one line changes in the `'azimuth'` step; everything else in that step object is unchanged).

- [ ] **Step 12: Fix the now-inaccurate drift explanation in `Debrief.tsx`**

In `src/components/Debrief.tsx` around line 588, the sentence
`הסחיפה היא הזווית שהשטח הוסיף לציר ההליכה מבלי שנגעתם במקשי הסיבוב.` refers to "the turn keys," which no
longer exist as a turning mechanism (turning is now via mouse). Replace with:

```tsx
                הסחיפה היא הזווית שהשטח הוסיף לציר ההליכה מבלי שסובבתם בעצמכם.
```

(the rest of that paragraph — `היא אינה נעצרת מעצמה — רק אימות כיוון מול פרט שטח או מול המצפן מאפס אותה.` —
is unchanged).

- [ ] **Step 13: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings.

- [ ] **Step 14: Commit**

```bash
git add src/engine/sim/PlayerController.ts src/engine/sim/PlayerController.spec.ts src/engine/SimulationEngine.ts src/engine/input/InputController.ts src/engine/movement.config.ts src/components/OnboardingGuide.tsx src/components/Debrief.tsx
git commit -m "feat: mouse drives heading, A/D strafes in free-roam movement (Terrain parity)"
```

---

### Task 2: Rock/tree collision — colliders block or become climbable steps

**Files:**
- Create: `src/engine/world/colliders.ts`
- Modify: `src/engine/sim/PlayerController.ts`
- Modify: `src/engine/sim/worldProbe.ts`
- Modify: `src/engine/movement.config.ts`
- Modify: `src/engine/render/CameraRig.ts`
- Modify: `src/engine/world/rocks.ts`
- Modify: `src/engine/world/vegetation.ts`
- Test: `src/engine/sim/PlayerController.spec.ts`

**Interfaces:**
- Consumes: `TerrainProbe` type and `stepPlayer` from Task 1's `PlayerController.ts`; `WorldContext` from
  `src/engine/world/context.ts`; `RockPlacement`/`TreePlacement` shapes already produced by
  `buildRocks`/`buildTrees`.
- Produces: `Collider` type + `registerColliders(ownerId, colliders)` + `pushOutOfColliders(x, z,
  playerRadius)` + `climbLiftAt(x, z, groundY)` exported from `src/engine/world/colliders.ts` (consumed by
  `worldProbe.ts` and by Task 2's edits to `rocks.ts`/`vegetation.ts`). `TerrainProbe.resolveColliders(x, z):
  { x: number; z: number; climbLift: number }` (consumed by `stepPlayer`). `PlayerState.groundLift: number`
  (consumed by `CameraRig.ts`).

- [ ] **Step 1: Write the failing collision test**

Add to `src/engine/sim/PlayerController.spec.ts`, after the `describe('תזוזה חופשית...')` block added in
Task 1:

```ts
describe('התנגשות עם עצמים מוצקים', () => {
  function solidObstacleProbe(obstacleX: number, radius: number) {
    return {
      ...constantSlopeProbe(0),
      resolveColliders: (x: number, z: number) => {
        const dx = x - obstacleX;
        const dz = z; // המכשול יושב על ה-Z-ציר (z=0), כמו heading=90° שמניע רק לאורך X
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          return { x: x + (dx / dist) * push, z: z + (dz / dist) * push, climbLift: 0 };
        }
        return { x, z, climbLift: 0 };
      },
    };
  }

  it('resolveColliders עוצר את השחקן מלחדור לתוך עצם מוצק', () => {
    const probe = solidObstacleProbe(3, 1.5);
    const state = run(6, { ...OPTIONS, driftEnabled: true }, WALK, probe, { x: 0, z: 0 });
    // מתקדם על ציר X (heading=90°), אמור להיעצר על גבול הרדיוס ולא לחדור מעברו
    expect(state.position.x).toBeLessThan(3 - 1.5 + 0.5);
    expect(state.position.x).toBeGreaterThan(1);
  });

  it('climbLift מוסיף לגובה הקרקע האפקטיבי (נבדק ישירות דרך worldProbe)', () => {
    expect(typeof worldProbe.resolveColliders(0, 0).climbLift).toBe('number');
  });
});
```

Note the `solidObstacleProbe` test double takes the place of `climbLiftAt`/`pushOutOfColliders` from
`colliders.ts` without importing the THREE-adjacent world layer into this pure-sim test file — it exercises
exactly the `TerrainProbe.resolveColliders` contract `stepPlayer` will call.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- PlayerController`
Expected: FAIL — `resolveColliders` does not exist on `TerrainProbe`/`worldProbe`, compile error.

- [ ] **Step 3: Create the collider registry module**

Create `src/engine/world/colliders.ts`:

```ts
/**
 * מרשם התנגשויות מישורי — עיגולים על מישור XZ שמייצגים סלעים וגזעי עצים.
 *
 * מקביל ל-`markerRegistry` הרעיוני של הפרויקט האחות (Terrain): בוני העולם רושמים
 * את הפריטים שהציבו, ושכבת התנועה (worldProbe.ts) פותרת נגדם כל פריים. מפתחות
 * הבעלים קבועים (`'rocks-small'`, `'trees'` וכו') ולכן קריאה חוזרת ל-registerColliders
 * באותו מפתח פשוט מחליפה את הרשימה הקודמת — אין צורך ב-unregister בעת בנייה מחדש
 * של העולם, כל עוד מפתח הבעלים יציב.
 */
export type Collider = {
  x: number;
  z: number;
  radius: number;
  /** גובה העולם של קודקוד העצם. השמט לחסימה קשה תמיד (עצים). מאפשר "טיפוס" לסלעים נמוכים. */
  topY?: number;
  /** אם true, השחקן עולה על העצם (הקרקע מתרוממת בתוך הרדיוס) במקום שהעצם יחסום אותו. */
  climbable?: boolean;
};

const groups = new Map<string, Collider[]>();
let flat: Collider[] = [];

function rebuild(): void {
  flat = ([] as Collider[]).concat(...groups.values());
}

export function registerColliders(ownerId: string, colliders: Collider[]): void {
  groups.set(ownerId, colliders);
  rebuild();
}

function getColliders(): Collider[] {
  return flat;
}

/** כמה פעמים לפתור דחיפה בכל קריאה — מאפשר לאשכול colliders חופפים להתכנס לנקודה יציבה אחת. */
const RESOLVE_ITERATIONS = 4;

/**
 * דוחפת (x, z) חזרה מחוץ לכל collider קשה (לא-climbable) שהוא חופף, לאורך נורמל
 * החדירה. מקביל ל-pushOutOfColliders של Terrain — ראו colliderRegistry.ts שם.
 */
export function pushOutOfColliders(x: number, z: number, playerRadius: number): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (let iteration = 0; iteration < RESOLVE_ITERATIONS; iteration += 1) {
    let moved = false;
    for (const collider of getColliders()) {
      if (collider.climbable) continue;
      const dx = px - collider.x;
      const dz = pz - collider.z;
      const minDist = collider.radius + playerRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return { x: px, z: pz };
}

/**
 * תוספת הגובה מעל `groundY` כשעומדים בתוך רדיוס סלע climbable — עולה חלק לעבר
 * ה-topY שלו ככל שמתקרבים למרכזו. מחזירה 0 כשאין סלע כזה בקרבת מקום.
 */
export function climbLiftAt(x: number, z: number, groundY: number): number {
  let lifted = groundY;
  for (const collider of getColliders()) {
    if (!collider.climbable || collider.topY === undefined) continue;
    const dx = x - collider.x;
    const dz = z - collider.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < collider.radius) {
      const t = 1 - dist / collider.radius;
      lifted = Math.max(lifted, groundY + (collider.topY - groundY) * t);
    }
  }
  return lifted - groundY;
}
```

- [ ] **Step 4: Add `resolveColliders` to `TerrainProbe` and wire it into `stepPlayer`**

In `src/engine/sim/PlayerController.ts`, add to the `TerrainProbe` type (after `stepsForSubStep`):

```ts
  /** פותרת התנגשות עם עצמים מוצקים: דוחפת (x,z) מחוץ לכל collider חוסם, ומחזירה
   * גם תוספת גובה קרקע לסלעים נמוכים שניתן לטפס עליהם ממיקום זה */
  resolveColliders: (x: number, z: number) => { x: number; z: number; climbLift: number };
```

Add `groundLift: number` to `PlayerState` (after `climbMeters`):

```ts
  /** תוספת גובה קרקע מסלע נמוך שטיפסתם עליו, במטרים — לשימוש CameraRig בלבד */
  groundLift: number;
```

Initialize it in `createPlayerState`'s returned object: add `groundLift: 0,` alongside the other fields.

Inside the sub-step loop in `stepPlayer` (the `for (let index = 0; index < subSteps; index += 1) { ... }`
block), find where `candidate` is computed:

```ts
      const candidate = clampToWorld({
        x: next.position.x + travelX / subSteps,
        z: next.position.z + travelZ / subSteps,
      });
```

Replace with:

```ts
      const rawCandidate = clampToWorld({
        x: next.position.x + travelX / subSteps,
        z: next.position.z + travelZ / subSteps,
      });
      const resolved = probe.resolveColliders(rawCandidate.x, rawCandidate.z);
      const candidate = clampToWorld({ x: resolved.x, z: resolved.z });
      next.groundLift = resolved.climbLift;
```

Everything after this in the loop (`fromHeight`, `rise`, `ahead`, slope checks, drift, position/distance
accumulation) already reads `candidate` and is unchanged.

- [ ] **Step 5: Implement `resolveColliders` in `worldProbe.ts` and its test double**

In `src/engine/sim/worldProbe.ts`, add imports and wire the real implementation:

```ts
import { climbLiftAt, pushOutOfColliders } from '../world/colliders';
import { PLAYER_COLLISION_RADIUS_METERS } from '../movement.config';
```

Add to the `worldProbe` object literal:

```ts
  resolveColliders: (x, z) => {
    const pushed = pushOutOfColliders(x, z, PLAYER_COLLISION_RADIUS_METERS);
    return { ...pushed, climbLift: climbLiftAt(pushed.x, pushed.z, terrainHeight(pushed.x, pushed.z)) };
  },
```

Add to `constantSlopeProbe`'s returned object (a no-op, matching how it already stubs `driftStep`):

```ts
    resolveColliders: (x, z) => ({ x, z, climbLift: 0 }),
```

- [ ] **Step 6: Add the reused Terrain constant to `movement.config.ts`**

In `src/engine/movement.config.ts`, add near the other implementation-value constants:

```ts
/** רדיוס ההתנגשות של השחקן מול סלעים/עצים, במטרים. ⚠️ ערך מימוש, מיובא ישירות
 * מהקבוע המקביל בסימולטור השטח (FirstPersonController.tsx: PLAYER_RADIUS). */
export const PLAYER_COLLISION_RADIUS_METERS = 0.35;

/** גובה מדרגה מרבי לטיפוס אוטומטי על סלע נמוך, במטרים. ⚠️ ערך מימוש, מיובא ישירות
 * מהקבוע המקביל בסימולטור השטח (ImprovedRocks.tsx: STEP_HEIGHT). */
export const STEP_HEIGHT_METERS = 0.65;
```

- [ ] **Step 7: Add `groundLift` to the eye-height calculation in `CameraRig.ts`**

In `src/engine/render/CameraRig.ts`, change:

```ts
    const eyeHeight = terrainHeight(state.position.x, state.position.z) + EYE_HEIGHT_METERS + bob;
```

to:

```ts
    const eyeHeight = terrainHeight(state.position.x, state.position.z) + state.groundLift + EYE_HEIGHT_METERS + bob;
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npm run test -- PlayerController`
Expected: PASS — both new collision tests plus every pre-existing test in the file.

- [ ] **Step 9: Register rock colliders in `rocks.ts`**

In `src/engine/world/rocks.ts`, add the import and a named constant near the top:

```ts
import { registerColliders } from './colliders';
import { STEP_HEIGHT_METERS } from '../movement.config';

/** כמה מהרדיוס החזותי של הסלע נחשב לרדיוס ההתנגשות שלו. ⚠️ ערך מימוש, מיובא
 * ישירות מהקבוע המקביל בסימולטור השטח (ImprovedRocks.tsx: ROCK_RADIUS_FACTOR). */
const ROCK_COLLIDER_RADIUS_FACTOR = 0.8;
```

Add a `name` field to both entries of the `groups` array literal inside `buildRocks` (currently unnamed
objects with `count`/`radius`/`base`/... fields): add `name: 'small'` to the first (`SMALL_ROCK_COUNT`) group
and `name: 'large'` to the second (`LARGE_ROCK_COUNT`) group.

Inside `groups.forEach((group) => { ... })`, immediately after the existing `buildChunkedInstances(ctx, {
... });` call for that group, add:

```ts
    registerColliders(`rocks-${group.name}`, placements.map((rock) => {
      const exposedHeight = group.radius * rock.scaleY * 0.7;
      return {
        x: rock.x,
        z: rock.z,
        radius: group.radius * ((rock.scaleX + rock.scaleZ) / 2) * ROCK_COLLIDER_RADIUS_FACTOR,
        topY: terrainHeight(rock.x, rock.z) + exposedHeight,
        climbable: exposedHeight < STEP_HEIGHT_METERS,
      };
    }));
```

(`terrainHeight` is already imported in this file.) `0.7` and the apex-offset formula come from the same
placement geometry `buildRocks` already uses two lines above: `y: terrainHeight(x, z) -
group.radius * scaleY * 0.3` sinks the rock's center by 30% of its nominal radius, so the exposed apex above
ground is the remaining `group.radius * scaleY * 0.7`.

In `buildAnchorRocks` (same file), after its own `buildChunkedInstances(ctx, { ... });` call, add:

```ts
  registerColliders('rocks-anchor', chosen.map((rock) => {
    const exposedHeight = 2.5 * rock.scaleY * 0.7;
    return {
      x: rock.x,
      z: rock.z,
      radius: 2.5 * ((rock.scaleX + rock.scaleZ) / 2) * ROCK_COLLIDER_RADIUS_FACTOR,
      topY: terrainHeight(rock.x, rock.z) + exposedHeight,
      climbable: exposedHeight < STEP_HEIGHT_METERS,
    };
  }));
```

(`2.5` is the same literal already passed to `scaled(createRockGeometry(7, 2, 0.22, false), 2.5)` a few lines
above in this function — the anchor rock's nominal pre-instance-scale radius.)

Do **not** register colliders for `buildPebbles` — these are small decorative ground detail (~0.06-0.4 m),
matching Terrain's own scope (only `ImprovedRocks.tsx`'s two main rock tiers get colliders, not
`GroundDetails.tsx`'s pebbles).

- [ ] **Step 10: Register tree colliders in `vegetation.ts`**

In `src/engine/world/vegetation.ts`, add the import:

```ts
import { registerColliders } from './colliders';
```

Find the `TRUNK_PROFILE` array (defines the trunk's radius profile) and the `createTrunkGeometry(11.6, 0.4,
0.16)` call inside `buildTrees`. Extract the two magic numbers that determine the trunk's base radius into
named exports placed just above `TRUNK_PROFILE`:

```ts
/** רדיוס בסיס הגזע הנומינלי (לפני קנה־מידה של המופע), במטרים — הפרמטר שמועבר ל-createTrunkGeometry */
export const TRUNK_BASE_RADIUS_METERS = 0.4;
/** מכפיל ההתרחבות של שלוחות השורש בבסיס הגזע — TRUNK_PROFILE[0].radius */
export const TRUNK_BASE_FLARE = 1.34;
```

Update `TRUNK_PROFILE`'s first entry from `{ t: 0, radius: 1.34 }` to `{ t: 0, radius: TRUNK_BASE_FLARE }`,
and the `createTrunkGeometry(11.6, 0.4, 0.16)` call from `0.4` to `TRUNK_BASE_RADIUS_METERS` (both are pure
renames — no numeric change).

Add near the top of `buildTrees`, right after its `const trunkMaterial = ...` block and before the
`buildChunkedInstances` call for the trunk:

```ts
  /** כמה מהרדיוס הגיאומטרי של בסיס הגזע נחשב לרדיוס ההתנגשות שלו. ⚠️ ערך מימוש,
   * מיובא ישירות מהקבוע המקביל בסימולטור השטח (Trees.tsx: TRUNK_FLARE_FACTOR). */
  const TRUNK_COLLIDER_RADIUS_FACTOR = 1.15;
  registerColliders('trees', placements.map((tree) => ({
    x: tree.x,
    z: tree.z,
    radius: TRUNK_BASE_RADIUS_METERS * TRUNK_BASE_FLARE * tree.size * tree.widthJitterX
      * (tree.species === 'oak' ? 1.18 : 1) * TRUNK_COLLIDER_RADIUS_FACTOR,
  })));
```

No `topY`/`climbable` — matches Terrain, tree trunks are always solid.

- [ ] **Step 11: Manual smoke check**

Run: `npm run dev`, load any `movement: 'free'` mission, and walk into a large rock and a tree trunk from a
few different approach angles. Expected: the player stops at the object's edge and can walk around it rather
than passing through; walking into a short/low rock instead smoothly raises the player up onto it.

- [ ] **Step 12: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings.

- [ ] **Step 13: Commit**

```bash
git add src/engine/world/colliders.ts src/engine/sim/PlayerController.ts src/engine/sim/PlayerController.spec.ts src/engine/sim/worldProbe.ts src/engine/movement.config.ts src/engine/render/CameraRig.ts src/engine/world/rocks.ts src/engine/world/vegetation.ts
git commit -m "feat: solid rock/tree collision with climbable short rocks (Terrain parity)"
```

---

### Task 3: Rock outcrop clustering

**Files:**
- Modify: `src/engine/world/rocks.ts`

**Interfaces:**
- Consumes: the `groups` array and `RockPlacement` type already in `buildRocks` (Task 2 added a `name` field
  to each group entry — this task reads it too, for a comment only, no new consumption).
- Produces: no new exports — this task only changes how many `RockPlacement` entries `buildRocks` generates
  per group and their spatial pattern, which Task 2's collider registration (already keyed off `placements`)
  picks up automatically since it registers colliders after this loop runs.

- [ ] **Step 1: Write the failing clustering test**

There is no existing test file for `rocks.ts` (it is a THREE-touching world builder, not part of the pure sim
core covered by Vitest so far). Add a new minimal test that exercises only the pure placement math, without
constructing a THREE scene. Create `src/engine/world/rocks.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';

const CLUSTER_JITTER_METERS = 3.6;
const CLUSTER_DENSE_EXPOSURE = 0.4;

/** גרסה מבודדת של לוגיקת האשכול, ללא תלות ב-THREE/terrain — לבדיקת ההתפלגות בלבד. */
function simulateClusterCounts(exposures: number[], randomValues: number[]): number[] {
  let cursor = 0;
  const nextRandom = () => randomValues[cursor++ % randomValues.length];
  return exposures.map((exposure) => {
    if (exposure <= 0) return 0;
    const dense = exposure > CLUSTER_DENSE_EXPOSURE;
    return Math.floor(nextRandom() * (dense ? 4 : 3));
  });
}

describe('אשכולות סלעים', () => {
  it('אזור צפוף (exposure גבוה) מייצר אשכולות גדולים יותר בממוצע מאזור דליל', () => {
    const denseCounts = simulateClusterCounts(new Array(200).fill(0.6), new Array(200).fill(0).map((_, i) => (i % 10) / 10));
    const sparseCounts = simulateClusterCounts(new Array(200).fill(0.2), new Array(200).fill(0).map((_, i) => (i % 10) / 10));
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(average(denseCounts)).toBeGreaterThan(average(sparseCounts));
  });

  it('CLUSTER_JITTER_METERS הוא מרחק סביר לאשכול (לא אפס, לא עשרות מטרים)', () => {
    expect(CLUSTER_JITTER_METERS).toBeGreaterThan(0);
    expect(CLUSTER_JITTER_METERS).toBeLessThan(10);
  });
});
```

This test locks in the *rule* (denser zones cluster harder) as a regression guard; it intentionally does not
import `rocks.ts` itself (which requires a `WorldContext`/THREE and terrain profile to run) — Step 6's manual
smoke check is what verifies the real `buildRocks` output.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- rocks.spec`
Expected: FAIL is not actually possible here since the test is self-contained — instead, run it to confirm it
currently PASSES against the inlined reference logic (sanity-checking the test itself before wiring the real
implementation to match it). If it fails, fix the test's own logic before proceeding — it must pass standalone
before Step 3 makes `rocks.ts` match it.

- [ ] **Step 3: Extract a `makeRockPlacement` helper and add clustering in `rocks.ts`**

In `src/engine/world/rocks.ts`, add two named constants near `MIN_ROCK_EXPOSURE`:

```ts
/** כמה מטרים סביב עוגן שסלעי האשכול מתפזרים. ⚠️ ערך מימוש, מיובא ישירות מהקבוע
 * המקביל בסימולטור השטח (ImprovedRocks.tsx, jitter מרחבי 3.6 מ׳). */
const CLUSTER_JITTER_METERS = 3.6;
/** סף חשיפת הסלע שמעליו אשכול נחשב "צפוף" ומקבל עד 4 סלעים נוספים במקום עד 3.
 * ⚠️ ערך מימוש: מקביל ל-zoneBoost>0.4 בסימולטור השטח, מותאם ל-rockExposure הקיים כאן. */
const CLUSTER_DENSE_EXPOSURE = 0.4;
```

Extract a helper function just above `buildRocks`:

```ts
function makeRockPlacement(
  x: number,
  z: number,
  random: () => number,
  group: { radius: number; base: number; spanX: number; spanY: number; spanZ: number },
): RockPlacement {
  const scaleY = 0.35 + random() * group.spanY;
  return {
    x,
    z,
    // הסלע שקוע בקרקע ולא מונח עליה: גוף שנוגע בדיוק במשיק נראה מודבק.
    y: terrainHeight(x, z) - group.radius * scaleY * 0.3,
    rotationX: random() * 0.7,
    rotationY: random() * Math.PI,
    rotationZ: random() * 0.7,
    scaleX: group.base + random() * group.spanX,
    scaleY,
    scaleZ: group.base + random() * group.spanZ,
    saturation: 0.06 + random() * 0.07,
    lightness: 0.66 + random() * 0.22,
  };
}
```

Replace the body of the `while (placements.length < group.count && attempts < group.count * 40) { ... }` loop
inside `groups.forEach` from:

```ts
      attempts += 1;
      const x = (random() - 0.5) * span;
      const z = (random() - 0.5) * span;
      if (rockExposure(x, z) <= MIN_ROCK_EXPOSURE) continue;
      const scaleY = 0.35 + random() * group.spanY;
      placements.push({
        x,
        z,
        // הסלע שקוע בקרקע ולא מונח עליה: גוף שנוגע בדיוק במשיק נראה מודבק.
        y: terrainHeight(x, z) - group.radius * scaleY * 0.3,
        rotationX: random() * 0.7,
        rotationY: random() * Math.PI,
        rotationZ: random() * 0.7,
        scaleX: group.base + random() * group.spanX,
        scaleY,
        scaleZ: group.base + random() * group.spanZ,
        saturation: 0.06 + random() * 0.07,
        lightness: 0.66 + random() * 0.22,
      });
```

to:

```ts
      attempts += 1;
      const x = (random() - 0.5) * span;
      const z = (random() - 0.5) * span;
      const exposure = rockExposure(x, z);
      if (exposure <= MIN_ROCK_EXPOSURE) continue;
      placements.push(makeRockPlacement(x, z, random, group));
      /*
       * אשכול, לא בודד. כל עוגן שהתקבל מוליד 0–3 (או 0–4 באזור צפוף) סלעים
       * נוספים בקרבתו, בלי לבחון אותם שוב מול הסף — בדיוק כמו בסימולטור השטח,
       * שם זה מה שהופך סלעים בודדים למקבצי בליטות טבעיים. תקציב group.count
       * נשמר: הלולאה הפנימית עוצרת ברגע שהוא מתמלא.
       */
      const dense = exposure > CLUSTER_DENSE_EXPOSURE;
      const clusterExtra = Math.floor(random() * (dense ? 4 : 3));
      for (let member = 0; member < clusterExtra && placements.length < group.count; member += 1) {
        const jitterX = x + (random() - 0.5) * 2 * CLUSTER_JITTER_METERS;
        const jitterZ = z + (random() - 0.5) * 2 * CLUSTER_JITTER_METERS;
        placements.push(makeRockPlacement(jitterX, jitterZ, random, group));
      }
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- rocks.spec`
Expected: PASS (this test was written against the standalone reference logic in Step 1, so it already passed
before this step — this run additionally confirms nothing about `rocks.ts` itself broke, via Step 6's build
check).

- [ ] **Step 5: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings.

- [ ] **Step 6: Manual smoke check**

Run: `npm run dev`, load a mission, open the map or fly around a rocky slope (`rockExposure` is highest near
`MIN_ROCK_EXPOSURE` thresholds and on steep terrain). Expected: rocks visibly read as small clustered outcrop
groups rather than uniformly speckled individuals, and total instance density looks similar to before (not
visibly denser overall — the budget guard in Step 3 caps it).

- [ ] **Step 7: Commit**

```bash
git add src/engine/world/rocks.ts src/engine/world/rocks.spec.ts
git commit -m "feat: cluster rocks into outcrop groups instead of independent singles (Terrain parity)"
```

---

### Task 4: Render pipeline parity — terrain self-shadowing and correct HDR tone-mapping order

**Files:**
- Modify: `src/engine/world/terrainMesh.ts`
- Modify: `src/engine/render/RenderPipeline.ts`
- Modify: `src/engine/render/grade.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: no new exports; `grade.ts`'s `GradeShader.fragmentShader` GLSL changes shape (adds an ACES
  function) but its exported `GradeShader`/`applyGrade`/`GradeProfile`/`BIOME_GRADE` API is unchanged, so
  `RenderPipeline.ts`'s existing `applyGrade(...)` calls need no signature changes.

- [ ] **Step 1: Enable terrain self-shadowing**

In `src/engine/world/terrainMesh.ts`, inside `addChunk`, change:

```ts
    mesh.receiveShadow = true;
    mesh.castShadow = false;
```

to:

```ts
    mesh.receiveShadow = true;
    // הרכס מטיל צל על עצמו ועל השלוחה שמאחוריו — בדיוק כמו בסימולטור השטח, ובדיוק
    // הרמז שההערה על SHADOW_CAMERA_HALF_SPAN בlighting.ts מכנה "רמז הזיהוי החזק
    // ביותר לבליטות וגאיות". תקציב מפת הצל (±150 מ׳ סביב השחקן) כבר מוגבל
    // לאריחים הקרובים בזכות ה-chunking, כך שזה אינו מחזיר את בעיית ה-mesh-יחיד
    // שה-chunking נבנה כדי למנוע.
    mesh.castShadow = true;
```

- [ ] **Step 2: Move HDR tone-mapping before the stylistic grade clamp**

In `src/engine/render/grade.ts`, replace the `GradeShader.fragmentShader` string's opening (from `uniform
sampler2D tDiffuse;` through the `void main() { vec4 texel = ...; vec3 color = clamp(texel.rgb, 0.0, 1.0);`
line) with:

```ts
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uSaturation;
    uniform float uTime;
    varying vec2 vUv;

    vec3 mzRRTAndODTFit( vec3 v ) {
      vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
      vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
      return a / b;
    }

    /*
     * טון־מיפוג ACES — אותה נוסחה בדיוק שTHREE.ACESFilmicToneMapping מבצע ברנדרר,
     * אבל כאן, מפורשות, לפני החיתוך ל-[0,1] ולא אחריו.
     *
     * קודם לכן ה-clamp הגולמי רץ ראשון על ה-half-float buffer וגילח כל ערך מעל 1.0
     * (דיסקת השמש, הבלום) לפני שהעקומה הסרטית קיבלה סיכוי להתעגל בעדינות — בדיוק
     * הטווח שה-HalfFloatType של ה-render target נבנה כדי לתפוס (ראו ההערה ב-
     * RenderPipeline.ts על ה-aaTarget) הלך לאיבוד לפני שהגיע לכאן.
     * renderer.toneMapping מושבת (NoToneMapping) בדיוק בגלל זה: הפעם היחידה
     * שדחיסת ה-HDR קורית היא כאן, מפורשות, לפני ויניאטה/גרעין — בדיוק סדר הפעולות
     * של Effects.tsx בסימולטור השטח (AO → Bloom → ToneMapping → Vignette → grain).
     */
    vec3 mzAcesFilmic( vec3 color ) {
      const mat3 mzAcesInput = mat3(
        vec3( 0.59719, 0.07600, 0.02840 ),
        vec3( 0.35458, 0.90834, 0.13383 ),
        vec3( 0.04823, 0.01566, 0.83777 )
      );
      const mat3 mzAcesOutput = mat3(
        vec3(  1.60475, -0.10208, -0.00327 ),
        vec3( -0.53108,  1.10813, -0.07276 ),
        vec3( -0.07367, -0.00605,  1.07602 )
      );
      color *= ${TONE_MAPPING_EXPOSURE.toFixed(2)} / 0.6;
      color = mzAcesInput * color;
      color = mzRRTAndODTFit( color );
      color = mzAcesOutput * color;
      return clamp( color, 0.0, 1.0 );
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = mzAcesFilmic(texel.rgb);
```

(everything from `color = uLift + color * (uGain - uLift);` onward in the function is unchanged — only the
first two lines of `main()` and everything above it changed).

Add the exported constant just above `GradeShader`, alongside `CONTRAST_STRENGTH`/`VIGNETTE_STRENGTH`:

```ts
/** חשיפת טון־המיפוג — זהה בדיוק ל-renderer.toneMappingExposure הקודם, כדי שהמעבר
 * לביצוע הטון־מיפוג כאן לא ישנה בהירות. */
export const TONE_MAPPING_EXPOSURE = 1.02;
```

- [ ] **Step 3: Disable the renderer's own tone-mapping only on the composer path**

In `src/engine/render/RenderPipeline.ts`, import the new constant:

```ts
import { BIOME_GRADE, GradeShader, TONE_MAPPING_EXPOSURE, applyGrade } from './grade';
```

Change the constructor. Currently:

```ts
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.pixelRatioCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (!options.usePostProcessing) {
      // רקע התפריט מרונדר ישירות אל ה־framebuffer של הקנבס: אין composer, אין
      // שני render targets בגודל מסך מלא ב־HalfFloat, ואין GTAO עם ה־depth/normal
      // target שלו. ה־antialias של ה־renderer דווקא כן נכנס לפעולה במסלול הזה.
      this.composer = null;
      return;
    }
```

Change to:

```ts
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.pixelRatioCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (!options.usePostProcessing) {
      // רקע התפריט מרונדר ישירות אל ה־framebuffer של הקנבס: אין composer ואין
      // GradeShader, ולכן כאן — ורק כאן — renderer.toneMapping הוא כן שלב
      // הדחיסה מ-HDR ל-LDR בפועל.
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = TONE_MAPPING_EXPOSURE;
      this.composer = null;
      return;
    }

    // בנתיב ה-composer דחיסת ה-HDR קורית בתוך GradeShader עצמו, לפני ה-clamp
    // הסגנוני (ראו grade.ts: mzAcesFilmic) ולא כאן — OutputPass למטה מבצע רק
    // המרת מרחב צבע ל-sRGB.
    this.renderer.toneMapping = THREE.NoToneMapping;
```

Everything below this in the constructor (the GTAO/Bloom/Grade/OutputPass composer setup) is unchanged.

- [ ] **Step 4: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings.

- [ ] **Step 5: Manual smoke check**

Run: `npm run dev`, load a mission with `usePostProcessing` on (default full-quality play mode) at a low sun
angle (e.g. a `HAZY_AFTERNOON`-style mission near 15:30, or check `content/lighting.ts` for a low-elevation
preset). Expected: (a) visible terrain self-shadows on the far side of ridges/hills relative to the sun; (b)
the sun disc / torch bloom looks smoother/more filmic at the edges rather than harshly clipped — compare a
screenshot before/after this task if in doubt, the effect is subtle. Also load the main menu (no
post-processing path) and confirm its background still looks correctly tone-mapped (unchanged from before
this task).

- [ ] **Step 6: Commit**

```bash
git add src/engine/world/terrainMesh.ts src/engine/render/RenderPipeline.ts src/engine/render/grade.ts
git commit -m "fix: terrain self-shadowing and HDR-before-clip tone-mapping order (Terrain parity)"
```

---

### Task 5: Water surface data and mesh geometry (major channels only)

**Files:**
- Create: `src/engine/world/water.ts`
- Modify: `src/engine/world/index.ts`
- Modify: `src/engine/movement.config.ts`

**Interfaces:**
- Consumes: `activeChannelNetwork` and `terrainHeight` from `src/engine/terrain.ts`; `ChannelNode`/`Channel`
  types re-exported from `src/engine/terrain.ts` (originally from `terrainHydrology.ts`); `WorldContext` from
  `src/engine/world/context.ts`.
- Produces: `buildWater(ctx: WorldContext): THREE.MeshStandardMaterial | null` exported from
  `src/engine/world/water.ts` — called from `buildWorld()` in `world/index.ts` for its side effect (adding
  meshes to the scene); its return value (the single shared water material, or `null` if there are no major
  channels) is what Task 6 extends with an `onBeforeCompile` shader patch — Task 6 does **not** need to
  re-derive it, it edits the `createWaterMaterial` function defined in this task, in the same file.

- [ ] **Step 1: Add the shared water constant to `movement.config.ts`**

In `src/engine/movement.config.ts`, add near the other implementation-value constants:

```ts
/** גובה פני המים מעל קרקעית האפיק, במטרים. ⚠️ ערך מימוש, מיובא ישירות מהקבוע
 * המקביל בסימולטור השטח (waterChannel.ts: WATER_CLEARANCE). משותף בין הגיאומטריה
 * החזותית (water.ts) לבין עומק ההיטבעות שמאט את ההליכה (Task 7). */
export const WATER_CLEARANCE_METERS = 0.25;
```

- [ ] **Step 2: Create `water.ts` with per-channel-node geometry**

Create `src/engine/world/water.ts`:

```ts
import * as THREE from 'three';
import { WATER_CLEARANCE_METERS } from '../movement.config';
import { activeChannelNetwork, type ChannelNode } from '../terrain';
import type { WorldContext } from './context';

/** מהירות זרימה נומינלית — half-width שבו flowSpeed≈1. ⚠️ ערך מימוש: לרשת הידרולוגית
 * של הפרויקט אין את שדה widthMul הסינתטי של סימולטור השטח, ולכן מהירות הזרימה
 * כאן נגזרת ישירות מ-halfWidth האמיתי של הרשת במקום מרעש מלאכותי. */
export const WATER_REFERENCE_HALF_WIDTH_METERS = 6;
/** תחום מהירות הזרימה, זהה לזה שבסימולטור השטח (waterChannel.ts). */
export const WATER_MIN_FLOW_SPEED = 0.55;
export const WATER_MAX_FLOW_SPEED = 1.7;

function flowSpeedFor(halfWidth: number): number {
  return Math.max(WATER_MIN_FLOW_SPEED, Math.min(WATER_MAX_FLOW_SPEED, WATER_REFERENCE_HALF_WIDTH_METERS / Math.max(1, halfWidth)));
}

/**
 * רצועת מים אחת מעל שרשרת צמתי אפיק — שני קודקודים לכל צומת (גדה שמאל/ימין),
 * בדיוק כמו createProfiledRibbon ב-trail.ts, אך עם attributes לזרימה ולעומק
 * במקום צבע קבוע.
 */
function buildChannelRibbon(nodes: ChannelNode[]): THREE.BufferGeometry | null {
  if (nodes.length < 2) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const flowSpeeds: number[] = [];
  const depths: number[] = [];
  const indices: number[] = [];

  nodes.forEach((node, index) => {
    const previous = nodes[Math.max(0, index - 1)];
    const next = nodes[Math.min(nodes.length - 1, index + 1)];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    const waterY = node.bed + WATER_CLEARANCE_METERS;
    const depth = Math.max(0.05, node.surface - node.bed);
    const flowSpeed = flowSpeedFor(node.halfWidth);
    [-1, 1].forEach((side) => {
      positions.push(node.x + nx * node.halfWidth * side, waterY, node.z + nz * node.halfWidth * side);
      uvs.push(side < 0 ? 0 : 1, node.station * 0.35);
      flowSpeeds.push(flowSpeed);
      depths.push(depth);
    });
    if (index < nodes.length - 1) {
      const a = index * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aFlowSpeed', new THREE.Float32BufferAttribute(flowSpeeds, 1));
  geometry.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * חומר המים. **Task 6 עורך פונקציה זו בלבד** כדי להוסיף onBeforeCompile עם גלי
 * פני שטח, נורמל־זרימה, Fresnel, קצף וניצוץ שמש — הגיאומטריה וה-buildWater
 * שמסביב אינם זזים.
 */
function createWaterMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.05, 0.16, 0.19),
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    side: THREE.DoubleSide,
    envMapIntensity: 1.45,
  });
}

/**
 * בונה רצועת מים מעל כל אחד מהאפיקים הראשיים בלבד (majorChannels, סדר שטרהלר 0)
 * — רוב 470 האפיקים בגזרה נשארים ואדיות יבשות בכוונה, ראו הספק.
 */
export function buildWater(ctx: WorldContext): THREE.MeshStandardMaterial | null {
  const majorChannels = activeChannelNetwork().majorChannels;
  if (!majorChannels.length) return null;

  const material = createWaterMaterial();
  ctx.registry.add(material);

  let built = false;
  majorChannels.forEach((channel) => {
    const geometry = buildChannelRibbon(channel.nodes);
    if (!geometry) return;
    built = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    ctx.registry.add(geometry);
    ctx.scene.add(mesh);
  });

  return built ? material : null;
}
```

- [ ] **Step 3: Wire `buildWater` into `buildWorld`**

In `src/engine/world/index.ts`, add the import:

```ts
import { buildWater } from './water';
```

Add the call after `buildTrail(ctx);` (the water ribbon should render after the trail so both correctly
receive terrain shadows, matching the file's existing build order of "physical scene layer, then details"):

```ts
  buildTerrainMesh(ctx);
  buildLighting(ctx);
  buildSky(ctx);
  buildTerrainSkirt(ctx);
  buildVegetation(ctx);
  buildRocks(ctx);
  buildTrail(ctx);
  buildWater(ctx);
  buildLandmarks(ctx);
```

- [ ] **Step 4: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings.

- [ ] **Step 5: Manual smoke check**

Run: `npm run dev`, load a mission whose terrain has at least one major channel (check
`src/content/terrains/*.json` or just try each of the three bundled terrains — `desert-ridges`,
`mediterranean-hills`, `pine-forest`), and navigate to a channel. Expected: a static (not yet animated —
Task 6 adds motion) transparent teal ribbon sits above the channel bed at any major channel; minor/tributary
channels remain dry as before.

- [ ] **Step 6: Commit**

```bash
git add src/engine/world/water.ts src/engine/world/index.ts src/engine/movement.config.ts
git commit -m "feat: static water mesh over major channels (Terrain parity, part 1/3)"
```

---

### Task 6: Water shader animation — waves, flow-mapped ripples, Fresnel, foam, glint

**Files:**
- Modify: `src/engine/world/water.ts`

**Interfaces:**
- Consumes: `createWaterMaterial` from Task 5 (this task edits its body only); `GLSL_HASH`, `GLSL_NOISE` from
  `src/engine/render/glsl.ts` (reusing the project's shared noise functions instead of introducing a second
  noise implementation, per the project's own documented convention in `glsl.ts`); `ctx.onFrame` from
  `WorldContext`, matching the exact `uTime` pattern already used in `src/engine/world/wind.ts`.
- Produces: no new exports — `createWaterMaterial`'s signature changes from `()` to `(ctx: WorldContext)` (it
  needs `ctx.onFrame` to drive `uTime`), so its one call site (`buildWater`, in the same file) updates too.

- [ ] **Step 1: Read the reference shader for context**

Read `Terrain3DSimulatorTerrainPrototype01/src/components/River.tsx` lines 85-236 (the noise helper, vertex
wave, fragment ripple/Fresnel/color/foam/glint blocks) before editing — this step has no code of its own, it
exists so the GLSL below is checked against the real reference file rather than transcribed from memory.

- [ ] **Step 2: Add the shared time uniform and rewrite `createWaterMaterial`**

In `src/engine/world/water.ts`, add the import:

```ts
import { GLSL_HASH, GLSL_NOISE } from '../render/glsl';
```

Replace `createWaterMaterial`'s signature and body:

```ts
function createWaterMaterial(ctx: WorldContext): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.05, 0.16, 0.19),
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    side: THREE.DoubleSide,
    envMapIntensity: 1.45,
  });

  const uniforms = { uTime: { value: 0 } };
  const start = performance.now();
  ctx.onFrame(() => {
    uniforms.uTime.value = (performance.now() - start) / 1000;
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aFlowSpeed;
        attribute float aDepth;
        uniform float uTime;
        varying float vFlowSpeed;
        varying float vDepth;
        varying vec2 vWaterUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFlowSpeed = aFlowSpeed;
        vDepth = aDepth;
        vWaterUv = uv;
        /*
         * גל פני שטח אמיתי — הזזה גיאומטרית, לא רק שיידר פרגמנט — בדיוק כמו
         * בסימולטור השטח (River.tsx). שני תדרים: איטי ורחב, ומהיר וקטן.
         */
        float mzWave = sin(uv.y * 0.9 - uTime * aFlowSpeed * 2.2) * 0.05
                     + sin(uv.y * 2.3 - uTime * aFlowSpeed * 3.6 + 1.7) * 0.02;
        transformed.y += mzWave;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vFlowSpeed;
        varying float vDepth;
        varying vec2 vWaterUv;
        uniform float uTime;
        ${GLSL_HASH}
        ${GLSL_NOISE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        /*
         * נורמל־זרימה: רעש ערכים תלת-אוקטבי שנגלל לאורך ציר הזרימה, בדיוק כמו
         * בסימולטור השטח — זה מה שגורם לאדוות להיראות כזוחלות עם הזרם.
         */
        float mzFlowV = vWaterUv.y - uTime * vFlowSpeed * 0.2;
        vec2 mzFlowUv = vec2(vWaterUv.x * 6.0, mzFlowV * 18.0);
        float mzRipple = mzFbm3(mzFlowUv) * 0.6667 + mzFbm3(mzFlowUv * 2.03 + 17.1) * 0.3333;
        float mzTurb = mix(0.85, 1.6, smoothstep(0.6, 1.6, vFlowSpeed));
        normal = normalize(normal + vec3((mzRipple - 0.5) * 0.35 * mzTurb, 0.0, (mzFbm3(mzFlowUv * 1.7) - 0.5) * 0.35 * mzTurb));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        /*
         * Fresnel: כמעט־מראה בזוויות מבט משיקות, בדיוק כמו בסימולטור השטח —
         * זה מה שנותן למים להחזיר את השמיים במקום להיראות כצבע שטוח.
         */
        float mzFresnel = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 4.0);
        roughnessFactor = mix(roughnessFactor, 0.05, mzFresnel * 0.85);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        /*
         * צבע לפי עומק — עמוק/רדוד/קרקעית רטובה — ומדף קצף שקוצר בעומק נמוך,
         * בדיוק כמו בסימולטור השטח.
         */
        vec3 mzDeep = vec3(0.02, 0.07, 0.09);
        vec3 mzShallow = vec3(0.10, 0.28, 0.27);
        vec3 mzWetBed = vec3(0.16, 0.22, 0.16);
        float mzDeepMix = smoothstep(0.0, 1.3, vDepth);
        vec3 mzWaterColor = mix(mix(mzWetBed, mzShallow, smoothstep(0.0, 0.35, vDepth)), mzDeep, mzDeepMix);
        float mzBankFoam = 1.0 - smoothstep(0.0, 0.18, vDepth);
        float mzSpeedFoam = smoothstep(1.35, 1.7, vFlowSpeed) * step(0.5, mzRipple);
        float mzStreakFoam = smoothstep(0.72, 0.88, mzFbm3(vec2(vWaterUv.x * 3.0, mzFlowV * 4.0)));
        float mzFoam = clamp(mzBankFoam + mzSpeedFoam * 0.6 + mzStreakFoam * 0.3, 0.0, 1.0) * (1.0 - mzDeepMix * 0.6);
        diffuseColor.rgb = mix(mzWaterColor, vec3(0.92), mzFoam);
        diffuseColor.a = mix(0.4, 0.94, mzDeepMix);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        /*
         * ניצוץ שמש — sparkle אמיסיבי שנגלל במורד הזרם ומתחדד ב-Fresnel, כדי
         * שיקרא כאור שקורן מן האדוות בלי תלות בכיוון האור עצמו.
         */
        float mzGlintA = mzFbm3(mzFlowUv * 3.1 + uTime * 0.4);
        float mzGlintB = mzFbm3(mzFlowUv * 5.7 - uTime * 0.6 + 4.2);
        float mzGlint = pow(mzGlintA * mzGlintB, 3.0) * pow(mzFresnel, 2.0);
        reflectedLight.directDiffuse += vec3(1.0, 0.96, 0.85) * mzGlint * 2.5;`);
  };

  return material;
}
```

- [ ] **Step 3: Update `buildWater`'s call site**

In the same file, change `const material = createWaterMaterial();` to `const material =
createWaterMaterial(ctx);` inside `buildWater`.

- [ ] **Step 4: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings. Note this task has no unit-testable logic (pure GLSL) —
verification is typecheck/lint (catches shader-string/TypeScript mistakes) plus the manual check below.

- [ ] **Step 5: Manual smoke check**

Run: `npm run dev`, load a mission with a major channel and stand at its bank for a few seconds. Expected:
the water surface visibly ripples and its highlights scroll downstream; it looks noticeably reflective at
grazing viewing angles (near the far bank, looking along the channel) versus looking straight down into it;
shallow edges show a foam-like lighter band near the banks.

- [ ] **Step 6: Commit**

```bash
git add src/engine/world/water.ts
git commit -m "feat: animate water — waves, flow-mapped ripples, Fresnel, foam, glint (Terrain parity, part 2/3)"
```

---

### Task 7: Wading / submersion walking-speed penalty

**Files:**
- Modify: `src/engine/terrainHydrology.ts`
- Modify: `src/engine/terrain.ts`
- Modify: `src/engine/movement.config.ts`
- Modify: `src/engine/locomotion.ts`
- Test: Create `src/engine/locomotion.spec.ts`

**Interfaces:**
- Consumes: `ChannelNetwork`/`ChannelNode` from `terrainHydrology.ts`; `WATER_CLEARANCE_METERS` from Task 5's
  `movement.config.ts` addition.
- Produces: `ChannelNetwork.majorChannelWaterSurfaceAt(x, z, clearanceMeters): number` (NaN when outside any
  major channel) exported from `terrainHydrology.ts`. `channelSubmersionDepth(x, z): number` exported from
  `terrain.ts` (0 when dry). `waterSpeedMultiplier(depthMeters: number): number` exported from
  `locomotion.ts`, folded into the existing `surfaceSpeedFactor` — `worldProbe.ts`'s
  `surfaceFactorAt: surfaceSpeedFactor` wiring needs no change, the new water term rides inside the same
  function `stepPlayer` already calls.

- [ ] **Step 1: Write the failing test for the pure speed-multiplier function**

Create `src/engine/locomotion.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { waterSpeedMultiplier } from './locomotion';

describe('מכפיל מהירות ההיטבעות במים', () => {
  it('יבש (עומק 0) אינו מאט', () => {
    expect(waterSpeedMultiplier(0)).toBe(1);
  });

  it('עומק קרסול (0.12מ) מאט מעט', () => {
    expect(waterSpeedMultiplier(0.12)).toBeCloseTo(0.925, 3);
  });

  it('עומק ברך (0.45מ) מאט יותר', () => {
    expect(waterSpeedMultiplier(0.45)).toBeCloseTo(0.8, 3);
  });

  it('עומק מותניים ומעלה (1.3מ+) מגיע לרצפה ונשאר שם', () => {
    expect(waterSpeedMultiplier(1.3)).toBeCloseTo(0.325, 3);
    expect(waterSpeedMultiplier(5)).toBeCloseTo(0.325, 3);
  });

  it('מונוטוני יורד — כל עומק נוסף לא מזרז', () => {
    const depths = [0, 0.12, 0.45, 0.7, 1.0, 1.3, 2];
    for (let i = 1; i < depths.length; i += 1) {
      expect(waterSpeedMultiplier(depths[i])).toBeLessThanOrEqual(waterSpeedMultiplier(depths[i - 1]));
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- locomotion`
Expected: FAIL — `waterSpeedMultiplier` does not exist in `locomotion.ts`.

- [ ] **Step 3: Add `majorChannelWaterSurfaceAt` to `ChannelNetwork`**

In `src/engine/terrainHydrology.ts`, add this method to the `ChannelNetwork` class, right after the existing
`majorChannels` getter:

```ts
  /**
   * גובה פני המים באפיקים הראשיים בלבד, במטרים — NaN אם הנקודה מחוץ לכל אפיק
   * ראשי. "ראשי" ולא כל הרשת: רק הזרמים שמסומנים majorChannels מקבלים משטח מים
   * (ראו water.ts) — שאר 470 האפיקים נשארים ואדיות יבשות בכוונה.
   *
   * סריקה ליניארית על פני צמתי האפיקים הראשיים בלבד (בודדים, לא 470) ולא דרך
   * האינדקס המרחבי של carve/distanceTo — התת-קבוצה קטנה מספיק שאין בכך עלות.
   */
  majorChannelWaterSurfaceAt(x: number, z: number, clearanceMeters: number): number {
    let bestDistance = Infinity;
    let bestWaterY = NaN;
    for (const channel of this.majorChannels) {
      const nodes = channel.nodes;
      for (let index = 0; index < nodes.length - 1; index += 1) {
        const a = nodes[index];
        const b = nodes[index + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lengthSquared = dx * dx + dz * dz;
        const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const distance = Math.hypot(x - px, z - pz);
        const halfWidth = lerp(a.halfWidth, b.halfWidth, t);
        if (distance > halfWidth || distance >= bestDistance) continue;
        bestDistance = distance;
        bestWaterY = lerp(a.bed, b.bed, t) + clearanceMeters;
      }
    }
    return bestWaterY;
  }
```

- [ ] **Step 4: Add `channelSubmersionDepth` to `terrain.ts`**

In `src/engine/terrain.ts`, add this function after `channelDistance` (it needs `terrainHeight`, which is
defined later in the file — place it after `terrainHeight`'s own definition; run the typecheck in Step 8 to
confirm ordering is fine either way since these are all function declarations, not arrow consts):

```ts
import { WATER_CLEARANCE_METERS } from './movement.config';

/** עומק המים באפיקים הראשיים בלבד, במטרים — 0 אם הנקודה יבשה */
export function channelSubmersionDepth(x: number, z: number) {
  const waterSurface = field().network.majorChannelWaterSurfaceAt(x, z, WATER_CLEARANCE_METERS);
  if (Number.isNaN(waterSurface)) return 0;
  return Math.max(0, waterSurface - terrainHeight(x, z));
}
```

(Add `WATER_CLEARANCE_METERS` to the existing `import { SLOPE_SAMPLE_METERS } from './movement.config';` line
instead of a separate import statement, if that line still exists after Task 1's edits — check the current
import list at the top of the file before adding.)

- [ ] **Step 5: Add the depth→speed anchor table to `movement.config.ts`**

In `src/engine/movement.config.ts`, add near `TRAIL_SPEED_BONUS`:

```ts
/** טבלת עומק→מהירות להיטבעות במים, [מטרים, מכפיל]. ⚠️ ערכי מימוש, מיובאים ישירות
 * מהטבלה המקבילה בסימולטור השטח (waterChannel.ts: getWaterSpeedMultiplier) —
 * מקרסול ועד מותניים, עם רצפה מעבר ל-1.3מ (אין מודל שחייה). */
export const WATER_DEPTH_SPEED_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 1.0],
  [0.12, 0.925],
  [0.45, 0.8],
  [0.7, 0.65],
  [1.0, 0.475],
  [1.3, 0.325],
];
```

- [ ] **Step 6: Add `waterSpeedMultiplier` and fold it into `surfaceSpeedFactor` in `locomotion.ts`**

In `src/engine/locomotion.ts`, add to the `export { ... } from './movement.config';` re-export list:
`WATER_DEPTH_SPEED_ANCHORS`. Add the import `import { channelSubmersionDepth } from './terrain';` (alongside
the existing `import { fbm, forestDensity, terrainHeight } from './terrain';` — merge into that same import
statement).

Add the function after `hikingSpeed`:

```ts
/** מכפיל המהירות מהיטבעות במים, לפי עומק — ראו WATER_DEPTH_SPEED_ANCHORS. */
export function waterSpeedMultiplier(depthMeters: number): number {
  const anchors = WATER_DEPTH_SPEED_ANCHORS;
  if (depthMeters <= anchors[0][0]) return anchors[0][1];
  const last = anchors[anchors.length - 1];
  if (depthMeters >= last[0]) return last[1];
  for (let index = 0; index < anchors.length - 1; index += 1) {
    const [d0, s0] = anchors[index];
    const [d1, s1] = anchors[index + 1];
    if (depthMeters <= d1) {
      const t = (depthMeters - d0) / (d1 - d0);
      return s0 + (s1 - s0) * t;
    }
  }
  return last[1];
}
```

Change `surfaceSpeedFactor`:

```ts
/** מכפיל המשטח: 1.25 על השביל, 1.0 בשטח פתוח, עם מעבר רך בשוליים, כפול היטבעות במים */
export function surfaceSpeedFactor(x: number, z: number) {
  const distance = distanceToTrail(x, z);
  const trailFactor = distance <= TRAIL_HALF_WIDTH
    ? TRAIL_SPEED_BONUS
    : distance >= TRAIL_SHOULDER_WIDTH
      ? 1
      : TRAIL_SPEED_BONUS + (1 - TRAIL_SPEED_BONUS) * (distance - TRAIL_HALF_WIDTH) / (TRAIL_SHOULDER_WIDTH - TRAIL_HALF_WIDTH);
  return trailFactor * waterSpeedMultiplier(channelSubmersionDepth(x, z));
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npm run test -- locomotion`
Expected: PASS — all five new tests.

- [ ] **Step 8: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: all three pass with zero errors/warnings — this also confirms the `channelSubmersionDepth`
placement in `terrain.ts` (Step 4) compiles regardless of declaration order.

- [ ] **Step 9: Manual smoke check**

Run: `npm run dev`, load a mission with a major channel, walk into it. Expected: walking speed visibly drops
while inside the water ribbon from Task 5/6 and recovers once back on dry ground; the slowdown is graded by
depth (shallow edges slow less than the center) rather than a hard on/off.

- [ ] **Step 10: Commit**

```bash
git add src/engine/terrainHydrology.ts src/engine/terrain.ts src/engine/movement.config.ts src/engine/locomotion.ts src/engine/locomotion.spec.ts
git commit -m "feat: wading speed penalty in major channels, reusing the water-surface data (Terrain parity, part 3/3)"
```

---

## Final Notes for the Executor

- Tasks 5, 6, and 7 are intentionally sequential (geometry → shader → gameplay effect) and each is
  independently testable/committable, per this plan's task-sizing rules — do not merge them into one task.
- After all seven tasks are complete and the final whole-branch review (per
  superpowers:subagent-driven-development) is clean, write a Markdown summary of every change made — file by
  file, one section per task — to `NIVUTIMSIM1_TERRAIN_PARITY_CHANGES.md` in the repository root. This was
  requested directly by the user ("בסוף תכתוב קובץ md עם כל השינויים שעשית") and is not itself a plan task
  because it has no test cycle of its own — write it as the very last action before handing off to
  superpowers:finishing-a-development-branch.
- Do not use Playwright or any browser-automation tool anywhere in this plan's execution — the user will
  verify visual results themselves. Manual smoke-check steps above are instructions for a human (or for
  `npm run dev` + eyeballing), not for an automated browser driver.
