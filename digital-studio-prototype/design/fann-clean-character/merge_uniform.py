"""Append the independently fitted uniform to a native MPFB character branch."""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy


HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True, type=Path)
    parser.add_argument("--uniform", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--shoes", type=Path)
    parser.add_argument("--omit-hair", action="store_true")
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.base, args.uniform, args.output = args.base.resolve(), args.uniform.resolve(), args.output.resolve()
    if args.output in {args.base, args.uniform}:
        raise ValueError("Choose an independent output blend")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(args.base))
    rig = bpy.data.objects["Fann_Clean_Mixamo_Rig"]
    body = bpy.data.objects["Fann_Clean_Body"]
    if args.omit_hair:
        for obj in list(bpy.data.objects):
            if obj.name == "Fann_Clean_Hair":
                bpy.data.objects.remove(obj, do_unlink=True)
    if any(obj.name.startswith("Fann_Uniform_") for obj in bpy.context.scene.objects):
        raise ValueError("Base scene already contains a uniform")
    with bpy.data.libraries.load(str(args.uniform), link=False) as (available, loaded):
        loaded.objects = [name for name in available.objects if name.startswith("Fann_Uniform_")]
    if not loaded.objects:
        raise ValueError("Uniform blend contains no Fann_Uniform objects")
    report = {"base": str(args.base), "base_sha256": hashlib.sha256(args.base.read_bytes()).hexdigest(),
              "uniform": str(args.uniform), "uniform_sha256": hashlib.sha256(args.uniform.read_bytes()).hexdigest(),
              "target_rig": rig.name, "target_bones": len(rig.data.bones), "objects": []}
    for obj in loaded.objects:
        bpy.context.scene.collection.objects.link(obj)
        matrix = obj.matrix_world.copy()
        obj.parent = rig
        obj.matrix_parent_inverse = rig.matrix_world.inverted()
        obj.matrix_world = matrix
        for modifier in obj.modifiers:
            if modifier.type == "ARMATURE":
                modifier.object = rig
        missing = [group.name for group in obj.vertex_groups if group.name not in rig.data.bones]
        if missing:
            raise ValueError("Uniform has unmatched native groups: " + repr(missing))
        sums = [sum(entry.weight for entry in vertex.groups) for vertex in obj.data.vertices]
        if not sums or min(sums) < .99999 or max(sums) > 1.00001:
            raise ValueError("Uniform native weights lost normalization: " + obj.name)
        report["objects"].append({"name": obj.name, "vertices": len(obj.data.vertices),
                                   "weight_sum_min": min(sums), "weight_sum_max": max(sums),
                                   "parent": obj.parent.name})
    if args.shoes is not None:
        args.shoes = args.shoes.resolve()
        research = HERE.parent / "fann-clean-base-research"
        sys.path.insert(0, str(research))
        from generate_clean_base import load_mpfb
        module = load_mpfb()
        service = module.MPFB_CONTEXTUAL_INFORMATION["SERVICES"]["HumanService"]
        shoes = service.add_mhclo_asset(str(args.shoes), body, asset_type="Clothes",
                                       subdiv_levels=0, material_type="GAMEENGINE")
        if shoes is None:
            raise ValueError("Official shoe fitting failed")
        shoes.name = "Fann_Uniform_Official_Sneakers"
        shoes["fann_uniform"] = True
        report["shoes"] = {"source": str(args.shoes), "object": shoes.name,
                           "vertices": len(shoes.data.vertices), "faces": len(shoes.data.polygons)}
    report["output"] = str(args.output)
    report["scope"] = "uniform merge and native weight validation. Final animation, helper removal and GLB review follow integration."
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output))
    args.output.with_suffix(".merge.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_UNIFORM_MERGED", json.dumps(report), flush=True)
    if args.render:
        sys.path.insert(0, str(HERE))
        from build_uniform import render_views
        render_views(args.output.parent)


if __name__ == "__main__":
    main()
