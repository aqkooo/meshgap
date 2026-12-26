# Meshgap

A wheel can look bolted on from the side and float **42 mm** off its axle from the front. Meshgap finds the closest points on both surfaces and shows what would move to close the gap.

**[Inspect the rover in your browser](https://aqkooo.github.io/meshgap/)** · [Download the sample GLB](examples/scout.glb) · [Codex skill](SKILL.md)

[![The Meshgap inspector measuring a loose wheel and an antenna on a small orange rover](docs/inspection.png)](https://aqkooo.github.io/meshgap/)

Select **Antenna**, then **Focus**. The two dots mark the closest points. **Snap to contact** moves the antenna, writes a new GLB in memory and analyses those bytes again. The wheel stays detached. Undo the move or export the copy.

You can also drop your own file. The browser runs the analysis in a Web Worker. The GLB stays on your device.

## A real image-to-3D example

This [AI-generated toy robot by Scenario](https://huggingface.co/datasets/scenario-labs/3d-collection) had five detached groups. Its blue indicator sat **0.846 mm** above the panel. Meshgap closed the five gaps while keeping all 68,969 triangles. The [case study](examples/robot/) includes the original file, adjusted copy, numeric report and replay script.

**[Before](https://aqkooo.github.io/meshgap/?sample=before)** · **[After](https://aqkooo.github.io/meshgap/?sample=after)** · [Model and render license](https://creativecommons.org/licenses/by/4.0/)

[![Before and after the five translations. The lower row shows the indicator in profile.](examples/robot/comparison.png)](examples/robot/)

## Check a model from a terminal

With Node.js 24 or newer, run

```sh
git clone https://github.com/aqkooo/meshgap.git
cd meshgap
npm ci
node src/cli.ts examples/scout.glb
```

```text
34188 triangles · 223 islands · 2 detached groups (tolerance 0.1 mm)
42.000 mm   Front right wheel → Drive axle
26.000 mm   Antenna → Socket
```

The example exits with **1** because it contains two intentional faults. A connected scene exits with **0**. Invalid input or an unsupported asset exits with **2**.

```sh
node src/cli.ts model.glb --json --tolerance-mm 0.1
```

The JSON report uses metres. Each gap includes the island IDs, closest points (`from`, `to`) and distance to the main group. Use `names[source]` and `names[target]` to look up the two surfaces. Names can repeat.

## How the measurement works

1. Split each triangle primitive at disconnected regions. Vertices at identical positions connect across shading seams. Keep a map to the original vertex indices.
2. Apply node transforms, including nonuniform scale. Sweep bounding boxes along X to find possible contacts. Two boxes can overlap while the triangles inside them stay apart.
3. Measure triangle distances with a bounding volume hierarchy from [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh). Union surfaces within tolerance. The group with the largest total surface area becomes the anchor.
4. For each remaining group, search for its nearest pair of points against the anchor. The sample wheel has 36 islands, including the tread blocks. They all receive the same world-space translation.

The [geometry tests](test/geometry.test.ts) cover overlapping boxes, edge-to-edge minima and transitive contact. [File tests](test/glb.test.ts) check shared meshes, mirrored scale and the exported rover. The [rover generator](scripts/scout.ts) builds the fixture from scratch.

## Scope

Use static, self-contained GLB files with triangle geometry. The inspector reads the default scene or the first scene. It supports the material extensions `KHR_materials_clearcoat` and `KHR_materials_emissive_strength` on import and export. Other extensions, animations, skins and morph targets are rejected. Limits are 500,000 triangles and 1,024 islands. The preview uses base colors without texture maps or extension effects.

Intended clearances, fully enclosed shells and separate props can appear in the findings. Snapping translates surfaces. It does not weld vertices, check collisions or infer where a joint belongs. Inspect the result before using it. Floating-point precision matters for very small gaps and models far from the origin.

## Use with Codex

The checkout doubles as a skill. To install it separately in your personal skills directory, run

```sh
git clone https://github.com/aqkooo/meshgap.git ~/.agents/skills/meshgap
npm ci --omit=dev --prefix ~/.agents/skills/meshgap
```

Try `$meshgap Check rover.glb for floating parts and report the gaps in millimetres.`

## Local development

```sh
npm run check
npm test
npm run build
python -m http.server 8000 --directory dist
```

Open [localhost:8000](http://localhost:8000). Run `npm run sample` to regenerate the example.
