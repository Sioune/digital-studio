# OpenVDB surface reconstruction experiments

Both independent experiments completed. Neither currently meets the Fann
appearance requirement. These geometry candidates have no UV, material bake,
skeleton or studio integration.

The input was the same `cleaned-prepared.glb`, with original Pixal export frame
and source SHA256 `b1e1401128378ec6a00fbd314ca368aa1a7706ebebf35d3efcb699ba0ece4b19`.
The source geometry was preserved. Review cameras reproduce the PI front/back
alignment without changing exported vertices or the subsequent texture grid.

## Actual topology measurements

| Stage | Vertices | Triangles | Duplicate faces | Boundary edges | Nonmanifold edges | Two-face winding conflicts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Input | 230,324 | 834,348 | 0 | 65,845 | 311,063 | 1,057 |
| Voxel 0.0014 before decimation | 575,366 | 1,164,542 | 506 | 1,148 | 506 | 0 |
| Voxel 0.0014 after decimation | 118,164 | 249,999 | 115 | 1,426 | 713 | 0 |
| Voxel 0.002 before decimation | 261,272 | 529,736 | 181 | 432 | 181 | 0 |
| Voxel 0.002 after decimation | 121,527 | 249,999 | 33 | 928 | 263 | 0 |

All four reconstructed stages remain non-watertight and fail the current
winding-consistency definition because nonmanifold edges remain. The Blender
exporter also warned that each decimated mesh was invalid and could export
incorrectly. Those warnings remain unresolved, and these exports are retained
as failed experiments.

## Visual result

Actual front, quarter, side, back, face and both-hand clay images were rendered.
At 0.0014 the face, chest and forearms form visible open lattice/fragment shells.
At 0.002 these defects already occur in the OpenVDB stage before Decimate.
Decimate then coarsens them into larger triangular gaps. The larger voxel size
reduces numerical defect counts, but the forehead, skin and clothing remain
visibly broken. Main hair and finger outlines remain recognizable, while the
wrist, palm and forearm surfaces remain damaged. Neither candidate should be
treated as a repaired character ready for rigging.

The two runs took approximately 41.9 and 23.9 seconds respectively. Both Blender
processes exited. A different surface reconstruction method can now run without
overlapping this workload.

## Review files

- `voxel-0014/surface-report.json`, two geometry GLBs and an editable `.blend`.
- `voxel-0014/source-*.png` and `candidate-*.png`.
- `voxel-0020/surface-report.json`, two geometry GLBs and an editable `.blend`.
- `voxel-0020/source-*.png`, `openvdb-*.png`, and `candidate-*.png`.

The first run used a relative image path. Blender resolved it under
`C:/design/fann-pixal3d-surface/voxel-0014/`. Its 16 PNG files, comprising eight
source views and eight candidate views, were safely copied into the experiment
folder. The command containing move and empty-directory removal steps was
rejected by automatic approval review with the generic `blocked by policy`
response. No more specific reason was returned. The 16 original PNG duplicates
remain in that exact accidental directory. The
script now resolves input and output to absolute paths before Blender actions,
and the second run wrote directly to the intended workspace folder.

## Reproduction

```powershell
& "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --threads 4 --python "design/fann-pixal3d-surface/voxel_surface.py" -- --voxel-size 0.0014 --output "design/fann-pixal3d-surface/new-0014-run"
```

The script uses zero adaptivity, pole fixing, volume preservation, explicit
triangulation and a 250,000-face Decimate target. It records actual counts after
each stage and renders the source, OpenVDB result and decimated result using the
same camera and neutral clay. It does not add a primitive face or replace the
source files.
