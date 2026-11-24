"""Export the evaluated facial UV surface used by the local texture trial."""
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'clean-pbr-v3/Fann-clean-pbr-v3.blend'
OUTPUT = HERE / 'clean-pbr-v3/reference-texture'


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    rig.data.pose_position = 'REST'
    body = bpy.data.objects['Fann_Clean_Body']
    bpy.context.view_layer.update()
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh(preserve_all_data_layers=True,
                             depsgraph=bpy.context.evaluated_depsgraph_get())
    mesh.calc_loop_triangles()
    uv = mesh.uv_layers.active.data
    vertices, uvs, normals = [], [], []
    normal_matrix = evaluated.matrix_world.to_3x3().inverted().transposed()
    for triangle in mesh.loop_triangles:
        corners = [evaluated.matrix_world @ mesh.vertices[mesh.loops[i].vertex_index].co
                   for i in triangle.loops]
        center = sum(corners, corners[0] * 0) / 3
        if not (1.30 < center.z < 1.49 and center.y < -.04):
            continue
        for loop_index, point in zip(triangle.loops, corners):
            vertices.append(tuple(point))
            uvs.append(tuple(uv[loop_index].uv))
            normal = mesh.vertices[mesh.loops[loop_index].vertex_index].normal
            normals.append(tuple((normal_matrix @ normal).normalized()))
    evaluated.to_mesh_clear()
    if not vertices:
        raise ValueError('No evaluated face triangles with UV coordinates')
    np.savez_compressed(OUTPUT / 'face-surface.npz', positions=np.asarray(vertices),
                        uvs=np.asarray(uvs), normals=np.asarray(normals))
    print('FANN_FACE_UV_EXPORTED', len(vertices) // 3, 'triangles', flush=True)


if __name__ == '__main__':
    main()
