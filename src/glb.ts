import { WebIO, type Node, type Primitive } from "@gltf-transform/core";
import { KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength } from "@gltf-transform/extensions";
import { Matrix3, Matrix4, Vector3 } from "three";
import { inspect, split, type Part } from "./geometry.ts";

const materials = [KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength];
const supported = new Set<string>(materials.map((extension) => extension.EXTENSION_NAME));
const io = new WebIO().registerExtensions(materials);
type Source = { node: Node; primitive: Primitive; ordinal: number; vertices: number[] };

export async function load(bytes: Uint8Array, tolerance?: number) {
  const data = await io.binaryToJSON(bytes);
  const { json } = data;
  if (json.animations?.length || json.skins?.length) {
    throw new Error("Use a static GLB without skins or animations.");
  }
  const extensions = [...(json.extensionsUsed ?? []), ...(json.extensionsRequired ?? [])];
  const unsupported = extensions.find((name) => !supported.has(name));
  if (unsupported) throw new Error("Unsupported glTF extension: " + unsupported);
  const doc = await io.readJSON(data);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (!scene) throw new Error("Missing GLB scene.");
  const parts: Part[] = [],
    sources: Source[] = [];
  let triangles = 0;
  let ordinal = 0;
  scene.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    const determinant = world.determinant();
    if (!determinant) throw new Error("A node has zero scale.");
    const normalMatrix = new Matrix3().getNormalMatrix(world);
    for (const primitive of mesh.listPrimitives()) {
      ordinal++;
      const pos = primitive.getAttribute("POSITION");
      if (primitive.getMode() !== 4 || !pos || primitive.listTargets().length) {
        throw new Error("Only static triangle primitives are supported.");
      }
      const indices =
        primitive.getIndices()?.getArray() ?? Uint32Array.from({ length: pos.getCount() }, (_, i) => i);
      triangles += indices.length / 3;
      if (triangles > 500_000) throw new Error("Limit exceeded. Use at most 500,000 triangles.");
      const normal = primitive.getAttribute("NORMAL");
      const material = primitive.getMaterial();
      const [r, g, b] = material?.getBaseColorFactor() ?? [0.72, 0.73, 0.76];
      const coords = pos.getArray();
      if (!(coords instanceof Float32Array) || !coords.every(Number.isFinite)) {
        throw new Error("Expected finite float positions.");
      }
      const v = new Vector3();
      for (const { original, indices: local } of split(coords, indices)) {
        if (parts.length >= 1024) throw new Error("Limit exceeded. Use at most 1,024 surface islands.");
        const positions = new Float32Array(original.length * 3);
        const normals = normal ? new Float32Array(positions.length) : undefined;
        original.forEach((id, i) => {
          v.fromArray(coords, id * 3)
            .applyMatrix4(world)
            .toArray(positions, i * 3);
          if (normal && normals) {
            v.fromArray(normal.getElement(id, []))
              .applyNormalMatrix(normalMatrix)
              .toArray(normals, i * 3);
          }
        });
        if (determinant < 0) {
          for (let i = 0; i < local.length; i += 3) [local[i], local[i + 1]] = [local[i + 1], local[i]];
        }
        parts.push({
          name: node.getName() || mesh.getName() || "Surface " + (parts.length + 1),
          positions,
          normals,
          indices: local,
          color: [r, g, b],
          metalness: material?.getMetallicFactor() ?? 0,
          roughness: material?.getRoughnessFactor() ?? 0.7,
        });
        sources.push({ node, primitive, ordinal, vertices: original });
      }
    }
  });
  return { doc, parts, sources, report: inspect(parts, tolerance) };
}

// Work on a freshly loaded document so that even a failed edit leaves the caller's bytes intact.
export async function snap(bytes: Uint8Array, gapIndex: number, tolerance?: number) {
  const { doc, report, sources } = await load(bytes, tolerance);
  const gap = report.gaps[gapIndex];
  if (!gap) throw new Error("Unknown gap.");
  const delta = new Vector3(...gap.to).sub(new Vector3(...gap.from));
  const edits = new Map<Node, Map<Primitive, number[]>>();
  for (const id of gap.parts) {
    const { node, primitive, vertices } = sources[id];
    if (!edits.has(node)) edits.set(node, new Map());
    const primitives = edits.get(node)!;
    const ids = primitives.get(primitive) ?? [];
    for (const i of vertices) ids.push(i);
    primitives.set(primitive, ids);
  }
  for (const [node, primitives] of edits) {
    const linear = new Matrix3().setFromMatrix4(new Matrix4().fromArray(node.getWorldMatrix()));
    const shift = delta.clone().applyMatrix3(linear.invert());
    const mesh = node.getMesh()!;
    const copy = doc.createMesh(mesh.getName()).setExtras(mesh.getExtras());
    node.setMesh(copy);
    for (const p of mesh.listPrimitives()) {
      const ids = primitives.get(p);
      if (!ids) {
        copy.addPrimitive(p);
        continue;
      }
      const old = p.getAttribute("POSITION")!;
      const pos = old.clone().setArray(old.getArray()!.slice());
      for (const i of ids) {
        const xyz = old.getElement(i, [0, 0, 0]);
        pos.setElement(i, new Vector3(...xyz).add(shift).toArray());
      }
      copy.addPrimitive(p.clone().setAttribute("POSITION", pos));
    }
    // Other nodes may instance this mesh, or share just the POSITION accessor.
    if (mesh.listParents().length === 1) {
      const oldPrimitives = mesh.listPrimitives();
      mesh.dispose();
      for (const p of oldPrimitives) {
        if (p.listParents().length) continue;
        const old = p.getAttribute("POSITION")!;
        p.dispose();
        if (old.listParents().length === 1) old.dispose();
      }
    }
  }
  const output = await io.writeBinary(doc);
  const checked = await load(output, report.tolerance);
  // Snapping can merge islands and renumber them. Track each endpoint by its
  // primitive in scene traversal order and a vertex that survived the export.
  function findPart({ ordinal, vertices }: Source) {
    const index = checked.sources.findIndex(s => s.ordinal === ordinal && s.vertices.includes(vertices[0]));
    if (index < 0) throw new Error("Could not locate the edited geometry after export.");
    return checked.parts[index];
  }
  const a = findPart(sources[gap.source]);
  const b = findPart(sources[gap.target]);
  const touching = a === b || inspect([a, b], report.tolerance).gaps.length === 0;
  if (!touching || checked.report.gaps.length >= report.gaps.length) {
    throw new Error("The exported file did not close the gap. Check the tolerance or edit manually.");
  }
  return { bytes: output, model: checked };
}
