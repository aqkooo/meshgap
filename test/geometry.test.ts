import test from "node:test";
import assert from "node:assert/strict";
import { inspect, split, type Part } from "../src/geometry.ts";

function tri(vertices: number[]): Part {
  return {
    name: "plate",
    positions: new Float32Array(vertices),
    indices: new Uint32Array([0, 1, 2]),
    color: [1, 1, 1],
    metalness: 0,
    roughness: 1,
  };
}

test("normal seams connect even when the indices differ", () => {
  const pos = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 5, 5, 0, 6, 5, 0, 5, 6, 0,
  ]);
  const islands = split(pos, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(
    islands.map((i) => i.original),
    [
      [0, 1, 2, 3, 4, 5],
      [6, 7, 8],
    ],
  );
});

test("overlapping bounding boxes can hide a diagonal gap", () => {
  const a = tri([0, 0, 0, 3, 0, 0, 0, 3, 0]);
  const b = tri([2, 2, 0, 3, 2, 0, 2, 3, 0]);
  const { gaps } = inspect([a, b]);
  assert.equal(gaps.length, 1);
  assert.ok(Math.abs(gaps[0].distance - Math.SQRT1_2) < 1e-7);
});

test("closest points can lie inside both edges", () => {
  const a = tri([-1, 0, 0, 1, 0, 0, 0, 0, -2]);
  const b = tri([0, -1, 1, 0, 1, 1, 0, 0, 2]);
  const [gap] = inspect([a, b]).gaps;
  assert.equal(gap.distance, 1);
  assert.deepEqual(gap.to, [0, 0, 0]);
  assert.deepEqual(gap.from, [0, 0, 1]);
});

test("piercing surfaces count as touching without shared vertices", () => {
  const a = tri([-2, -2, 0, 2, -2, 0, 0, 2, 0]);
  const b = tri([0, 0, -1, 0, 0, 1, 0, 1, 1]);
  assert.equal(inspect([a, b], 0).gaps.length, 0);
});

test("tolerance is inclusive and connections are transitive", () => {
  const plates = [0, 0.125, 0.25].map((z) => tri([0, 0, z, 2, 0, z, 0, 1, z]));
  assert.equal(inspect(plates, 0.125).gaps.length, 0);
  assert.deepEqual(
    inspect(plates, 0.124).gaps.map((g) => g.distance),
    [0.25, 0.125],
  );
  assert.throws(() => inspect(plates, -1), /tolerance/);
});

test("anchor follows area, even if a smaller group has more triangles", () => {
  const plates = [0, 0.01].map((z) => tri([0, 0, z, 1, 0, z, 0, 1, z]));
  const panel = tri([0, 0, 4, 8, 0, 4, 0, 8, 4]);
  const report = inspect([...plates, panel], 0.02);
  assert.deepEqual(report.anchor, [2]);
  assert.deepEqual(report.gaps[0].parts, [0, 1]);
});
