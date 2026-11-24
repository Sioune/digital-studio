"""Decode retained real texture latents, then bake an independent CPU GLB."""
import argparse
import gc
import functools
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import time

import numpy as np


def isolated_process_memory():
    """Same Windows counters as the decoder, without importing Torch."""
    import ctypes
    import os
    if os.name != 'nt':
        return {}
    class Counters(ctypes.Structure):
        _fields_ = [('cb',ctypes.c_ulong),('faults',ctypes.c_ulong)] + [
            (name,ctypes.c_size_t) for name in ['peak_working_set','working_set','peak_paged_pool',
            'paged_pool','peak_nonpaged_pool','nonpaged_pool','pagefile','peak_pagefile']]
    counters = Counters()
    counters.cb = ctypes.sizeof(counters)
    kernel = ctypes.windll.kernel32
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    read = ctypes.windll.psapi.GetProcessMemoryInfo
    read.argtypes = [ctypes.c_void_p,ctypes.POINTER(Counters),ctypes.c_ulong]
    if not read(kernel.GetCurrentProcess(),ctypes.byref(counters),counters.cb):
        raise OSError('Cannot read projection worker memory')
    return {name+'_gib':getattr(counters,name)/1024**3
            for name in ['working_set','peak_working_set','pagefile','peak_pagefile']}


def bvh_projection_worker():
    """Open3D-only entry point, before importing the neural environment."""
    import open3d as o3d
    import trimesh
    parser = argparse.ArgumentParser()
    parser.add_argument('--bvh-worker',action='store_true')
    parser.add_argument('--raw-geometry',type=Path,required=True)
    parser.add_argument('--positions',type=Path,required=True)
    parser.add_argument('--projected',type=Path,required=True)
    parser.add_argument('--chunk',type=int,default=65536)
    args = parser.parse_args()
    if not 1 <= args.chunk <= 65536:
        raise ValueError('Closest-point query chunks must contain 1..65536 rows')
    started = time.monotonic()
    # Trimesh's Python GLB reader handles Windows Unicode paths. The native
    # Open3D file reader cannot reliably open the user's Chinese directory.
    mesh = trimesh.load(args.raw_geometry,force='mesh',process=False)
    if not len(mesh.vertices) or not len(mesh.faces):
        raise ValueError('The original raw surface contains no triangles')
    # Both the UV query points and the BVH must be in decoder-grid space.
    # The raw file has the reference GLB rotation, which is self-inverse.
    mesh_vertices = np.asarray(mesh.vertices,dtype=np.float32)*np.array([-1,1,-1],dtype=np.float32)
    mesh_faces = np.asarray(mesh.faces,dtype=np.uint32)
    scene = o3d.t.geometry.RaycastingScene()
    scene.add_triangles(o3d.core.Tensor(mesh_vertices,dtype=o3d.core.Dtype.Float32),
                        o3d.core.Tensor(mesh_faces,dtype=o3d.core.Dtype.UInt32))
    raw_vertices,raw_triangles = len(mesh.vertices),len(mesh.faces)
    del mesh,mesh_vertices,mesh_faces
    gc.collect()
    positions = np.load(args.positions,mmap_mode='r',allow_pickle=False)
    if positions.ndim != 2 or positions.shape[1] != 3:
        raise ValueError('BVH projection queries must be [N,3] decoder-grid points')
    args.projected.parent.mkdir(parents=True,exist_ok=True)
    projected = np.lib.format.open_memmap(args.projected,mode='w+',dtype=np.float32,shape=positions.shape)
    distances = np.empty(len(positions),dtype=np.float32)
    for start in range(0,len(positions),args.chunk):
        stop = min(start+args.chunk,len(positions))
        query = np.asarray(positions[start:stop],dtype=np.float32)
        if not np.isfinite(query).all():
            raise ValueError('BVH projection input contains non-finite points')
        closest = scene.compute_closest_points(o3d.core.Tensor(query,dtype=o3d.core.Dtype.Float32))
        points = closest['points'].numpy()
        if not np.isfinite(points).all():
            raise ValueError('BVH projection returned non-finite surface points')
        projected[start:stop] = points
        distances[start:stop] = np.linalg.norm(points-query,axis=1)
        print(json.dumps({'phase':'raw_surface_projection','completed':stop,'total':len(positions)}),flush=True)
    projected.flush()
    statistics = {
        'backend':'Open3D.t.geometry.RaycastingScene.compute_closest_points CPU',
        'open3d_version':o3d.__version__,'raw_vertices':raw_vertices,'raw_triangles':raw_triangles,
        'torch_imported_in_worker':'torch' in sys.modules,
        'queries':len(positions),'maximum_chunk_rows':args.chunk,
        'query_frame':'decoder-grid','raw_frame_conversion':'inverse reference GLB rotation (-x,y,-z)',
        'distance_mean':float(distances.mean()) if len(distances) else 0,
        'distance_p50':float(np.percentile(distances,50)) if len(distances) else 0,
        'distance_p95':float(np.percentile(distances,95)) if len(distances) else 0,
        'distance_p99':float(np.percentile(distances,99)) if len(distances) else 0,
        'distance_max':float(distances.max()) if len(distances) else 0,
        'elapsed_seconds':time.monotonic()-started,
        'worker_memory':isolated_process_memory(),
        'cuda_bvh_numerical_equivalence':'unverified',
    }
    args.projected.with_suffix('.json').write_text(json.dumps(statistics,indent=2),encoding='utf-8')
    print(json.dumps({'phase':'raw_surface_projection_complete',**statistics}),flush=True)


