// An original inspection fixture. Dimensions below are in decimetres.
import { Document, NodeIO } from "@gltf-transform/core";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const doc = new Document(),
  buffer = doc.createBuffer();
const scene = doc.createScene("Scout");
doc.getRoot().setDefaultScene(scene);
const paint = (hex: string, metallic = 0.08, rough = 0.42) =>
  doc
    .createMaterial(hex)
    .setBaseColorFactor([...(new Color(hex).toArray() as [number, number, number]), 1])
    .setMetallicFactor(metallic)
    .setRoughnessFactor(rough);
const amber = paint("#ff8716"),
  sun = paint("#ffaf22"),
  shell = paint("#f5f1dd");
const frame = paint("#303944", 0.38),
  rubber = paint("#191f29", 0, 0.82);
const tread = paint("#282f38", 0, 0.72),
  steel = paint("#a1adb5", 0.7, 0.3);
const ink = paint("#0d141c"),
  glass = paint("#10263a", 0.42, 0.14);
const light = paint("#4af8ff").setEmissiveFactor([0.05, 0.62, 0.8]);
const white = paint("#ffffff").setEmissiveFactor([0.5, 0.5, 0.5]);
type Paint = typeof amber;

function put(name: string, g: BufferGeometry, mat: Paint, x: number, y: number, z: number) {
  const xyz = g.getAttribute("position");
  const pos = Float32Array.from(xyz.array, (n) => Math.round(n * 1e5) / 1e5);
  const primitive = doc
    .createPrimitive()
    .setMaterial(mat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(pos).setBuffer(buffer))
    .setAttribute(
      "NORMAL",
      doc
        .createAccessor()
        .setType("VEC3")
        .setArray(new Float32Array(g.getAttribute("normal").array))
        .setBuffer(buffer),
    );
  if (g.index)
    primitive.setIndices(
      doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(g.index.array)).setBuffer(buffer),
    );
  const mesh = doc.createMesh().addPrimitive(primitive);
  scene.addChild(
    doc
      .createNode(name)
      .setMesh(mesh)
      .setScale([0.1, 0.1, 0.1])
      .setTranslation([x / 10, y / 10, z / 10]),
  );
}

function box(
  name: string,
  m: Paint,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  radius = 0,
  angle = 0,
) {
  const geo = radius
    ? new RoundedBoxGeometry(w, h, d, radius >= 0.1 ? 4 : 1, radius)
    : new BoxGeometry(w, h, d);
  put(name, geo.rotateZ(angle), m, x, y, z);
}
function drum(
  name: string,
  m: Paint,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  axis = "y",
  sides = 32,
) {
  const geo = new CylinderGeometry(r, r, h, sides);
  if (axis === "x") geo.rotateZ(Math.PI / 2);
  if (axis === "z") geo.rotateX(Math.PI / 2);
  put(name, geo, m, x, y, z);
}
const sides = [-1, 1];
box("Chassis", frame, 0, 0.74, 0, 1.84, 0.6, 2.45, 0.16);
box("Belly", rubber, 0, 0.52, 0, 1.56, 0.46, 2.04, 0.12);
box("Lower shell", amber, 0, 1.03, 0, 1.94, 0.58, 2.48, 0.18);
box("Belt seal", ink, 0, 1.29, 0, 1.92, 0.15, 2.41, 0.07);
box("Top deck", shell, 0, 1.47, 0, 2.04, 0.32, 2.56, 0.14);
box("Power pack", frame, 0, 1.62, -0.83, 1.41, 0.24, 0.57, 0.07);
for (let i = -4; i <= 4; i++) box("Heat sink", steel, i * 0.14, 1.74, -0.83, 0.068, 0.055, 0.39, 0.02);
box("Bumper", frame, 0, 0.79, 1.21, 1.76, 0.31, 0.28, 0.09);
box("Tow plate", rubber, 0, 0.8, 1.35, 0.88, 0.22, 0.05, 0.024);
for (let i = -2; i <= 2; i++)
  box("Caution stripe", sun, i * 0.15, 0.8, 1.378, 0.079, 0.16, 0.02, 0, -0.41);
for (const s of sides) {
  drum("Headlamp", frame, s * 0.68, 1.13, 1.23, 0.116, 0.13, "z");
  drum("Reflector", white, s * 0.68, 1.13, 1.3, 0.078, 0.04, "z");
  box("Deck lock", frame, s * 0.7, 1.58, 0.91, 0.26, 0.15, 0.34, 0.05);
  drum("Deck screw", steel, s * 0.7, 1.65, 0.91, 0.067, 0.035, "y", 6);
}
for (let i = 0; i < 5; i++)
  box("Radiator", ink, (i - 2) * 0.138, 1.12, 1.233, 0.065, 0.155, 0.045, 0.02);

