import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest

import numpy as np
import torch
import trimesh
from PIL import Image
from trimesh.visual.material import PBRMaterial

from decoder_cpu import Budget, build_neighbor_map
from texture_cpu import TextureDecoder, expected_texture_parameters, subdivision_coordinates, validate_guides, sample_texture_attributes


class InMemoryCheckpoint:
    def __init__(self,tensors):
        self.tensors = tensors
        self.used = set()

    def tensor(self,name):
        self.used.add(name)
        return self.tensors[name]


class TextureTests(unittest.TestCase):
    def setUp(self):
        torch.manual_seed(47)
        self.budget = Budget(temporary_bytes=1024,reserve_bytes=0)

    def test_official_child_order_matches_saved_shape_parent_child_coordinates(self):
        coords = np.array([[0,1,2,3],[0,4,5,6]],dtype=np.int32)
        mask = np.zeros((2,8),dtype=bool)
        mask[0,[0,3,7]] = True
        mask[1,[1,4]] = True
        expected = np.array([[0,2,4,6],[0,3,5,6],[0,3,5,7],[0,9,10,12],[0,8,10,13]],dtype=np.int32)
        np.testing.assert_array_equal(subdivision_coordinates(coords,mask),expected)
        levels = validate_guides(coords,[mask],expected,levels=1,budget=self.budget)
        np.testing.assert_array_equal(levels[1],expected)
        with self.assertRaises(ValueError):
            validate_guides(coords,[mask],expected[::-1],levels=1)

    def test_guides_reject_wrong_parent_count_dtype_empty_children_and_level_count(self):
        coords = np.array([[0,1,2,3]],dtype=np.int32)
        for mask in [np.ones((2,8),dtype=bool),np.ones((1,8),dtype=np.float32),np.zeros((1,8),dtype=bool)]:
            with self.assertRaises(ValueError):
                subdivision_coordinates(coords,mask)
        with self.assertRaises(ValueError):
            validate_guides(coords,[],coords)

    def test_guided_block_uses_shape_mask_without_any_subdivision_predictor(self):
        coords = np.array([[0,1,2,3],[0,4,5,6]],dtype=np.int32)
        guide = np.zeros((2,8),dtype=bool)
        guide[0,[0,3,7]] = True
        guide[1,[1,4]] = True
        expected_coords = subdivision_coordinates(coords,guide)
        prefix = 'up'
        checkpoint = InMemoryCheckpoint({
            'up.norm1.weight':torch.ones(16).half(),'up.norm1.bias':torch.zeros(16).half(),
            'up.conv1.weight':torch.zeros(64,3,3,3,16).half(),'up.conv1.bias':torch.zeros(64).half(),
            'up.conv2.weight':torch.zeros(8,3,3,3,8).half(),'up.conv2.bias':torch.zeros(8).half(),
        })
        decoder = TextureDecoder(checkpoint,budget=self.budget,progress=lambda event:None)
        decoder._guide_index = 0
        decoder._guides = [guide]
        decoder._guide_coordinates = [coords,expected_coords]
        features = torch.arange(32).reshape(2,16).half()
        output,children,mask = decoder.up_block(features,coords,build_neighbor_map(coords,self.budget),prefix)
        selected = torch.tensor([[0,1],[6,7],[14,15],[18,19],[24,25]]).half()
        torch.testing.assert_close(output,torch.repeat_interleave(selected,4,dim=1),rtol=0,atol=0)
        np.testing.assert_array_equal(children,expected_coords)
        np.testing.assert_array_equal(mask,guide)
        self.assertFalse(any('to_subdiv' in name for name in checkpoint.used))
        self.assertEqual(decoder._guide_index,1)

    def test_terminal_remap_is_unclamped_and_retained_latent_is_not_denormalized_again(self):
        checkpoint = InMemoryCheckpoint({
            'from_latent.weight':torch.zeros(8,32).half(),'from_latent.bias':torch.zeros(8).half(),
            'output_layer.weight':torch.zeros(6,8).half(),
            'output_layer.bias':torch.tensor([-2,-1,0,1,2,3]).half(),
        })
        decoder = TextureDecoder(checkpoint,budget=self.budget,progress=lambda event:None)
        decoder.channels = [8]
        decoder.blocks = [0]
        latent = torch.randn(2,32)
        original = latent.clone()
        coords = np.array([[0,1,2,3],[0,3,4,5]],dtype=np.int32)
        output,final_coords = decoder.decode(latent,coords,[],coords)
        np.testing.assert_array_equal(output,np.tile([-.5,0,.5,1,1.5,2],(2,1)))
        np.testing.assert_array_equal(final_coords,coords)
        torch.testing.assert_close(latent,original,rtol=0,atol=0)

    def test_checkpoint_contract_has_six_outputs_and_no_to_subdiv_weights(self):
        shapes = expected_texture_parameters()
        self.assertEqual(len(shapes),284)
        self.assertEqual(shapes['output_layer.weight'],(6,64))
        self.assertEqual(shapes['output_layer.bias'],(6,))
        self.assertFalse(any('to_subdiv' in name for name in shapes))

    def test_sparse_sampler_renormalizes_present_corners_and_returns_zero_when_missing(self):
        coords = np.array([[0,0,0],[1,0,0]],dtype=np.int32)
        attrs = np.array([[2,4,6,.1,.7,1],[4,6,8,.2,.8,1]],dtype=np.float32)
        positions = np.array([[-.375,-.375,-.375],[-.25,-.375,-.375],
                              [-.375,-.25,-.375],[.375,.375,.375]],dtype=np.float32)
        statistics = {}
        output = sample_texture_attributes(positions,coords,attrs,4,statistics=statistics,temporary_bytes=1)
        np.testing.assert_allclose(output[0],attrs[0])
        np.testing.assert_allclose(output[1],(attrs[0]+attrs[1])/2)
        np.testing.assert_allclose(output[2],attrs[0])
        np.testing.assert_array_equal(output[3],np.zeros(6,dtype=np.float32))
        self.assertEqual(statistics['all_corners_missing_queries'],1)
        self.assertEqual(statistics['zero_weight_queries'],1)
        self.assertEqual(statistics['query_rows_per_chunk'],1)

    def test_existing_cpu_uv_baker_imports_without_mlx_and_bakes_real_six_channel_attrs(self):
        source = Path(__file__).resolve().parent.parent/'pixal3d-mac-research/trellmlx/texture_bake.py'
        spec = importlib.util.spec_from_file_location('texture_bake_cpu_test',source)
        baker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(baker)
        vertices = np.array([[-.25,-.25,0],[.25,-.25,0],[-.25,.25,0]],dtype=np.float32)
        faces = np.array([[0,1,2]],dtype=np.uint32)
        uvs = np.array([[0,0],[1,0],[0,1]],dtype=np.float32)
        coords = np.array([[0,0,0]],dtype=np.int32)
        attrs = np.array([[.2,.4,.6,.1,.7,1]],dtype=np.float32)
        base,mr,alpha = baker.bake_texture(vertices,faces,uvs,np.arange(3),coords,attrs,1,texture_size=8,backend='cpu')
        self.assertEqual(base.shape,(8,8,4))
        self.assertEqual(mr.shape,(8,8,3))
        self.assertEqual(alpha,'OPAQUE')
        np.testing.assert_allclose(base[1,1,:3],[51,102,153],atol=1)
        np.testing.assert_allclose(mr[1,1],[0,178,25],atol=1)

    def test_final_normal_repair_removes_seamed_duplicate_faces_and_preserves_uv_associations(self):
        from run_texture import repair_textured_export
        vertices = np.array([[0,0,0],[1,0,0],[0,1,0],
                             [1,0,0],[0,1,0],[1,1,0],
                             [0,1,0],[1,0,0],[0,0,0]],dtype=np.float32)
        faces = np.arange(9).reshape(3,3)
        uvs = np.array([[0,0],[.3,0],[0,.3], [.5,.5],[.8,.5],[.8,.8],
                        [.1,.7],[.2,.8],[.1,.9]],dtype=np.float32)
        material = PBRMaterial(baseColorTexture=Image.new('RGBA',(8,8),(70,100,170,255)),
                               metallicFactor=0,roughnessFactor=.7,doubleSided=True)
        mesh = trimesh.Trimesh(vertices=vertices,faces=faces,process=False,
                       visual=trimesh.visual.TextureVisuals(uv=uvs,material=material))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'toy.glb'
            mesh.export(path)
            report = repair_textured_export(path)
            self.assertEqual(report['duplicate_faces_removed'],1)
            self.assertFalse(report['shared_winding_consistent_before'])
            self.assertTrue(report['shared_winding_consistent_after'])
            self.assertEqual(report['output_faces'],2)
            self.assertEqual(report['zero_length_vertex_normals'],0)
            loaded = trimesh.load(path,force='mesh',process=False)
            self.assertEqual(loaded.visual.kind,'texture')
            original_pairs = np.column_stack((vertices,uvs))
            for point,uv in zip(loaded.vertices,loaded.visual.uv):
                matches = np.all(np.isclose(original_pairs,np.r_[point,uv],atol=1e-6,rtol=0),axis=1)
                self.assertTrue(matches.any())
            data = path.read_bytes()
            header = json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
            self.assertIn('NORMAL',header['meshes'][0]['primitives'][0]['attributes'])

    def test_explicit_derived_surface_keeps_topology_and_its_actual_provenance(self):
        from run_texture import load_surface_mesh,prepare_mesh,surface_provenance
        from run_shape import digest
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            raw_path = folder/'raw.glb'
            derived_path = folder/'surface.glb'
            trimesh.creation.box(extents=[1,1,1]).export(raw_path)
            derived = trimesh.creation.box(extents=[.6,.8,.2])
            derived.apply_translation([.1,.2,.3])
            derived.export(derived_path)
            sidecar = folder/'surface.json'
            sidecar.write_text(json.dumps({'source_raw_sha256':digest(raw_path),'method':'toy surface reconstruction'}))
            record = surface_provenance(derived_path,digest(raw_path),'official-glb',sidecar)
            self.assertEqual(record['sha256'],digest(derived_path))
            self.assertNotEqual(record['sha256'],record['raw_source_sha256'])
            self.assertEqual(record['provided_provenance']['method'],'toy surface reconstruction')
            prepared,details = prepare_mesh(derived_path,0,lambda event:None,
                                            frame='official-glb',preserve_surface=True)
            imported = trimesh.load(derived_path,force='mesh',process=False)
            np.testing.assert_allclose(prepared.vertices,imported.vertices*np.array([-1,1,-1]),atol=1e-7)
            np.testing.assert_array_equal(prepared.faces,imported.faces)
            self.assertEqual(details['topology_changes'],'none, using the explicitly supplied derived surface')
            npz = folder/'grid.npz'
            np.savez(npz,vertices=prepared.vertices,faces=prepared.faces)
            direct = load_surface_mesh(npz,frame='decoder-grid')
            np.testing.assert_array_equal(direct.vertices,prepared.vertices)

    def test_isolated_bvh_worker_projects_in_grid_frame_without_importing_torch(self):
        here = Path(__file__).resolve().parent
        python = here.parent/'fann-pixal3d-surface/poisson/env/Scripts/python.exe'
        if not python.exists():
            self.skipTest('The optional isolated Open3D environment is unavailable')
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            raw = folder/'raw.glb'
            # This GLB is already in the reference export frame. The worker
            # must undo X/Z rotation to recover a +X,+Y grid triangle.
            trimesh.Trimesh(vertices=[[0,0,0],[-1,0,0],[0,1,0]],faces=[[0,1,2]],process=False).export(raw)
            queries = folder/'queries.npy'
            projected = folder/'projected.npy'
            np.save(queries,np.array([[.2,.2,.3],[.1,.1,-.2],[1,1,.5]],dtype=np.float32))
            result = subprocess.run([str(python),str(here/'run_texture.py'),'--bvh-worker',
                         '--raw-geometry',str(raw),'--positions',str(queries),
                         '--projected',str(projected),'--chunk','2'],capture_output=True,text=True)
            self.assertEqual(result.returncode,0,result.stdout+result.stderr)
            np.testing.assert_allclose(np.load(projected),[[.2,.2,0],[.1,.1,0],[.5,.5,0]],atol=1e-6)
            statistics = json.loads(projected.with_suffix('.json').read_text())
            self.assertEqual(statistics['queries'],3)
            self.assertEqual(statistics['maximum_chunk_rows'],2)
            self.assertEqual(statistics['raw_triangles'],1)
            self.assertFalse(statistics['torch_imported_in_worker'])

    def test_uv_splits_preserve_coincident_positions_with_distinct_source_topology(self):
        from run_texture import load_baker,preserve_uv_topology
        vertices = np.array([[0,0,0],[1,0,0],[0,1,0],
                             [0,0,0],[1,0,0],[0,1,0]],dtype=np.float32)
        faces = np.array([[0,1,2],[3,5,4]],dtype=np.uint32)
        # Simulate an atlas that welded equal positions. The adapter must
        # restore identities 3/4/5 even though their XYZ equals 0/1/2.
        welded = (vertices[:3],np.array([[0,1,2],[0,2,1]]),
                  np.array([[0,0],[1,0],[0,1]],dtype=np.float32),np.arange(3))
        restored = preserve_uv_topology(*welded,vertices,faces)
        np.testing.assert_array_equal(restored[3][restored[1]],faces)
        self.assertEqual(len(restored[0]),6)
        actual = load_baker().uv_unwrap(vertices,faces)
        actual = preserve_uv_topology(*actual,vertices,faces)
        np.testing.assert_array_equal(actual[3][actual[1]],faces)
        source = trimesh.Trimesh(vertices=vertices,faces=faces,process=False)
        normals = source.vertex_normals[actual[3]]
        self.assertTrue(np.any(normals[:,2]>.9))
        self.assertTrue(np.any(normals[:,2]<-.9))

    def test_declared_surface_keeps_explicit_normals_through_frame_conversion_and_cache(self):
        from run_texture import load_surface_mesh
        vertices = np.array([[0,0,0],[1,0,0],[0,1,0]],dtype=np.float32)
        normals = np.tile([.6,0,.8],(3,1)).astype(np.float32)
        source = trimesh.Trimesh(vertices=vertices,faces=[[0,1,2]],vertex_normals=normals,process=False)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'explicit.glb'
            source.export(path,include_normals=True)
            loaded = load_surface_mesh(path,frame='official-glb')
            expected = normals*np.array([-1,1,-1],dtype=np.float32)
            np.testing.assert_allclose(loaded.vertex_normals,expected,atol=1e-6)
            cached = Path(folder)/'prepared.npz'
            np.savez(cached,vertices=loaded.vertices,faces=loaded.faces,normals=loaded.vertex_normals)
            restored = load_surface_mesh(cached,frame='decoder-grid')
            np.testing.assert_allclose(restored.vertex_normals,expected,atol=1e-6)

    def test_completed_bake_refreshes_only_source_normals_through_original_uv_ids(self):
        from run_texture import refresh_source_normals
        from run_shape import digest
        vertices = np.array([[0,0,0],[1,0,0],[0,1,0],
                             [0,0,0],[1,0,0],[0,1,0]],dtype=np.float32)
        faces = np.array([[0,1,2],[3,5,4]],dtype=np.uint32)
        normals = np.array([[.6,0,.8]]*3+[[-.6,0,-.8]]*3,dtype=np.float32)
        mapping = np.array([3,4,5,0,1,2],dtype=np.uint32)
        uv_faces = np.array([[3,4,5],[0,2,1]],dtype=np.uint32)
        uvs = np.array([[0,0],[.4,0],[0,.4],[.6,.6],[1,.6],[.6,1]],dtype=np.float32)
        base = Image.new('RGBA',(8,8),(40,80,160,255))
        mr = Image.new('RGB',(8,8),(0,180,30))
        material = PBRMaterial(baseColorTexture=base,metallicRoughnessTexture=mr,
                               metallicFactor=1,roughnessFactor=1)
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            source_path = folder/'source.glb'
            trimesh.Trimesh(vertices=vertices,faces=faces,vertex_normals=normals,
                            process=False).export(source_path,include_normals=True)
            np.savez(folder/'uv-mesh.npz',vertices=vertices[mapping]*[-1,1,-1],
                     faces=uv_faces,uvs=uvs,vmapping=mapping)
            path = folder/'Fann-Pixal3D-CPU-textured.glb'
            exported_uvs = uvs.copy()
            exported_uvs[:,1] = 1-exported_uvs[:,1]
            trimesh.Trimesh(vertices=vertices[mapping],faces=uv_faces,process=False,
                           visual=trimesh.visual.TextureVisuals(uv=exported_uvs,
                                                               material=material)).export(path)
            result_path = folder/'result.json'
            result_path.write_text(json.dumps({'material_surface':{
                'kind':'explicit derived surface','path':str(source_path),
                'declared_frame':'official-glb'}}),encoding='utf-8')
            report = refresh_source_normals(folder)
            loaded = next(iter(trimesh.load(path,force='scene',process=False).geometry.values()))
            np.testing.assert_array_equal(loaded.faces,uv_faces)
            np.testing.assert_allclose(loaded.vertices,vertices[mapping],atol=1e-7)
            np.testing.assert_allclose(loaded.vertex_normals,normals[mapping],atol=1e-6)
            np.testing.assert_allclose(loaded.visual.uv,exported_uvs,atol=1e-6)
            np.testing.assert_array_equal(np.asarray(loaded.visual.material.baseColorTexture),np.asarray(base))
            np.testing.assert_array_equal(np.asarray(loaded.visual.material.metallicRoughnessTexture),np.asarray(mr))
            self.assertEqual(report['face_changes'],0)
            self.assertFalse(report['exact_position_weld'])
            self.assertLess(report['source_normal_maximum_roundtrip_difference'],1e-6)
            self.assertTrue(Path(report['before_refresh_backup']).exists())
            saved = json.loads(result_path.read_text(encoding='utf-8'))
            self.assertEqual(saved['output_glb_sha256'],digest(path))
            np.savez(folder/'uv-mesh.npz',vertices=vertices[mapping]*[-1,1,-1],
                     faces=uv_faces,uvs=uvs,vmapping=np.arange(6))
            before = digest(path)
            with self.assertRaises(ValueError):
                refresh_source_normals(folder)
            self.assertEqual(digest(path),before)


if __name__ == '__main__':
    torch.set_num_threads(2)
    unittest.main()
