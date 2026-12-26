import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { Document, WebIO } from "@gltf-transform/core";
import { load, snap } from "../src/glb.ts";

const io = new WebIO();
function fixture(coords: number[]) {
  const doc = new Document();
  const scene = doc.createScene();
  const buffer = doc.createBuffer();
  const positions = doc
    .createAccessor()
    .setType("VEC3")
    .setArray(new Float32Array(coords))
    .setBuffer(buffer);
  const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute("POSITION", positions));
  const node = doc.createNode("base").setMesh(mesh);
  scene.addChild(node);
  return { doc, scene, mesh, node };
}

test("snap moves only the separated island of one non-indexed primitive", async () => {
  const { doc, node } = fixture([0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 3, 1, 0, 3, 0, 1, 3]);
  node.setScale([-2, 1, 0.25]);
  const bytes = await io.writeBinary(doc);
  const original = await load(bytes);
  assert.equal(original.report.gaps[0].distance, 0.75);
  const { model } = await snap(bytes, 0);
  assert.equal(model.report.gaps.length, 0);
  // Exact contact on the origin also merges the two islands during the second load.
  assert.equal(model.parts.length, 1);
  assert.deepEqual(model.parts[0].positions.slice(0, 9), original.parts[0].positions);
  assert.deepEqual(Array.from(model.parts[0].positions.slice(9)), [0, 0, 0, -2, 0, 0, 0, 1, 0]);
  assert.equal((await load(bytes)).report.gaps.length, 1);
});

test("instances keep independent edits under a transformed parent", async () => {
  const { doc, mesh, scene } = fixture([0, 0, 0, 2, 0, 0, 0, 2, 0]);
  const parent = doc.createNode("mount").setTranslation([0, 0, 5]).setScale([1, 2, 3]);
  const part = doc.createNode("sensor").setMesh(mesh).setScale([0.25, 0.25, 1]);
  parent.addChild(part);
  scene.addChild(parent);
  const bytes = await io.writeBinary(doc);
  const before = await load(bytes);
  assert.equal(before.report.gaps[0].distance, 5);
  const { model } = await snap(bytes, 0);
  assert.equal(model.report.gaps.length, 0);
  assert.deepEqual(model.parts[0].positions, before.parts[0].positions);
  assert.equal(model.doc.getRoot().listMeshes().length, 2);
});

test("the rover exports two independently repairable assemblies", async () => {
  const bytes = await readFile("examples/scout.glb");
  const sample = await load(bytes);
  assert.deepEqual(
    sample.report.gaps.map((g) => [g.name, Math.round(g.distance * 1000), g.parts.length]),
    [
      ["Front right wheel", 42, 36],
      ["Antenna", 26, 3],
    ],
  );
  const first = await snap(bytes, 0);
  assert.equal(first.model.report.gaps[0].name, "Antenna");
  const second = await snap(first.bytes, 0);
  assert.equal(second.model.report.gaps.length, 0);
  assert.equal(second.model.report.triangles, sample.report.triangles);
  assert.equal(
    second.model.doc.getRoot().listAccessors().length,
    sample.doc.getRoot().listAccessors().length,
  );
});

test("animated assets and invalid data fail explicitly", async () => {
  const { doc } = fixture([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  doc.createAnimation("motion");
  await assert.rejects(load(await io.writeBinary(doc)), /static GLB/);
  await assert.rejects(load(new Uint8Array(12)));
});

test("CLI distinguishes findings, no findings and invalid input", () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ["src/cli.ts", "examples/scout.glb", ...args], { encoding: "utf8" });
  const result = cli("--json");
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).gaps.length, 2);
  assert.equal(cli("--tolerance-mm", "45").status, 0);
  assert.equal(cli("--tolerance-mm", "bad").status, 2);
});
