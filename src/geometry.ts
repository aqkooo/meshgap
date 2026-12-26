import { Box3, BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

export type XYZ = [number, number, number];
export type Part = {
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
  normals?: Float32Array;
  color: XYZ;
  metalness: number;
  roughness: number;
};

export type Gap = {
  name: string;
  parts: number[];
  distance: number;
  from: XYZ;
  to: XYZ;
  source: number;
  target: number;
};

export type Report = {
  tolerance: number;
  triangles: number;
  islands: number;
  anchor: number[];
  gaps: Gap[];
};

class Components {
  parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(i: number): number {
    while (i !== this.parent[i]) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }
  join(a: number, b: number) {
    this.parent[this.find(a)] = this.find(b);
  }
  groups() {
    const groups = new Map<number, number[]>();
    this.parent.forEach((_, i) => {
      const key = this.find(i);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(i);
    });
    return [...groups.values()];
  }
}

// Keep original vertex IDs for edits. Matching positions connect UV and normal seams.
export function split(positions: Float32Array, indices: ArrayLike<number>) {
  if (!indices.length || indices.length % 3) throw new Error("Expected triangle indices.");
  const sets = new Components(indices.length / 3);
  const seen = new Map<string, number>();
  for (let i = 0; i < indices.length; i++) {
    const offset = indices[i] * 3;
    if (offset + 2 >= positions.length) throw new Error("Invalid vertex index.");
    const key = positions[offset] + "," + positions[offset + 1] + "," + positions[offset + 2];
    const face = Math.floor(i / 3);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, face);
    else sets.join(face, first);
  }
  return sets.groups().map((faces) => {
    const original: number[] = [];
    const remap = new Map<number, number>();
    const local = new Uint32Array(faces.length * 3);
    let i = 0;
    for (const face of faces) {
      for (let k = 0; k < 3; k++) {
        const id = indices[face * 3 + k];
        if (!remap.has(id)) {
          remap.set(id, original.length);
          original.push(id);
        }
        local[i++] = remap.get(id)!;
      }
    }
    return { original, indices: local };
  });
}

function indexPart(part: Part) {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(part.positions, 3));
  // The BVH reorders triangles in its private copy of the index.
  geo.setIndex(new BufferAttribute(part.indices.slice(), 1));
  geo.computeBoundingBox();
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  let area = 0;
  for (let i = 0; i < part.indices.length; i += 3) {
    a.fromArray(part.positions, part.indices[i] * 3);
    b.fromArray(part.positions, part.indices[i + 1] * 3);
    c.fromArray(part.positions, part.indices[i + 2] * 3);
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  const tree = new MeshBVH(geo);
  geo.boundsTree = tree;
  return { geo, tree, area, box: geo.boundingBox! };
}

// Euclidean distance between AABBs is a lower bound, never evidence of contact.
function lowerBound(a: Box3, b: Box3) {
  return Math.hypot(
    Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x),
    Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y),
    Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z),
  );
}

const identity = new Matrix4();
const hit = () => ({ point: new Vector3(), distance: Infinity, faceIndex: -1 });

export function inspect(parts: Part[], tolerance = 0.0001): Report {
  if (!parts.length) throw new Error("No triangle surfaces in the active scene.");
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error("Invalid tolerance.");
  const shapes = parts.map(indexPart);
  const sets = new Components(parts.length);
  const order = shapes.map((_, i) => i).sort((i, j) => shapes[i].box.min.x - shapes[j].box.min.x);
  for (const [k, i] of order.entries()) {
    const a = shapes[i];
    for (let l = k + 1; l < order.length; l++) {
      const j = order[l],
        b = shapes[j];
      if (b.box.min.x - a.box.max.x > tolerance) break;
      if (sets.find(i) === sets.find(j) || lowerBound(a.box, b.box) > tolerance) continue;
      const contact = a.tree.closestPointToGeometry(
        b.geo,
        identity,
        hit(),
        hit(),
        Math.max(tolerance, Number.EPSILON),
        tolerance + Number.EPSILON,
      );
      if (contact && contact.distance <= tolerance) sets.join(i, j);
    }
  }

  // Area avoids making a tiny, densely tessellated screw the reference object.
  const area = (ids: number[]) => ids.reduce((sum, i) => sum + shapes[i].area, 0);
  const [anchor, ...others] = sets.groups().sort((a, b) => area(b) - area(a));
  const gaps = others
    .map((ids) => {
      let best: Gap | undefined;
      for (const i of ids) {
        const a = shapes[i];
        const candidates = anchor
          .map((j) => ({ j, bound: lowerBound(a.box, shapes[j].box) }))
          .sort((x, y) => x.bound - y.bound);
        for (const { j, bound } of candidates) {
          if (best && bound >= best.distance) break;
          const from = hit(),
            to = hit();
          const pair = a.tree.closestPointToGeometry(
            shapes[j].geo,
            identity,
            from,
            to,
            0,
            best?.distance,
          );
          if (pair && (!best || pair.distance < best.distance)) {
            best = {
              name: parts[ids[0]].name,
              parts: ids,
              distance: pair.distance,
              from: from.point.toArray(),
              to: to.point.toArray(),
              source: i,
              target: j,
            };
          }
        }
      }
      if (!best) throw new Error("Could not measure the distance between surfaces.");
      return best;
    })
    .sort((a, b) => b.distance - a.distance);
  return {
    tolerance,
    triangles: parts.reduce((n, p) => n + p.indices.length / 3, 0),
    islands: parts.length,
    anchor,
    gaps,
  };
}
