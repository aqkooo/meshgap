import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { WebIO } from "@gltf-transform/core";
import { load } from "../src/glb.ts";
import { inspect } from "../src/geometry.ts";

test("Scenario robot keeps materials and triangle topology across five rigid translations", async () => {
  const before = await readFile("examples/robot/before.glb");
  const after = await readFile("examples/robot/after.glb");
  const report = JSON.parse(await readFile("examples/robot/report.json", "utf8"));
  for (const [bytes, digest] of [
    [before, report.before.sha256],
    [after, report.after.sha256],
  ] as const) {
    assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
  }
  const io = new WebIO();
  const a = (await io.binaryToJSON(before)).json;
  const b = (await io.binaryToJSON(after)).json;
  assert.deepEqual(b.materials, a.materials);
  assert.deepEqual(b.extensionsUsed, a.extensionsUsed);

  const original = await load(before);
  const fixed = await load(after);
  assert.equal(original.report.triangles, 68969);
  assert.equal(fixed.report.triangles, original.report.triangles);
  assert.equal(original.report.gaps.length, 5);
  assert.equal(fixed.report.gaps.length, 0);
  assert.equal(fixed.parts.length, original.parts.length);
  for (const [i, gap] of original.report.gaps.entries()) {
    const pair = [fixed.parts[gap.source], fixed.parts[gap.target]];
    assert.ok(Math.abs(gap.distance * 1000 - report.contacts[i].distance_mm) < 1e-6);
    assert.equal(inspect(pair, 1e-7).gaps.length, 0);
  }
  for (const [id, part] of original.parts.entries()) {
    const edited = fixed.parts[id];
    assert.deepEqual(edited.indices, part.indices);
    assert.deepEqual(edited.normals, part.normals);
    const gap = original.report.gaps.find((g) => g.parts.includes(id));
    if (!gap) {
      assert.deepEqual(edited.positions, part.positions);
      continue;
    }
    for (const [i, v] of part.positions.entries()) {
      const expected = v + gap.to[i % 3] - gap.from[i % 3];
      assert.ok(Math.abs(edited.positions[i] - expected) < 1e-7);
    }
  }
});
