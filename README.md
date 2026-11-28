# Web-SoulsLike

A third person character controller in Three.js and Rapier, driven by the
Quaternius Universal Animation Library. It implements root motion, foot IK, and
blend space locomotion with an animation state machine.

## Running

```sh
npm install
npm run dev
```

Open http://localhost:5174 and click the canvas to capture the mouse.

```sh
npm run build
npm run preview
```

## Controls

| Key | Action |
| --- | --- |
| W A S D | move, camera relative |
| Shift | sprint |
| Alt | walk |
| Ctrl or C | crouch |
| Space | jump |
| Q | dodge roll, root motion driven |
| R | collapse and get up, root motion driven |
| B | toggle the collider debug flag |
| mouse, wheel | look, zoom. Esc releases the pointer |

## Animation data

Only the `_RM` files are shipped. The plain and `_RM` builds carry the same clip
list and differ only in baked root displacement, so the in place versions are
derived at load by flattening the root translation curve. UAL2 is loaded for its
clips and its mesh is discarded. The merged set is 85 clips, 26 of which carry
root motion.

Blend space sample speeds were measured from the baked root displacement of each
clip rather than estimated:

| clip | displacement | duration | speed |
| --- | --- | --- | --- |
| Walk_Loop | 1.300 m | 1.333 s | 0.975 m/s |
| Jog_Fwd_Loop | 5.000 m | 0.933 s | 5.357 m/s |
| Sprint_Loop | 5.500 m | 0.667 s | 8.250 m/s |
| Crouch_Fwd_Loop | 1.500 m | 2.000 s | 0.750 m/s |
| Roll | 4.991 m | 1.467 s | one shot |

Those numbers are the blend axis coordinates in `src/config.js`. The gameplay
speeds are separate and lower, so the blend space picks weights whose combined
authored speed matches whatever the character is actually moving at.

## Layout

```text
src/anim      RootMotion, BlendSpace, StateMachine, FootIK
src/char      Character movement and state selection
src/world     Physics wrapper, ProvingGround test level
src/camera    spring arm follow camera
src/core      fixed step loop, GLB loading
```

## Testing

The proving ground exists to make each system visibly pass or fail.

Locomotion: hold walk, jog and sprint on flat ground and watch the planted foot.
Walk and crouch hold contact almost exactly. Jog and sprint blend two clips with
different stride lengths, so some residual slide is expected there.

Root motion: roll repeatedly and confirm the travel distance stays near 4.99 m
regardless of frame rate. Measured at 4.91 m.

Foot IK: walk the four staircases at x = 6, 10.2, 14.4 and 18.6, and the five
slopes at x = -18 through 0.4. Sole to ground error when planted is under a
millimetre on flat ground and slopes, and the ninetieth percentile gap while
descending stairs is 0.08 m.

Collapse: press R. `Death01` plays with root motion into a supine pose, then
`LayToIdle` stands the character back up. Both clips are authored to meet, so
the handoff needs no blending help.

## Things worth knowing

Rapier's capsule character controller will not step higher than the capsule
radius, which is 0.3 m here, whatever `autostepHeight` is set to. Measured
directly: 0.30 m climbs and 0.32 m does not. The proving ground stairs stay
within that band.

`groundStick` is small on purpose. A large downward velocity while grounded
makes the movement vector point mostly down, and the slope projection then
cancels forward progress at walking speed. Because the controller still reports
a few airborne frames at sprint, animation and foot IK read a grounded grace
window rather than the raw flag, so single frame noise cannot flicker the state.

The pelvis bone's parent uses a Z up convention. Its local +Y maps to world -Z,
so the foot IK pelvis offset is transformed into the parent frame before being
applied. Writing to `pelvis.position.y` directly moves the character forward
rather than down.

GLTFLoader shares one typed array between clips whose root translation accessors
are identical, eleven groups of them here. Flattening writes a new array rather
than into the existing one, otherwise flattening one clip silently destroys the
root motion of every clip sharing its data.

The only stand up clip in the asset packs is `LayToIdle`, which is face up.
There are no strafe, backward, turn in place or start and stop clips, which is
what blocks lock on movement and turn in place. See TODO.md.

## Assets

Quaternius Universal Animation Library 1 and 2, CC0.

## License

GPL-3.0-or-later. See [LICENSE](./LICENSE).
