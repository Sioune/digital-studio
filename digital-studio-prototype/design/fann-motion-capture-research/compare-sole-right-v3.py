import bpy, json, math, hashlib, struct
from pathlib import Path
from mathutils import Vector

HERE=Path(__file__).resolve().parent
windows=json.loads((HERE/'foot-windows-right.json').read_text(encoding='utf8'))['windows']
def load(name):
    bpy.ops.wm.open_mainfile(filepath=str(HERE/name));scene=bpy.context.scene
    rig=bpy.data.objects['Fann_Retarget_Trial']
    mesh=next(o for o in scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
    digest=hashlib.sha256()
    for v in mesh.data.vertices:digest.update(struct.pack('<3f',*v.co))
    floor=bpy.data.objects['Ground_Reference'].location.z
    return scene,mesh,digest.hexdigest(),floor
def foot_indices(mesh,side):
    ids={g.index for g in mesh.vertex_groups if g.name in (f'mixamorig:{side}Foot',f'mixamorig:{side}ToeBase')}
    return [v.index for v in mesh.data.vertices if sum(g.weight for g in v.groups if g.group in ids)>.5]
def coords(scene,mesh,frame,indices):
    scene.frame_set(frame);bpy.context.view_layer.update();obj=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());data=obj.to_mesh()
    try:return {i:obj.matrix_world @ data.vertices[i].co for i in indices}
    finally:obj.to_mesh_clear()
def centroid(points):return sum(points,Vector())/len(points)
def summarize(series,floor):
    start=series[0];end=series[-1]
    return {'start_centroid':list(start),'end_centroid':list(end),'endpoint_horizontal':math.hypot(end.x-start.x,end.y-start.y),
            'max_horizontal':max(math.hypot(p.x-start.x,p.y-start.y) for p in series),
            'min_mean_height':min(p.z-floor for p in series),'max_mean_height':max(p.z-floor for p in series)}
scene,mesh,signature,floor=load('Fann-turn-right-v2.blend')
patches=[]
for w in windows:
    side='Left' if w['side']=='foot_left' else 'Right';candidates=foot_indices(mesh,side)
    points=coords(scene,mesh,w['start'],candidates);lowest=min(p.z for p in points.values());indices=[i for i,p in points.items() if p.z<=lowest+.004]
    if not indices:raise RuntimeError('No sole points')
    series=[centroid(list(coords(scene,mesh,f,indices).values())) for f in range(w['start'],w['end']+1)]
    patches.append({'side':side,'start':w['start'],'end':w['end'],'indices':indices,'v2':summarize(series,floor),'initial_lowest_above_floor':lowest-floor})
scene,mesh,other,floor2=load('Fann-turn-right-v3-stability-trial.blend')
if other!=signature or abs(floor2-floor)>1e-7:raise RuntimeError('Geometry or ground reference changed')
for p in patches:
    series=[centroid(list(coords(scene,mesh,f,p['indices']).values())) for f in range(p['start'],p['end']+1)]
    p['v3']=summarize(series,floor2)
report={'scope':'fixed material vertices selected from foot-weighted mesh within .004 scene units of lowest foot vertex at each source-ankle-derived window start; identity held across versions and window; centroid motion is not whole-foot ground-contact proof','geometry_sha256':signature,'floor_height':floor,'windows':patches}
(HERE/'sole-comparison-right-v2-v3.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps([{'side':p['side'],'frames':[p['start'],p['end']],'points':len(p['indices']),'v2':p['v2']['endpoint_horizontal'],'v3':p['v3']['endpoint_horizontal'],'initial_lowest_above_floor':p['initial_lowest_above_floor']} for p in patches]))
