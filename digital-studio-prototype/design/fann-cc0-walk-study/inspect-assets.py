import json
import pathlib
import struct

root = pathlib.Path(__file__).resolve().parents[2]
assets = []
for relative in ('dist/fann-3d.glb', 'design/fann-cc0-walk-study/UAL1_Standard.glb'):
    data = (root / relative).read_bytes()
    if data[:4] != b'glTF':
        raise ValueError('not GLB')
    length = struct.unpack_from('<I', data, 12)[0]
    model = json.loads(data[20:20 + length])
    names = [node.get('name', '') for node in model.get('nodes', [])]
    skins = [[names[index] for index in skin['joints']] for skin in model.get('skins', [])]
    assets.append({'model': model, 'joints': set(skins[0])})
    print(json.dumps({'file': relative, 'animations': [a.get('name') for a in model.get('animations', [])], 'skins': skins}, ensure_ascii=False))

pairs = {
    'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2',
    'neck_01': 'Neck', 'Head': 'Head',
}
for short, side in [('l', 'Left'), ('r', 'Right')]:
    for source, target in [('clavicle', 'Shoulder'), ('upperarm', 'Arm'), ('lowerarm', 'ForeArm'), ('hand', 'Hand'),
                           ('thigh', 'UpLeg'), ('calf', 'Leg'), ('foot', 'Foot'), ('ball', 'ToeBase')]:
        pairs[f'{source}_{short}'] = side + target
    for finger in ('index', 'middle', 'pinky', 'ring', 'thumb'):
        for i in range(1, 4):
            pairs[f'{finger}_{i:02d}_{short}'] = f'{side}Hand{finger.title()}{i}'
mapping = {source: 'mixamorig:' + target for source, target in pairs.items()}
missing = {source: target for source, target in mapping.items() if source not in assets[1]['joints'] or target not in assets[0]['joints']}
report = {'mapped_bones': len(mapping) - len(missing), 'intended_bones': len(mapping), 'missing': missing,
          'warning': 'Name coverage is not a retarget or animation validation; rest basis, proportions, foot contact and appearance remain unverified.'}
(root / 'design/fann-cc0-walk-study/bone-inventory.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf8')
print(json.dumps(report, ensure_ascii=False))
