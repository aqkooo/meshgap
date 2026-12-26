---
name: meshgap
description: Check a static GLB for floating parts, measure separation between disconnected groups and verify a geometry edit. Use after generating or exporting a model, or when a part looks attached from only one view.
compatibility: Node.js 24 or newer and npm. Requires the Meshgap repository alongside this file.
---

Resolve the inspector relative to this file. Keep the model path absolute so a change of working directory cannot select another asset. If dependencies are missing, run `npm ci --omit=dev` in this skill's directory.

```sh
node "<skill-directory>/src/cli.ts" "<asset.glb>" --json
```

Exit 1 returns valid findings. Exit 2 means the inspection failed. Exit 0 means all surfaces connect at the stated tolerance. Default contact tolerance is 0.1 mm. Use `--tolerance-mm` for a known design clearance and retain it for the recheck.

For each relevant gap, use `names[source]` and `names[target]` to identify the closest pair. Report `distance * 1000` in millimetres. The points `from` and `to` are world-space metres. The anchor is the connected group with the greatest surface area. Review intentional clearances, separate props and enclosed shells before calling a gap a defect.

When asked to fix a gap, inspect a view perpendicular to the separation. Prefer adjusting the original mounting geometry if the shortest translation would misalign the part. For a straight snap, apply `to - from` once to the entire detached group. Several islands may share a node, and another instance may reuse the same mesh. Convert the vector to local coordinates when editing vertices.

Re-export to a new GLB and run the inspector on that file. Verify the target pair and check for new separations. State what changed, what remains intentional or uncertain, and the tolerance. A connected surface graph alone cannot establish a watertight solid or a working mechanical joint.
