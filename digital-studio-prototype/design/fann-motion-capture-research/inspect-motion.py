import bpy, json, math
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
reports = []
for name in ('turn-left.bvh', 'turn-right.bvh'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_anim.bvh(filepath=str(HERE / name), global_scale=0.01,
                            frame_start=1, use_fps_scale=False, update_scene_fps=True)
    rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    action = rig.animation_data.action
    start, end = map(int, action.frame_range)
    names = [b.name for b in rig.pose.bones]
    scene = bpy.context.scene
    points = []
    for frame in range(start, end + 1):
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        hips = rig.pose.bones.get('Hips')
        q = (rig.matrix_world @ hips.matrix).to_quaternion()
        forward = q @ Vector((0, 1, 0))
        up=(rig.matrix_world @ rig.pose.bones['Head'].head)-(rig.matrix_world @ hips.head)
        points.append({'frame':frame,'x':(rig.matrix_world @ hips.head).x,'y':(rig.matrix_world @ hips.head).y,'z':(rig.matrix_world @ hips.head).z,'body_axis':list(up.normalized()),
                       'heading_degrees':math.degrees(math.atan2(forward.y,forward.x))})
    reports.append({'file':name,'bones':names,'frames':[start,end],
                    'fps':scene.render.fps/scene.render.fps_base,'samples':points})
(HERE/'motion-inspection.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps([{'file':r['file'],'frames':r['frames'],'fps':r['fps'],'bones':r['bones']} for r in reports],ensure_ascii=False))
