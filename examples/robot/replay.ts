// Rebuild the case study from the unmodified Scenario file, without changing the published pair.
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { load, snap } from "../../src/glb.ts";
import { inspect } from "../../src/geometry.ts";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const original = await readFile(new URL("before.glb", import.meta.url));
if (sha256(original) !== "9e792a3baf1d8e2f5821ae93145af3d565570bdc36c8228cc60ff241c8b25050") {
  throw new Error("The input does not match the published Scenario asset.");
}
const tolerance = 0.0001;
const initial = await load(original, tolerance);
let bytes: Uint8Array = original;
let current = initial;
const moves: {
  from: string;
  to: string;
  islands: number[];
  distance_mm: number;
  translation_mm: number[];
  remaining: number;
}[] = [];
while (current.report.gaps.length) {
  const gap = current.report.gaps[0];
  if (gap.source !== initial.report.gaps[moves.length].source)
    throw new Error("Unexpected repair order.");
  const step = await snap(bytes, 0, tolerance);
  const from = current.parts[gap.source].name;
  const to = current.parts[gap.target].name;
  moves.push({
    from,
    to,
    islands: gap.parts,
    distance_mm: gap.distance * 1000,
    translation_mm: gap.to.map((v, i) => (v - gap.from[i]) * 1000),
    remaining: step.model.report.gaps.length,
  });
  console.log(from + " → " + to + "  " + (gap.distance * 1000).toFixed(6) + " mm");
  bytes = step.bytes;
  current = step.model;
}
const final = await load(bytes, tolerance);
if (initial.report.islands !== final.report.islands) throw new Error("Unexpected island mapping.");
const contacts = initial.report.gaps.map((gap, i) => {
  const endpoints = [final.parts[gap.source], final.parts[gap.target]];
  const remaining = inspect(endpoints, 0).gaps[0]?.distance ?? 0;
  if (remaining > tolerance) throw new Error("Missing contact on " + gap.name);
  return { ...moves[i], residual_mm: remaining * 1000 };
});
const summary = {
  asset: "scenario:asset_Q8s54mKEC5Y88KwDvDTeHEte",
  generator: "model_scenario-gpt6-astra-3d",
  tolerance_mm: tolerance * 1000,
  before: {
    sha256: sha256(original),
    triangles: initial.report.triangles,
    islands: initial.report.islands,
    detached: initial.report.gaps.length,
  },
  after: {
    sha256: sha256(bytes),
    triangles: final.report.triangles,
    islands: final.report.islands,
    detached: final.report.gaps.length,
  },
  contacts,
};
await mkdir("coverage/robot", { recursive: true });
await writeFile("coverage/robot/after.glb", bytes);
await writeFile("coverage/robot/report.json", JSON.stringify(summary, null, 2) + "\n");