// The front starboard wheel is a single detached assembly, including all its treads.
for (const s of sides)
  for (const front of sides) {
    const loose = s === 1 && front === 1;
    const x = s * (1.27 + (loose ? 0.48 : 0)),
      y = 0.596,
      z = front * 0.83;
    const name = (front === 1 ? "Front" : "Rear") + (s === 1 ? " right wheel" : " left wheel");
    drum("Drive axle", steel, s * 0.91, y, z, 0.19, 0.34, "x");
    const profile = [
      [0.265, -0.24],
      [0.46, -0.24],
      [0.52, -0.2],
      [0.55, -0.14],
      [0.55, 0.14],
      [0.52, 0.2],
      [0.46, 0.24],
      [0.265, 0.24],
      [0.265, -0.24],
    ].map(([r, h]) => new Vector2(r, h));
    put(name, new LatheGeometry(profile, 48).rotateZ(Math.PI / 2), rubber, x, y, z);
    drum(name, frame, x - 0.02 * s, y, z, 0.307, 0.46, "x");
    drum(name, shell, x + 0.213 * s, y, z, 0.342, 0.069, "x");
    drum(name, amber, x + 0.248 * s, y, z, 0.258, 0.048, "x");
    drum(name, frame, x + 0.275 * s, y, z, 0.139, 0.074, "x", 8);
    drum(name, steel, x + 0.31 * s, y, z, 0.071, 0.036, "x", 6);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      drum(name, ink, x + 0.273 * s, y + 0.2 * Math.cos(a), z + 0.2 * Math.sin(a), 0.028, 0.02, "x", 6);
    }
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      const pad = new RoundedBoxGeometry(0.43, 0.108, 0.097, 1, 0.022)
        .rotateY(k % 2 ? -0.13 : 0.13)
        .rotateX(a);
      put(name, pad, tread, x, y + 0.542 * Math.cos(a), z + 0.542 * Math.sin(a));
    }
  }

// Turntable and the short telescopic neck.
drum("Turntable", frame, 0, 1.66, 0.12, 0.51, 0.17);
drum("Pivot", amber, 0, 1.77, 0.12, 0.425, 0.11);
drum("Neck", steel, 0, 1.91, 0.12, 0.296, 0.3);
drum("Collar", rubber, 0, 2, 0.12, 0.38, 0.18);
box("Camera housing", amber, 0, 2.47, 0.1, 2.23, 1.07, 1.32, 0.23);
box("Face gasket", frame, 0, 2.47, 0.689, 2.04, 0.94, 0.31, 0.15);
box("Faceplate", ink, 0, 2.47, 0.8, 1.95, 0.86, 0.16, 0.08);
for (const s of sides) {
  const x = s * 0.49,
    y = 2.47;
  drum("Barrel", frame, x, y, 0.9, 0.364, 0.16, "z", 48);
  drum("Bezel", steel, x, y, 0.979, 0.309, 0.04, "z", 48);
  drum("Lens mount", ink, x, y, 1, 0.284, 0.06, "z", 48);
  put("Lens", new SphereGeometry(0.254, 40, 20).scale(1, 1, 0.39), glass, x, y, 1.018);
  put("Iris", new TorusGeometry(0.163, 0.021, 10, 42), light, x, y, 1.09);
  put("Catchlight", new SphereGeometry(0.041, 12, 8), white, x - 0.075, y + 0.077, 1.107);
  drum("Hinge", frame, s * 1.105, y, 0, 0.34, 0.125, "x", 48);
  drum("Hinge cap", shell, s * 1.17, y, 0, 0.276, 0.065, "x", 48);
  drum("Hinge lock", steel, s * 1.207, y, 0, 0.15, 0.04, "x", 8);
  drum("Hinge screw", ink, s * 1.228, y, 0, 0.075, 0.012, "x", 6);
  for (const h of sides)
    drum("Face screw", steel, s * 0.853, 2.47 + h * 0.31, 0.88, 0.028, 0.024, "z", 8);
}
for (let i = -2; i <= 2; i++)
  box("Cooling vent", frame, 0.43 + i * 0.112, 3.001, 0, 0.051, 0.027, 0.49, 0.012);
drum("Socket", frame, -0.695, 3.035, 0.15, 0.153, 0.12);
drum("Antenna", steel, -0.695, 3.415, 0.15, 0.11, 0.12);
drum("Antenna", ink, -0.695, 3.657, 0.15, 0.035, 0.43);
put("Antenna", new SphereGeometry(0.101, 24, 12), amber, -0.695, 3.887, 0.15);
await new NodeIO().write("examples/scout.glb", doc);
