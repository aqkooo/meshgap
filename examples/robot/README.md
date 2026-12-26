# Five gaps on an AI-generated toy robot

[Inspect the original](https://aqkooo.github.io/meshgap/?sample=before) · [Inspect the adjusted model](https://aqkooo.github.io/meshgap/?sample=after) · [Measurements](report.json)

![Matching views of the original and the adjusted robot. The side profiles show the blue indicator and its control panel in isolation.](comparison.png)

The indicator looks seated when viewed from the front. Rotate to the side and hide the surrounding parts. There is a **0.846 mm** gap under the rim. The bottom row shows those two nodes at the same magnification before and after the move.

## Input and credit

[Scenario](https://huggingface.co/datasets/scenario-labs/3d-collection) generated this robot with the image-to-3D workflow labelled `model_scenario-gpt6-astra-3d` in the [dataset metadata](https://huggingface.co/datasets/scenario-labs/3d-collection/blob/8a63e6f72eb91b28fd7d8b03730681e0c2bb6e63/data/train-00000-of-00001.parquet). The [source GLB](https://huggingface.co/datasets/scenario-labs/3d-collection/blob/8a63e6f72eb91b28fd7d8b03730681e0c2bb6e63/assets/scenario_asset_Q8s54mKEC5Y88KwDvDTeHEte/output.glb) and the model adaptations and renders here are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit **Scenario** for the original model.

[before.glb](before.glb) is the original download. Its SHA-256 matches the dataset record. No faults were added. [after.glb](after.glb) contains five group translations made by Meshgap. The renders use the same lighting and camera within each pair. The side views isolate the indicator and recessed panel without increasing their separation.

## What changed

Each step moved the most distant group to the nearest surface on the main assembly. Meshgap wrote and reopened the GLB after every step. Both files were inspected with **0.1 mm** contact tolerance. Measurements use the file's metre scale.

| Moving surface | Target | Before | After |
|---|---|---:|---:|
| Blue indicator | Control panel | 0.846 mm | <0.001 mm |
| Right wrist cuff | Right forearm | 0.474 mm | <0.001 mm |
| Left wrist cuff | Left forearm | 0.474 mm | <0.001 mm |
| Yellow face mask | Head shell | 0.149 mm | <0.001 mm |
| Speaker grille | Control panel | 0.118 mm | <0.001 mm |

All 68,969 triangles, 139 surface islands and 12 materials remain. The [regression test](../../test/robot.test.ts) compares the material definitions, indices, normals and every vertex against its expected displacement. It also measures each original contact pair again.

This is a demonstration on one selected asset. A small gap may be intentional, especially at a wrist. The result establishes contact within tolerance. It says nothing about mechanical fit, collision clearance or watertightness.

## Reproduce

From the repository root with Node.js 24 or newer, run

```sh
npm ci
npm run robot
npm test
```

[replay.ts](replay.ts) verifies the input digest and writes a new GLB and JSON report in `coverage/robot/`. The committed example stays untouched. To check either asset independently, run

```sh
node src/cli.ts examples/robot/before.glb
node src/cli.ts examples/robot/after.glb
```

The first command returns 1 for findings. The second returns 0. To render both pairs locally with Blender 5.2, use

```sh
blender -b --factory-startup --python-exit-code 1 --python examples/robot/render.py
```

The four frames go to `coverage/renders/`. Add `-- --gpu` for an OptiX device.
