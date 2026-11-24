"""Compare hand and leg weighted surface proximity; limited to classified faces."""
from pathlib import Path
import json
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

here=Path(__file__).resolve().parent
report={'scope':'Faces classified by skin weights > 0.5 at every vertex; evaluated mesh proximity and triangle overlap, not complete garment collision or watertight containment.','versions':{}}
for version in ('v4','v5','v6'):
    bpy.ops.wm.open_mainfile(filepath=str(here/f'Fann-formal-walk-research-{version}.blend'))
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE' and 'mixamorig:Head' in o.data.bones)
    rig.animation_data.action=bpy.data.actions['Fann_CC0_FormalWalk_Research']
    if rig.animation_data.action.slots: rig.animation_data.action_slot=rig.animation_data.action.slots[0]
    objects=[o for o in bpy.context.scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)]
    rows=[]
    for obj in objects:
        groups={g.index:g.name for g in obj.vertex_groups}
        def group_side(name,kind):
            if not name.startswith('mixamorig:'): return None
            part=name.removeprefix('mixamorig:')
            for side in ('Left','Right'):
                if kind=='hand' and part.startswith(side+'Hand'): return side
                if kind=='leg' and part in (side+'UpLeg',side+'Leg'): return side
            return None
        weights={side:{kind:[] for kind in ('hand','leg')} for side in ('Left','Right')}
        for v in obj.data.vertices:
            sums={(s,k):0.0 for s in ('Left','Right') for k in ('hand','leg')}
            for g in v.groups:
                for kind in ('hand','leg'):
                    side=group_side(groups.get(g.group,''),kind)
                    if side:sums[(side,kind)]+=g.weight
            for key,value in sums.items():weights[key[0]][key[1]].append(value)
        faces={side:{kind:[tuple(p.vertices) for p in obj.data.polygons if all(weights[side][kind][i]>.5 for i in p.vertices)] for kind in ('hand','leg')} for side in ('Left','Right')}
        if not any(faces[s]['hand'] and faces[s]['leg'] for s in faces):continue
        for half in range(64):
            frame=half/2
            bpy.context.scene.frame_set(half//2,subframe=(half%2)*.5);bpy.context.view_layer.update()
            ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh();verts=[ev.matrix_world @ v.co for v in mesh.vertices]
            if len(verts)!=len(obj.data.vertices):raise RuntimeError('Topology changed during evaluation')
            for side in ('Left','Right'):
                hf,lf=faces[side]['hand'],faces[side]['leg']
                if not hf or not lf:continue
                hand=BVHTree.FromPolygons(verts,hf,all_triangles=False);leg=BVHTree.FromPolygons(verts,lf,all_triangles=False)
                indices={i for face in hf for i in face}
                distances=[leg.find_nearest(verts[i])[3] for i in indices]
                rows.append({'object':obj.name,'side':side,'frame':frame,'hand_faces':len(hf),'leg_faces':len(lf),'minimum_vertex_to_leg':min(distances),'overlap_face_pairs':len(hand.overlap(leg))})
            ev.to_mesh_clear()
    report['versions'][version]=rows
if not all(report['versions'].values()):raise RuntimeError('No classified hand and leg geometry')
(here/'hand-clearance-report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
for v,rows in report['versions'].items():
    print(v,'samples',len(rows),'min distance',min(r['minimum_vertex_to_leg'] for r in rows),'overlap samples',sum(r['overlap_face_pairs']>0 for r in rows),'max pairs',max(r['overlap_face_pairs'] for r in rows),flush=True)