if __name__ == '__main__' and '--bvh-worker' in sys.argv:
    bvh_projection_worker()
    raise SystemExit()


from PIL import Image
import torch
import trimesh
from trimesh.visual.material import PBRMaterial

from decoder_cpu import Budget, Checkpoint, available_memory, process_memory
from run_shape import digest
from texture_cpu import TextureDecoder, check_texture_checkpoint, validate_guides, sample_texture_attributes, REFERENCE_SOURCES


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def load_baker():
    path = HERE.parent / 'pixal3d-mac-research/trellmlx/texture_bake.py'
    spec = importlib.util.spec_from_file_location('pixal_cpu_texture_bake', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def load_surface_mesh(path, frame='official-glb'):
    if path.suffix.lower() == '.npz':
        with np.load(path,allow_pickle=False) as saved:
            normals = np.asarray(saved['normals']) if 'normals' in saved else None
            mesh = trimesh.Trimesh(vertices=saved['vertices'],faces=saved['faces'],vertex_normals=normals,process=False)
    else:
        # The older base-environment Scene -> force='mesh' conversion drops
        # custom normals. Keep each geometry's cache through its transform.
        scene = trimesh.load(path,force='scene',process=False)
        parts = []
        normal_parts = []
        for node in scene.graph.nodes_geometry:
            transform,geometry_name = scene.graph[node]
            part = scene.geometry[geometry_name].copy(include_cache=True)
            part.apply_transform(transform)
            parts.append(part)
            normal_parts.append(part._cache.cache.get('vertex_normals'))
        if len(parts) == 1:
            mesh = parts[0]
        else:
            mesh = trimesh.util.concatenate(parts)
            if all(normals is not None for normals in normal_parts):
                mesh.vertex_normals = np.concatenate(normal_parts)
    explicit_normals = mesh._cache.cache.get('vertex_normals')
    if explicit_normals is not None:
        explicit_normals = np.asarray(explicit_normals,dtype=np.float32).copy()
    if not len(mesh.vertices) or not len(mesh.faces) or not np.isfinite(mesh.vertices).all():
        raise ValueError('The selected material surface contains no finite triangle mesh')
    if frame == 'official-glb':
        mesh.vertices = np.asarray(mesh.vertices,dtype=np.float32)*np.array([-1,1,-1],dtype=np.float32)
        if explicit_normals is not None:
            mesh.vertex_normals = explicit_normals*np.array([-1,1,-1],dtype=np.float32)
    elif frame != 'decoder-grid':
        raise ValueError('Surface frame must be official-glb or decoder-grid')
    return mesh


def surface_provenance(path, raw_sha256, frame, sidecar=None):
    record = {'path':str(path),'sha256':digest(path),'bytes':path.stat().st_size,
              'declared_frame':frame,'raw_source_sha256':raw_sha256,
              'kind':'explicit derived surface'}
    if sidecar is not None:
        record['provided_provenance'] = json.loads(sidecar.read_text(encoding='utf-8'))
        record['provenance_file'] = str(sidecar)
    return record


def sample_projected_attributes(positions,voxel_coords,attrs,grid_size,*,raw_geometry,
                                projection_python,folder,chunk,statistics,projection_statistics,
                                temporary_bytes):
    folder.mkdir(parents=True,exist_ok=True)
    queries = folder/'uv-query-points.npy'
    projected = folder/'raw-surface-points.npy'
    np.save(queries,np.asarray(positions,dtype=np.float32),allow_pickle=False)
    subprocess.run([str(projection_python),str(Path(__file__).resolve()),'--bvh-worker',
                    '--raw-geometry',str(raw_geometry),'--positions',str(queries),
                    '--projected',str(projected),'--chunk',str(chunk)],check=True)
    projection_statistics.update(json.loads(projected.with_suffix('.json').read_text(encoding='utf-8')))
    surface_points = np.load(projected,mmap_mode='r',allow_pickle=False)
    if surface_points.shape != positions.shape:
        raise ValueError('BVH projection cardinality differs from the UV queries')
    return sample_texture_attributes(surface_points,voxel_coords,attrs,grid_size,
                                    statistics=statistics,temporary_bytes=temporary_bytes)


def preserve_uv_topology(vertices,faces,uvs,vmapping,source_vertices,source_faces):
    """Retain explicit source vertex identities even at coincident positions."""
    source_points = np.asarray(source_vertices)[source_faces]
    uv_points = np.asarray(vertices)[faces]
    if not np.allclose(uv_points,source_points,atol=1e-7,rtol=0):
        matching = np.all(np.isclose(uv_points[:,:,None,:],source_points[:,None,:,:],atol=1e-7,rtol=0),axis=3)
        if np.any(matching.sum(axis=1)!=1) or np.any(matching.sum(axis=2)!=1):
            raise ValueError('UV atlas triangle order no longer corresponds to the supplied surface')
        # Restore source face corner order if the atlas changed a local
        # winding/cyclic order. Geometry and normal orientation stay sourced.
        faces = np.take_along_axis(faces,matching.transpose(0,2,1).argmax(axis=2),axis=1)
    vmapping = np.asarray(vmapping,dtype=np.int64)
    if np.array_equal(vmapping[faces],source_faces):
        return vertices,faces,uvs,vmapping
    # Some atlas welds may merge colocated input vertices. Separate by BOTH
    # atlas UV vertex and original source vertex, never by position alone.
    pairs = np.column_stack((np.asarray(faces).ravel(),np.asarray(source_faces).ravel()))
    unique,inverse = np.unique(pairs,axis=0,return_inverse=True)
    return (np.asarray(source_vertices)[unique[:,1]],inverse.reshape(np.asarray(faces).shape),
            np.asarray(uvs)[unique[:,0]],unique[:,1])


def prepare_mesh(path, face_budget, progress, frame='official-glb', preserve_surface=False):
    mesh = load_surface_mesh(path,frame)
    before = {'vertices':len(mesh.vertices), 'faces':len(mesh.faces)}
    if preserve_surface and face_budget == 0:
        details = {'input':before,'uv_input_vertices':len(mesh.vertices),'uv_input_faces':len(mesh.faces),
                   'input_frame':frame,'prepared_frame':'decoder-grid',
                   'topology_changes':'none, using the explicitly supplied derived surface'}
        progress({'phase':'derived_surface_loaded',**details})
        return mesh,details
    nondegenerate = mesh.nondegenerate_faces(height=1e-8)
    removed_degenerate = int(len(nondegenerate)-nondegenerate.sum())
    mesh.update_faces(nondegenerate)
    mesh.remove_unreferenced_vertices()
    progress({'phase':'mesh_for_texture','vertices':len(mesh.vertices),'faces':len(mesh.faces),
              'degenerate_faces_removed':removed_degenerate})
    if face_budget > 0 and len(mesh.faces) > face_budget:
        import fast_simplification
        vertices,faces = fast_simplification.simplify(np.asarray(mesh.vertices),np.asarray(mesh.faces),
                                                      target_count=face_budget,agg=7.0)
        mesh = trimesh.Trimesh(vertices=vertices,faces=faces,process=False)
    mesh.remove_unreferenced_vertices()
    # Review tiny disconnected fragments only after QEM reduces the raw
    # seven-million-face graph. This geometric threshold preserves finger
    # and hair components that span more than a few normalized millimetres.
    components = trimesh.graph.connected_components(mesh.face_adjacency,
                                                    nodes=np.arange(len(mesh.faces)), min_len=1)
    keep = np.ones(len(mesh.faces), dtype=bool)
    removed_components = 0
    removed_faces = 0
    for component in components:
        if len(component) >= 8:
            continue
        points = mesh.vertices[np.unique(mesh.faces[component])]
        if np.linalg.norm(np.ptp(points,axis=0)) < .0015:
            keep[component] = False
            removed_components += 1
            removed_faces += len(component)
    mesh.update_faces(keep)
    mesh.remove_unreferenced_vertices()
    faces_before_holes = len(mesh.faces)
    # Trimesh fills only single triangle/quad holes here. Large openings,
    # finger separation and clothing boundaries are not bridged.
    trimesh.repair.fill_holes(mesh)
    details = {
        'raw':before,'uv_input_vertices':len(mesh.vertices),'uv_input_faces':len(mesh.faces),
        'target_face_budget':face_budget,'degenerate_faces_removed':removed_degenerate,
        'tiny_fragment_faces_removed':removed_faces,'tiny_fragments_removed':removed_components,
        'tiny_fragment_rule':'fewer than 8 faces and bbox diagonal < .0015 in normalized decoder frame',
        'single_triangle_quad_hole_faces_added':len(mesh.faces)-faces_before_holes,
        'official_cuda_cumesh_equivalence':'unverified; fast_simplification 0.2.0 CPU QEM and bounded small-hole repair',
    }
    progress({'phase':'mesh_prepared',**details})
    return mesh, details


def repair_textured_export(path):
    """Repair shared-geometry winding while retaining each UV association."""
    source = trimesh.load(path,force='mesh',process=False)
    if source.visual.kind != 'texture' or source.visual.uv.shape != (len(source.vertices),2):
        raise ValueError('Normal repair requires the completed UV-textured mesh')
    # xatlas duplicates vertices at chart boundaries. Build a temporary shared
    # geometry for adjacency and smooth normals, then map winding back to UVs.
    vertices,inverse = np.unique(np.asarray(source.vertices),axis=0,return_inverse=True)
    shared_faces = inverse[source.faces]
    valid = (shared_faces[:,0]!=shared_faces[:,1])&(shared_faces[:,1]!=shared_faces[:,2])&(shared_faces[:,0]!=shared_faces[:,2])
    kept = np.flatnonzero(valid)
    _,first = np.unique(np.sort(shared_faces[kept],axis=1),axis=0,return_index=True)
    kept = kept[np.sort(first)]
    geometry = trimesh.Trimesh(vertices=vertices,faces=shared_faces[kept],process=False)
    area_valid = geometry.nondegenerate_faces(height=1e-10)
    kept = kept[area_valid]
    geometry.update_faces(area_valid)
    original_faces = np.asarray(geometry.faces).copy()
    original_uv_faces = np.asarray(source.faces)[kept]
    before = bool(geometry.is_winding_consistent)
    trimesh.repair.fix_normals(geometry,multibody=True)
    if len(geometry.faces) != len(original_faces):
        raise ValueError('Winding repair changed face cardinality unexpectedly')
    matches = geometry.faces[:,:,None]==original_faces[:,None,:]
    if np.any(matches.sum(axis=2)!=1):
        raise ValueError('Winding repair changed a face beyond its vertex ordering')
    permutation = matches.argmax(axis=2)
    uv_faces = np.take_along_axis(original_uv_faces,permutation,axis=1)
    used = np.unique(uv_faces)
    old_to_new = np.full(len(source.vertices),-1,dtype=np.int64)
    old_to_new[used] = np.arange(len(used))
    normals = geometry.vertex_normals[inverse[used]]
    repaired = trimesh.Trimesh(vertices=source.vertices[used],faces=old_to_new[uv_faces],
                 vertex_normals=normals,process=False,
                 visual=trimesh.visual.TextureVisuals(uv=source.visual.uv[used],material=source.visual.material))
    backup = path.with_name(path.stem+'-before-normal-repair.glb')
    if not backup.exists():
        shutil.copyfile(path,backup)
    temporary = path.with_name(path.stem+'.normal-repair.partial.glb')
    repaired.export(temporary,include_normals=True)
    temporary.replace(path)
    return {'input_uv_vertices':len(source.vertices),'input_faces':len(source.faces),
            'shared_geometry_vertices':len(vertices),'output_uv_vertices':len(repaired.vertices),
            'output_faces':len(repaired.faces),'duplicate_faces_removed':int(valid.sum())-len(first),
            'degenerate_faces_removed':int((~valid).sum())+int((~area_valid).sum()),
            'shared_winding_consistent_before':before,
            'shared_winding_consistent_after':bool(geometry.is_winding_consistent),
            'shared_geometry_watertight_after':bool(geometry.is_watertight),
            'zero_length_vertex_normals':int(np.count_nonzero(np.linalg.norm(normals,axis=1)<1e-8)),
            'uv_associations':'each surviving vertex retains its UV; each face only reverses/cycles vertex order',
            'vertex_normals':'recomputed across exact-position shared geometry and exported explicitly',
            'unrepaired_backup':str(backup)}


def refresh_source_normals(folder):
    """Refresh only a declared surface's normals through cached UV IDs."""
    result_path = folder/'result.json'
    result = json.loads(result_path.read_text(encoding='utf-8'))
    record = result['material_surface']
    if record['kind'] != 'explicit derived surface':
        raise ValueError('Source-normal refresh requires an explicitly supplied derived surface')
    source = load_surface_mesh(Path(record['path']),record['declared_frame'])
    with np.load(folder/'uv-mesh.npz',allow_pickle=False) as saved:
        vertices,faces,uvs,mapping = [np.asarray(saved[name]) for name in ['vertices','faces','uvs','vmapping']]
    if not np.array_equal(mapping[faces],source.faces):
        raise ValueError('UV source vertex mapping differs from the declared surface topology')
    normals = source.vertex_normals[mapping]*np.array([-1,1,-1])
    path = folder/'Fann-Pixal3D-CPU-textured.glb'
    scene = trimesh.load(path,force='scene',process=False)
    material = next(iter(scene.geometry.values())).visual.material
    export_uvs = uvs.copy()
    export_uvs[:,1] = 1-export_uvs[:,1]
    textured = trimesh.Trimesh(vertices=vertices*np.array([-1,1,-1]),faces=faces,
                    vertex_normals=normals,process=False,
                    visual=trimesh.visual.TextureVisuals(uv=export_uvs,material=material))
    backup = path.with_name(path.stem+'-before-source-normal-refresh.glb')
    if not backup.exists():
        shutil.copyfile(path,backup)
    temporary = path.with_name(path.stem+'.source-normal-refresh.partial.glb')
    textured.export(temporary,include_normals=True)
    temporary.replace(path)
    restored = load_surface_mesh(path,frame='official-glb')
    expected = source.vertex_normals[mapping]
    actual = restored.vertex_normals
    difference = float(np.max(np.abs(actual-expected)))
    details = {'method':'declared explicit source normals propagated through cached original UV vertex IDs',
               'output_uv_vertices':len(vertices),'output_faces':len(faces),
               'source_normals_count':len(source.vertex_normals),'face_changes':0,'exact_position_weld':False,
               'source_normal_maximum_roundtrip_difference':difference,
               'zero_length_vertex_normals':int(np.count_nonzero(np.linalg.norm(actual,axis=1)<1e-8)),
               'source_winding_consistent':bool(source.is_winding_consistent),
               'before_refresh_backup':str(backup)}
    result['normal_handling'] = details
    result['output_glb_sha256'] = digest(path)
    result['output_glb_bytes'] = path.stat().st_size
    result['source_normal_refresh_process_memory'] = process_memory()
    result_path.write_text(json.dumps(result,indent=2),encoding='utf-8')
    return details


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--state',type=Path,default=HERE.parent/'fann-pixal3d-output/recovered-generated-state.npz')
    parser.add_argument('--shape',type=Path,default=HERE/'output/decoded-shape.npz')
    parser.add_argument('--geometry',type=Path,default=HERE/'output/Fann-Pixal3D-CPU-geometry.glb',
                        help='Original decoded raw GLB for state provenance and the projection BVH')
    parser.add_argument('--surface-model','--prepared-mesh',dest='surface_model',type=Path,
                        help='Explicit derived GLB/PLY/OBJ or vertices/faces NPZ to texture')
    parser.add_argument('--surface-frame',choices=['official-glb','decoder-grid'],default='official-glb',
                        help='Declared coordinate frame of the derived surface')
    parser.add_argument('--surface-provenance',type=Path,help='Optional JSON construction record copied into output provenance')
    parser.add_argument('--decoded-cache',type=Path,help='Reuse completed real decoded-texture.npz without another neural decode')
    parser.add_argument('--project-to-raw',action='store_true',help='Project UV samples to the raw surface, enabled by default for derived input')
    parser.add_argument('--projection-python',type=Path,
                        default=HERE.parent/'fann-pixal3d-surface/poisson/env/Scripts/python.exe')
    parser.add_argument('--projection-chunk',type=int,default=65536)
    parser.add_argument('--weights',type=Path,default=HERE/'weights/tex_dec_next_dc_f16c32_fp16.safetensors')
    parser.add_argument('--output',type=Path,default=HERE/'output/texture')
    parser.add_argument('--threads',type=int,default=6)
    parser.add_argument('--temporary-mib',type=int,default=64)
    parser.add_argument('--face-budget',type=int,help='0 preserves the supplied surface; defaults to 0 for derived input, 250000 for raw')
    parser.add_argument('--texture-size',type=int,default=2048)
    parser.add_argument('--preflight',action='store_true')
    parser.add_argument('--decode-only',action='store_true')
    parser.add_argument('--export-only',action='store_true')
    parser.add_argument('--repair-export',action='store_true')
    parser.add_argument('--refresh-source-normals',action='store_true',
                        help='Refresh declared source normals through completed UV mapping without another bake')
    args = parser.parse_args()
    if args.refresh_source_normals:
        print(json.dumps({'phase':'source_normals_refreshed',**refresh_source_normals(args.output)}),flush=True)
        return
    if args.face_budget is None:
        args.face_budget = 0 if args.surface_model is not None else 250000
    if args.repair_export:
        output_glb = args.output/'Fann-Pixal3D-CPU-textured.glb'
        result_path = args.output/'result.json'
        result = json.loads(result_path.read_text(encoding='utf-8'))
        if result.get('material_surface',{}).get('kind') == 'explicit derived surface':
            print(json.dumps({'phase':'derived_surface_normals_preserved',
                              'normal_handling':result.get('normal_handling')}),flush=True)
            return
        result['normal_repair'] = repair_textured_export(output_glb)
        result['output_glb_sha256'] = digest(output_glb)
        result['output_glb_bytes'] = output_glb.stat().st_size
        result['faces'] = result['normal_repair']['output_faces']
        result['uv_vertices'] = result['normal_repair']['output_uv_vertices']
        result_path.write_text(json.dumps(result,indent=2),encoding='utf-8')
        print(json.dumps({'phase':'textured_normals_repaired',**result['normal_repair']}),flush=True)
        return
    if min(args.threads,args.temporary_mib,args.texture_size) < 1 or args.texture_size > 4096 or args.face_budget < 0:
        raise ValueError('Threads, temporary memory and texture size must be positive; face budget >=0, texture <=4096')
    if not 1 <= args.projection_chunk <= 65536:
        raise ValueError('Projection chunks must contain 1..65536 rows')
    if args.decode_only and args.export_only:
        raise ValueError('Choose either decode-only or export-only')
    torch.set_num_threads(args.threads)
    torch.set_num_interop_threads(1)
    args.output.mkdir(parents=True,exist_ok=True)
    started = time.monotonic()
    events = []
    metadata = {
        'state_sha256':digest(args.state),'shape_sha256':digest(args.shape),
        'weights_sha256':digest(args.weights),'texture_resolution':args.texture_size,
        'torch':torch.__version__,'threads':args.threads,'temporary_mib':args.temporary_mib,
        'input_latents_denormalized_again':False,'subdivision_predicted':False,
        'guide_contract':'shape bool masks and exact parent-major coordinate order',
        'precision':'FP32 entry/output/LayerNorm affine, FP16 torso boundaries, FP32 sparse-conv accumulation',
        'output_transform':'decoded * 0.5 + 0.5, unclamped until material image baking',
        'cuda_bitwise_equivalence':'unverified',
        'reference_sources':REFERENCE_SOURCES,
    }

    def progress(event):
        event['memory'] = process_memory()
        events.append(event)
        print(json.dumps(event),flush=True)
        (args.output/'progress.json').write_text(json.dumps({**metadata,'events':events},indent=2),encoding='utf-8')

    with np.load(args.state,allow_pickle=False) as state:
        features = np.asarray(state['tex_slat_feats'],dtype=np.float32)
        original_coords = np.asarray(state['coords'],dtype=np.int32)
        resolution = int(state['res'])
    with np.load(args.shape,allow_pickle=False) as shape:
        shape_coords = np.asarray(shape['coords'],dtype=np.int32)
        shape_resolution = int(shape['res'])
        guides = [np.asarray(shape[f'subdivision_{level}']) for level in range(4)]
    if features.shape != (len(original_coords),32) or not np.isfinite(features).all():
        raise ValueError('Retained texture latent is not finite [N,32]')
    if resolution != shape_resolution or resolution <= 0 or resolution % 16:
        raise ValueError('Shape and retained texture resolutions differ')
    shape_result = json.loads((args.shape.parent/'result.json').read_text(encoding='utf-8'))
    if shape_result['state_sha256'] != metadata['state_sha256']:
        raise ValueError('Shape decode and texture latent originate from different saved states')
    raw_sha256 = digest(args.geometry)
    if raw_sha256 != shape_result['output_glb_sha256']:
        raise ValueError('The raw BVH geometry does not match the retained decoded state')
    surface_path = args.surface_model or args.geometry
    surface_frame = args.surface_frame if args.surface_model is not None else 'official-glb'
    if args.surface_model is not None:
        surface_record = surface_provenance(surface_path,raw_sha256,surface_frame,args.surface_provenance)
    else:
        surface_record = {'path':str(surface_path),'sha256':raw_sha256,'bytes':surface_path.stat().st_size,
                          'declared_frame':surface_frame,'kind':'original decoded raw geometry'}
    metadata['material_surface'] = surface_record
    metadata['raw_geometry_sha256'] = raw_sha256
    use_projection = args.project_to_raw or args.surface_model is not None
    metadata['project_to_raw_surface'] = use_projection
    budget = Budget(temporary_bytes=args.temporary_mib*1024**2)
    validate_guides(original_coords,guides,shape_coords,budget=budget)
    checkpoint = Checkpoint(args.weights)
    contract = check_texture_checkpoint(checkpoint)
    metadata.update({'state_resolution':resolution,'input_voxels':len(features),
                     'output_voxels':len(shape_coords),'checkpoint':contract,
                     'available_physical_gib_at_start':available_memory()/1024**3})
    progress({'phase':'texture_contract_verified','parameters':contract['parameters'],
              'shape_parent_counts':[len(mask) for mask in guides]})
    if args.preflight:
        return
    decoded_path = args.decoded_cache or args.output/'decoded-texture.npz'
    metadata['decoded_cache_path'] = str(decoded_path)
    output_glb = args.output/'Fann-Pixal3D-CPU-textured.glb'
    if output_glb.exists():
        raise FileExistsError('Textured output already exists; choose a different output directory')
    if decoded_path.exists():
        with np.load(decoded_path,allow_pickle=False) as saved:
            for name in ['state_sha256','shape_sha256','weights_sha256']:
                if str(saved[name]) != metadata[name]:
                    raise ValueError('Saved texture decode belongs to a different '+name)
            attrs = np.asarray(saved['attrs'],dtype=np.float32)
            coords = np.asarray(saved['coords'],dtype=np.int32)
            if int(saved['res']) != resolution or not np.array_equal(coords,shape_coords):
                raise ValueError('Saved texture output coordinates differ from the shape')
        progress({'phase':'texture_decode_reused','voxels':len(coords)})
    else:
        if args.export_only:
            raise FileNotFoundError('Export-only requires the completed decoded-texture.npz')
        decoder = TextureDecoder(checkpoint,budget=budget,progress=progress)
        attrs,coords = decoder.decode(torch.from_numpy(features),original_coords,guides,shape_coords)
        if checkpoint.keys-checkpoint.used:
            raise ValueError('Texture decoder left checkpoint parameters unused')
        temporary = args.output/'decoded-texture.partial.npz'
        np.savez_compressed(temporary,attrs=attrs,coords=coords,res=resolution,
                            **{name:metadata[name] for name in ['state_sha256','shape_sha256','weights_sha256']})
        temporary.replace(decoded_path)
        progress({'phase':'texture_decoded','voxels':len(coords),'channels':attrs.shape[1],
                  'elapsed_seconds':time.monotonic()-started})
        del decoder
    del checkpoint,features,original_coords,guides
    gc.collect()
    if attrs.shape != (len(coords),6) or not np.isfinite(attrs).all():
        raise ValueError('Decoded texture attributes are invalid')
    metadata['decoded_channel_ranges'] = [[float(attrs[:,index].min()),float(attrs[:,index].max())] for index in range(6)]
    if args.decode_only:
        metadata['decoder_process_memory'] = process_memory()
        metadata['decoder_elapsed_seconds'] = time.monotonic()-started
        (args.output/'decode-result.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
        (args.output/'decode-progress.json').write_text(json.dumps({**metadata,'events':events},indent=2),encoding='utf-8')
        return
    prepared_path = args.output/'prepared-mesh.npz'
    mesh = None
    if prepared_path.exists():
        with np.load(prepared_path,allow_pickle=False) as saved:
            input_sha = str(saved['input_mesh_sha256']) if 'input_mesh_sha256' in saved else str(saved['geometry_sha256'])
            input_frame = str(saved['input_frame']) if 'input_frame' in saved else 'official-glb'
            if input_sha == surface_record['sha256'] and input_frame == surface_frame and int(saved['face_budget']) == args.face_budget:
                normals = np.asarray(saved['normals']) if 'normals' in saved else None
                mesh = trimesh.Trimesh(vertices=saved['vertices'],faces=saved['faces'],vertex_normals=normals,process=False)
                mesh_details = json.loads(str(saved['details']))
        if mesh is not None:
            if args.surface_model is not None and args.face_budget == 0:
                declared = load_surface_mesh(surface_path,surface_frame)
                if not np.array_equal(declared.faces,mesh.faces) or not np.allclose(declared.vertices,mesh.vertices,atol=1e-7,rtol=0):
                    raise ValueError('Preserved surface cache no longer matches its declared topology')
                mesh.vertex_normals = declared.vertex_normals.copy()
                del declared
            progress({'phase':'prepared_mesh_reused','vertices':len(mesh.vertices),'faces':len(mesh.faces)})
    if mesh is None:
        mesh,mesh_details = prepare_mesh(surface_path,args.face_budget,progress,frame=surface_frame,
                                         preserve_surface=args.surface_model is not None)
        np.savez_compressed(prepared_path,vertices=np.asarray(mesh.vertices,dtype=np.float32),
                            faces=np.asarray(mesh.faces,dtype=np.uint32),face_budget=args.face_budget,
                            geometry_sha256=raw_sha256,input_mesh_sha256=surface_record['sha256'],
                            input_frame=surface_frame,details=json.dumps(mesh_details),
                            **({'normals':np.asarray(mesh.vertex_normals,dtype=np.float32)} if args.surface_model is not None else {}))
    baker = load_baker()
    sampling_statistics = {}
    projection_statistics = {}
    # Keep the existing CPU UV rasterizer/seam inpainting, while matching
    # the reference sampler's zero result for all-missing voxel neighbors.
    if use_projection:
        baker.sample_voxel_attrs = functools.partial(sample_projected_attributes,raw_geometry=args.geometry,
                        projection_python=args.projection_python,folder=args.output/'projection',
                        chunk=args.projection_chunk,statistics=sampling_statistics,
                        projection_statistics=projection_statistics,temporary_bytes=args.temporary_mib*1024**2)
    else:
        baker.sample_voxel_attrs = functools.partial(sample_texture_attributes,
                        statistics=sampling_statistics,temporary_bytes=args.temporary_mib*1024**2)
    uv_path = args.output/'uv-mesh.npz'
    prepared_sha256 = digest(prepared_path)
    uv_data = None
    if uv_path.exists():
        with np.load(uv_path,allow_pickle=False) as saved:
            if str(saved['prepared_mesh_sha256']) == prepared_sha256:
                uv_data = tuple(np.asarray(saved[name]) for name in ['vertices','faces','uvs','vmapping'])
    if uv_data is None:
        uv_data = baker.uv_unwrap(np.asarray(mesh.vertices,dtype=np.float32),np.asarray(mesh.faces,dtype=np.uint32))
        if args.surface_model is not None:
            uv_data = preserve_uv_topology(*uv_data,mesh.vertices,np.asarray(mesh.faces))
        np.savez_compressed(uv_path,**dict(zip(['vertices','faces','uvs','vmapping'],uv_data)),
                            prepared_mesh_sha256=prepared_sha256)
        progress({'phase':'uv_unwrapped','vertices':len(uv_data[0]),'faces':len(uv_data[1])})
    else:
        if args.surface_model is not None:
            uv_data = preserve_uv_topology(*uv_data,mesh.vertices,np.asarray(mesh.faces))
        progress({'phase':'uv_mesh_reused','vertices':len(uv_data[0]),'faces':len(uv_data[1])})
    vertices,faces,uvs,vmapping = uv_data
    base_color,metal_rough,alpha_mode = baker.bake_texture(vertices,faces,uvs,vmapping,
                        coords[:,1:4],attrs,resolution,texture_size=args.texture_size,backend='cpu')
    progress({'phase':'texture_baked','sampling':sampling_statistics,'projection':projection_statistics})
    Image.fromarray(base_color).save(args.output/'base-color.png')
    Image.fromarray(metal_rough).save(args.output/'metallic-roughness.png')
    export_vertices = vertices*np.array([-1,1,-1],dtype=np.float32)
    export_uvs = uvs.copy()
    export_uvs[:,1] = 1-export_uvs[:,1]
    material = PBRMaterial(baseColorTexture=Image.fromarray(base_color),
                          baseColorFactor=np.array([255,255,255,255],dtype=np.uint8),
                          metallicRoughnessTexture=Image.fromarray(metal_rough),
                          metallicFactor=1.0,roughnessFactor=1.0,alphaMode=alpha_mode,doubleSided=True)
    source_normals = None
    if args.surface_model is not None:
        source_normals = mesh.vertex_normals[np.asarray(vmapping,dtype=np.int64)]*np.array([-1,1,-1])
    textured = trimesh.Trimesh(vertices=export_vertices,faces=faces,vertex_normals=source_normals,process=False,
                    visual=trimesh.visual.TextureVisuals(uv=export_uvs,material=material))
    textured.export(output_glb,include_normals=True)
    if args.surface_model is not None:
        normal_repair = {'output_uv_vertices':len(vertices),'output_faces':len(faces),
                         'method':'input surface vertex normals propagated through original vertex mapping',
                         'exact_position_weld':False,'face_changes':0,
                         'source_winding_consistent':bool(mesh.is_winding_consistent),
                         'zero_length_vertex_normals':int(np.count_nonzero(np.linalg.norm(source_normals,axis=1)<1e-8))}
    else:
        normal_repair = repair_textured_export(output_glb)
    metadata.update({'mesh_preparation':mesh_details,
                     'uv_vertices':normal_repair['output_uv_vertices'],'faces':normal_repair['output_faces'],
                     'sampling':sampling_statistics,
                     'surface_projection':projection_statistics,
                     'normal_handling':normal_repair,
                     'normal_repair':normal_repair if args.surface_model is None else None,
                     'material_maps':['base-color.png','metallic-roughness.png'],
                     'output_glb_sha256':digest(output_glb),'output_glb_bytes':output_glb.stat().st_size,
                     'elapsed_seconds':time.monotonic()-started,'process_memory':process_memory(),
                     'export_frame':'same (-x,y,-z) rotation as raw geometry; no added front-alignment rotation',
                     'normal_map':'not produced by the six-channel texture decoder; mesh vertex normals used',
                     'rig':'unrigged; no skeleton or animations added'})
    (args.output/'result.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
    progress({'phase':'textured_glb_exported','output':str(output_glb),'bytes':output_glb.stat().st_size,
              'vertices':metadata['uv_vertices'],'faces':metadata['faces']})


if __name__ == '__main__':
    main()
