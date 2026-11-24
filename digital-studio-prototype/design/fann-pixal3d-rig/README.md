# Pixal3D Fann rig candidate preparation

The scripts in this folder prepare an independent skin-transfer candidate from
the completed textured Pixal3D asset. They do not modify the studio or accept raw
unrigged geometry as a deployed character.

## Current verified preparation

`source/Fann-existing-rig.glb` is a stable copy of the current 53-bone character.
Its SHA256 is `7a90a9b26d72ddb6772b9f140bb954e4172a3332b0d6da826b2e0a66179f327e`.
It has `Fann_Tech_Idle` (5 seconds), `Fann_Tech_Walk_InPlace` (4/3 seconds), and
`Fann_Talk` (5 seconds).

The Blender `POLYINTERP_NEAREST` method was actually tested on a three-vertex
synthetic target above a two-triangle weighted source. Interpolated weights
matched the analytic values, normalization left zero unbound vertices, and
weight sums were approximately 1 within float32 rounding. A second test pruned
six bone influences to four, removed a non-bone group, and verified exact
preservation of vertex coordinates, topology, UVs and custom corner normals
through transfer and weight-only normalization. The evidence is
`method-self-test.json`. This method test does not establish the final Pixal
character's hand, face or locomotion deformation quality.

## Binding after the material asset is complete

Run from the project root. The `--model` input must be the completed static GLB
with real texture images. No default face-count limit is imposed. An explicit
`--max-input-triangles` value may be supplied when the caller requires a limit.
The GLB report records unique POSITION-accessor vertices, the sum of primitive
vertices, triangle corners as loops, mesh names/count and primitive count. The report also records actual imported
Blender vertex and loop counts, UV layers and custom-normal presence.

`--patch-model "PATH-TO-TEXTURED-PATCH.glb"` optionally appends an independent
static PBR patch before joining the target meshes. It must use the same asset
coordinate frame as the body. The body and patch receive the same subsequent
alignment and weight transfer. Patch images/static-skin status are checked, and
its resolved path, SHA256 and GLB information are recorded separately. This
allows a small forehead patch to accompany a completed body without exporting
the dense static body a second time.

```powershell
& "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --python "design/fann-pixal3d-rig/rig_candidate.py" -- --model "PATH-TO-COMPLETED-TEXTURED.glb" --output "design/fann-pixal3d-rig/candidate"

& "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --python "design/fann-pixal3d-rig/verify_rig.py" -- --model "design/fann-pixal3d-rig/candidate/Fann-Pixal3D-rig-candidate.glb" --output "design/fann-pixal3d-rig/verification" --render
```

The alignment rotates the Pixal asset by 180 degrees about the Blender world
vertical axis, uniformly matches its rest-pose top/bottom to the retained rig's
rest height, and centers its horizontal bounds. The Pixal raw export coordinate
convention stays intact in its original files. This additional candidate-space
alignment follows the actual front/back comparison with the studio character.

Weight transfer operates on the retained rig's rest-pose source surface. The
candidate keeps up to four normalized influences per vertex. Normalization edits
vertex-group weights directly and skips already-normalized vertices. It does
not create a full BMesh copy. The report records
discarded influence mass and nearest-source distances for hands/fingers,
forearms, legs, shoes and head/neck. A missing deform layer or an unbound vertex
causes an explicit failure, with no placeholder skin substituted. Region bounds
use running aggregates and exact distance quantiles from compact float32 arrays.

The output retains the source rig and three named animation clips. The builder
measures posed mesh and shoe positions, exports GLB, checks exported bone/clip
identities and durations, and saves a separate editable Blender file.
`verify_rig.py` reimports the exported GLB and checks the actual imported weights,
complete pose sequences, finite geometry, shoe minima and optional textured
front/side/back/walk/talk review images. Optional images use the actual imported
Principled PBR materials in Cycles CPU with area lights and a neutral world.
Additional face, left/right idle hand and left/right talking hand close-ups use
the current posed bones as camera targets. Camera targets, render settings,
loaded images and material input links are recorded in the verification report.

The new mesh must have its shoe support windows, actual stride and runtime
movement recalibrated. The retained character's old stride measurements cannot
be used to claim that the new skinned model has already passed locomotion or
studio acceptance.

## Offline stride measurement preparation

`measure_stride.py` reads camera position, look-at, vertical span and actor
normalization from the current `dist/fann-3d.js`, then measures an exported
skinned candidate in Blender. It tracks the same material vertex IDs through
each accepted low-sole support window. Per-frame minimum positions are used to
find windows and contact intervals, and never replace the fixed material points
in stride regression.

It outputs new model height, analytical front/side/back body-to-host projection,
model forward stride, host stride, contact intervals, `contact_phases`, vertex IDs, accepted and
uncertain windows. Ambiguous support or contact conditions produce unknown
calibration values. Current preparation has passed syntax checking only. It
has not measured a new Pixal rig because no visually accepted surface has yet
been bound. Runtime WebGL/CSS comparison remains pending after actual offline
calibration.

`--normalization-bounds` accepts a JSON with `source_model_sha256` and
`glb_default.gltf_world_bounds`. It uses native GLB default skin bounds before
animation playback. The measured v2 asset uses this path because Blender
automatically activates Idle during import. The fallback explicitly evaluates
armature REST geometry. The chosen bounds and source are recorded.

`contact_phases` stays unknown when two grounded low-sole intervals are absent.
The separate `stopping.stop_phases` field estimates equal-sole-height stopping
poses by linear interpolation between measured samples. Its report includes
the brackets, sample spacing, sole heights and elevation above the cycle ground.
Those candidates describe stopping poses and require runtime transition review.

`compare_calibration_sources.py` compares logical accessor byte streams by body
material name, skin joints/inverse-bind matrices, all animation channels, and
native default skinned bounds. An exact v2/v3 match is recorded in
`v2-v3-calibration-equivalence.json`, and `v2-calibration.json` retains its actual
measured source plus the separately identified equivalent v3 asset.

```powershell
& "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --python "design/fann-pixal3d-rig/measure_stride.py" -- --model "design/fann-pixal3d-rig/candidate/Fann-Pixal3D-rig-candidate.glb" --output "design/fann-pixal3d-rig/new-model-calibration.json"
```
