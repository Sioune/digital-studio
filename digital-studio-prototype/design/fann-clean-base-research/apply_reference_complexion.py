"""Create an independent Blender candidate using the locally baked face atlas."""

from pathlib import Path
import bpy

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'clean-pbr-v3/Fann-clean-pbr-v3.blend'
OUTPUT = HERE / 'clean-pbr-v3/reference-texture'


def main():
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    body = bpy.data.objects['Fann_Clean_Body']
    material = body.data.materials[0]
    image_node = material.node_tree.nodes['Official CC0 young Asian female diffuse']
    image_node.image = bpy.data.images.load(str(OUTPUT / 'Fann-reference-complexion.png'), check_existing=True)
    image_node.image.pack()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'Fann-reference-complexion.blend'))
    print('FANN_REFERENCE_COMPLEXION_BLEND_READY', flush=True)


if __name__ == '__main__':
    main()
