# TODO

Ordered. One at a time, top to bottom.

## Already in place

- Input buffering (jump, 0.15 s) and coyote time (0.12 s)
- Grounded grace window (0.16 s) so single-frame physics noise cannot flicker state
- Acceleration and deceleration curves, separate air control
- Spring-arm camera with sphere-cast collision, positional lag, sprint FOV boost
- Grid blend space with gait phase sync and play-rate warping
- Animation state machine with crossfades and root-motion one-shots
- Root motion: curve capture, clip flattening, per-frame delta to the controller
- Foot IK: two-bone solve with pole vector, pelvis adjustment, ground-normal
  alignment, penetration fix-up
- Slope handling: climb limit, slide angle, autostep, snap-to-ground
- Wall sliding and stair traversal via the Rapier character controller

## A. Foundation

1. ~~Fix the `Walk_Loop` root-motion registry entry.~~ Done. The real cause was
   GLTFLoader sharing one typed array between clips with identical root
   accessors, eleven groups of them. Flattening wrote into that shared array and
   destroyed the root motion of every other clip in the group. Flattening now
   allocates its own array. Clips carrying root motion went 25 to 27.
2. ~~Remove the diagnostic recorder and refresh the README.~~ Done.
3. ~~Animation layers with per-bone masking.~~ Done. `AnimationLayer` derives
   its mask from the spine subtree, 53 bones with a 0.3 / 0.65 / 1.0 falloff
   across the spine so the waist has no seam. Applied after the mixer by
   slerping masked bones, because the three.js mixer weighted-averages every
   property and cannot express an override. Verified: leg bones move by exactly
   zero while the arms are driven. `E` plays a placeholder upper body action.
4. ~~Interruptible animations: cancel windows and animation events.~~ Done.
   `ActionRunner` tracks the running action's normalised time, fires named
   events once each, and gates cancels per kind. Timings live in
   `CONFIG.actions`. The roll's old hardcoded early exit is now just its `move`
   cancel window, so there is one mechanism rather than two. Verified: a dodge
   at 0.08 is refused and at 0.44 is allowed, rolls cannot chain, and the
   invulnerable and vulnerable markers fire in order exactly once.
   Follow-up fix: an action is now bound to its time source at `begin`. Reading
   the layer clip whenever one existed meant a roll cancelled out of a jab was
   measured against the jab's progress, satisfied its own move-cancel window
   immediately and aborted after a single frame. Cancelling a layer action also
   uses a shorter fade so the outgoing clip does not linger over the new one.
5. ~~Landing prediction.~~ Done. While falling, a downward cast plus the
   projectile equation give time to impact, and `Jump_Land` starts blending when
   that drops under `landLeadTime`. Measured: the clip begins 149 ms before
   touchdown against a predicted 0.144 s.
6. ~~Momentum pass.~~ Done. Velocity is now accelerated as a vector rather than
   the direction snapping and only the speed ramping, and `horizontalSpeed` is
   derived from it so the blend space always sees true speed. Acceleration and
   turn rate both fall off with speed, since an exponential approach alone has a
   speed-independent time constant and gave walk and sprint identical response.
   Coast after releasing input: walk 0.04 m, jog 0.20 m, sprint 0.56 m.

## B. Traversal

7. Slide. `Slide_Start` / `Slide_Loop` / `Slide_Exit`, 4 m / 9 m / 2 m of baked
   root motion.
8. Ledge detection and mantle using `ClimbUp_1m` (1.68 m root motion).
9. Motion warping, so the mantle and vault reach ledges at heights the clip was
   not authored for. Needed before traversal stops looking canned.
10. `NinjaJump_Start` / `Idle_Loop` / `Land` as a second jump or high jump.

## C. Combat

11. Hit and hurt framework: hitboxes, damage, invulnerability windows. Nothing
    else in this section works without it.
12. Sword combo tree. `Sword_Regular_A/B/C` with `_Rec` recoveries plus the
    combo clips, driven by the cancel windows from item 4.
13. Shield: `Idle_Shield_Loop`, `Idle_Shield_Break`, `Shield_Dash`,
    `Shield_OneShot`.
14. Unarmed chain: `Punch_Jab`, `Punch_Cross`, `Melee_Hook` and its recovery.
15. Directional dodge. Only one `Roll` exists, so side and back rolls need
    warping or mirroring.
16. Ranged. `Pistol_Aim_Down/Neutral/Up` as a vertical aim blend on the upper
    body layer, plus shoot and reload.
17. Magic. `Spell_Simple_Enter` / `Idle_Loop` / `Shoot` / `Exit`.

## D. World

18. Interaction: `Interact`, `PickUp_Table`, `Chest_Open`, `Consume`, with the
    character auto-aligning to the target before the clip plays.
19. Carry and push states: `Walk_Carry_Loop`, `Push_Loop`.
20. Enemy AI using the zombie set, wired to the hit framework from item 11.
21. Swimming volume with `Swim_Idle_Loop` and `Swim_Fwd_Loop`.

## E. Feel

22. Procedural look-at for head and spine.
23. Camera shake scaled to landing force, plus a subtle sprint bob.
24. Footstep audio with per-surface variation, landing and cloth sounds.
25. Micro feedback: landing dust, animation compression on impact.

## F. Blocked on missing clips

The packs contain no strafe, backward, turn-in-place or start/stop clips. These
stay blocked until those are sourced.

26. Turn-in-place and pivots. Currently the character rotates by damping toward
    the input direction, which slides on large turns.
27. Lock-on with strafe locomotion. The defining souls-like mechanic.
    `BlendSpace` already handles a 2D grid, so this is a config change once the
    clips exist.
28. Start and stop transition animations.
29. Motion matching. Needs a far larger clip database than 85 and is not worth
    it at this scale.
