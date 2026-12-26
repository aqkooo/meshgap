import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Gap, Part, Report } from "../src/geometry.ts";

const $ = (id: string) => document.getElementById(id)!;
const point = (p: number[]) => new T.Vector3().fromArray(p);
const accent = "#df3d24";
export const mm = (m: number) => (m < 0.000005 ? "<0.01" : (m * 1000).toFixed(2)) + " mm";
export function label(i: number) {
  const el = document.createElement("span");
  el.className = "badge";
  el.textContent = String(i + 1).padStart(2, "0");
  return el;
}

function makeMesh(part: Part) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(part.positions, 3));
  geometry.setIndex(new T.BufferAttribute(part.indices, 1));
  if (part.normals) geometry.setAttribute("normal", new T.BufferAttribute(part.normals, 3));
  else geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    color: new T.Color(...part.color),
    metalness: part.metalness,
    roughness: part.roughness,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const presets = {
  iso: [0.68, 0.5, 1.38],
  front: [0, 0, 1],
  side: [1, 0, 0],
  top: [0, 1, 0.00001],
};
type Preset = keyof typeof presets;
const views = Object.keys(presets) as Preset[];

export class Viewer {
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  renderer = new T.WebGLRenderer({ canvas: $("view"), antialias: true, alpha: true });
  controls = new OrbitControls(this.camera, this.renderer.domElement);
  light = new T.DirectionalLight(0xfff8ee, 2.1);
  mesh = [] as ReturnType<typeof makeMesh>[];
  grid = new T.GridHelper(20, 140, 0x8994a3, 0x8994a3);
  floor = new T.Mesh(new T.PlaneGeometry(20, 20), new T.ShadowMaterial({ opacity: 0.21 }));
  center = new T.Vector3();
  radius = 1;
  report?: Report;
  pins: HTMLButtonElement[] = [];
  selected = 0;
  isolated = false;
  wire = false;
  pick: (i: number) => void = () => {};
  lens = new T.WebGLRenderer({ antialias: true, alpha: true });
  queued = false;

  constructor() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const room = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.64;
    pmrem.dispose();
    room.dispose();
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.radius = 13;
    this.light.shadow.bias = -0.0003;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.135;
    this.grid.material.depthWrite = false;
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(
      this.grid,
      this.floor,
      this.light,
      this.light.target,
      new T.HemisphereLight(0xf2f8ff, 0xd4d1cb, 1),
    );
    this.controls.minZoom = 0.28;
    this.controls.maxZoom = 150;
    this.controls.addEventListener("change", () => this.request());
    this.controls.addEventListener("start", () => this.active());
    for (const id of views) $(id).onclick = () => this.frame(id);
    $("fit").onclick = () => this.frame();
    $("back").onclick = () => this.frame("iso");
    $("focus").onclick = () => this.focus();
    $("plus").onclick = () => this.zoom(1.25);
    $("minus").onclick = () => this.zoom(0.8);
    $("solid").onclick = () => this.mode(false);
    $("wire").onclick = () => this.mode(true);
    new ResizeObserver(() => this.resize()).observe($("stage"));
    new ResizeObserver(() => this.detail()).observe($("lens"));
  }

  load(parts: Part[], report: Report, reset: boolean) {
    for (const old of this.mesh) {
      this.scene.remove(old);
      old.geometry.dispose();
      old.material.dispose();
    }
    this.mesh = parts.map(makeMesh);
    this.scene.add(...this.mesh);
    this.report = report;
    const bounds = new T.Box3();
    for (const m of this.mesh) bounds.expandByObject(m);
    const r = (this.radius = bounds.getSize(new T.Vector3()).length() / 2 || 1);
    bounds.getCenter(this.center);
    this.floor.position.copy(this.center).y = bounds.min.y - r * 0.002;
    this.floor.scale.setScalar(r);
    this.grid.position.copy(this.floor.position);
    this.grid.scale.setScalar(r);
    this.light.position.set(-2, 5, 3).multiplyScalar(r).add(this.center);
    this.light.target.position.copy(this.center);
    Object.assign(this.light.shadow.camera, {
      left: -1.5 * r,
      right: 1.5 * r,
      bottom: -1.5 * r,
      top: 1.5 * r,
      near: r,
      far: 10 * r,
    });
    this.light.shadow.camera.updateProjectionMatrix();
    this.light.shadow.normalBias = r * 0.002;
    this.renderer.shadowMap.needsUpdate = true;
    this.camera.near = r * 0.001;
    this.camera.far = r * 40;
    this.resize();
    if (reset || this.isolated) this.frame("iso");
    this.mode(this.wire);
  }

  select(i: number) {
    this.selected = i;
    const gaps = this.report?.gaps ?? [];
    const visible = gaps.slice(0, 10).map((_, i) => i);
    if (i >= 10) visible[visible.length - 1] = i;
    this.pins = visible.map((j) => {
      const pin = document.createElement("button");
      pin.className = "pin";
      pin.dataset.index = String(j);
      pin.append(label(j), mm(gaps[j].distance));
      pin.title = gaps[j].name;
      pin.setAttribute("aria-pressed", String(i === j));
      pin.onclick = () => this.pick(j);
      return pin;
    });
    $("pins").replaceChildren(...this.pins);
    if (this.isolated) this.focus();
    this.detail();
    this.request();
  }

  mode(wire: boolean) {
    this.wire = wire;
    for (const m of this.mesh) m.material.wireframe = wire;
    $("wire").setAttribute("aria-pressed", String(wire));
    $("solid").setAttribute("aria-pressed", String(!wire));
    this.floor.visible = !wire && !this.isolated;
    this.request();
  }

  active(id?: Preset) {
    for (const key of views) $(key).setAttribute("aria-pressed", String(key === id));
  }

  frame(id?: Preset) {
    this.isolated = false;
    $("back").hidden = true;
    $("asset").hidden = false;
    this.floor.visible = !this.wire;
    for (const m of this.mesh) m.visible = true;
    this.renderer.shadowMap.needsUpdate = true;
    const direction = id ? point(presets[id]) : this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(this.center);
    this.camera.position.copy(
      direction
        .normalize()
        .multiplyScalar(5 * this.radius)
        .add(this.center),
    );
    this.camera.zoom = 1;
    this.active(id);
    this.controls.update();
    this.camera.updateProjectionMatrix();
    this.request();
  }

  zoom(factor: number) {
    this.camera.zoom = T.MathUtils.clamp(this.camera.zoom * factor, 0.28, 150);
    this.camera.updateProjectionMatrix();
    this.request();
  }

  focus() {
    const gap = this.report?.gaps[this.selected];
    if (!gap) return;
    const mid = point(gap.from).lerp(point(gap.to), 0.5);
    const axis = point(gap.from).sub(point(gap.to)).normalize();
    // Avoid occlusion by the rest of the model on a sub-millimetre joint.
    const ids = new Set([...gap.parts, gap.target]);
    this.mesh.forEach((m, i) => (m.visible = ids.has(i)));
    this.isolated = true;
    $("asset").hidden = true;
    $("back").hidden = false;
    this.floor.visible = false;
    this.renderer.shadowMap.needsUpdate = true;
    const dir = point(Math.abs(axis.z) > 0.8 ? [1, 0, 0] : [0, 0, 1]).projectOnPlane(axis);
    const source = this.mesh[gap.source].geometry.boundingBox!;
    const size = source.getSize(new T.Vector3()).length();
    const offset = source.getCenter(new T.Vector3()).sub(mid).projectOnPlane(axis);
    mid.add(offset.clampLength(0, gap.distance * 6));
    this.controls.target.copy(mid);
    this.camera.position.copy(
      dir
        .normalize()
        .multiplyScalar(this.radius * 5)
        .add(mid),
    );
    const span = Math.max(gap.distance * 3, Math.min(size * 0.62, gap.distance * 18));
    this.camera.zoom = T.MathUtils.clamp(this.radius / span, 1.25, 100);
    this.controls.update();
    this.camera.updateProjectionMatrix();
    this.active();
    this.request();
    if (innerWidth <= 760) $("stage").scrollIntoView({ block: "start" });
  }

  resize() {
    const w = $("stage").clientWidth,
      h = $("stage").clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const ratio = w / h;
    const height = this.radius * Math.max(1, 0.94 / ratio);
    Object.assign(this.camera, {
      left: -height * ratio,
      right: height * ratio,
      top: height,
      bottom: -height,
    });
    // Keep room for the toolbar in screen pixels at every zoom level.
    this.camera.setViewOffset(w, h, 0, 0.03 * h, w, h);
    this.request();
  }

  request() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      if (!this.report) return;
      this.grid.visible =
        !this.isolated && Math.abs(this.camera.getWorldDirection(new T.Vector3()).y) > 0.04;
      this.renderer.render(this.scene, this.camera);
      this.overlay(this.report.gaps);
    });
  }
  overlay(gaps: Gap[]) {
    const w = $("stage").clientWidth,
      h = $("stage").clientHeight;
    const project = (v: number[]) => {
      const p = point(v).project(this.camera);
      return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2];
    };
    let lines = "";
    const taken: number[][] = [];
    for (const pin of this.pins) {
      const i = Number(pin.dataset.index),
        g = gaps[i];
      const [x, y] = project(g.from),
        [u, v] = project(g.to);
      pin.hidden = (this.isolated && i !== this.selected) || x < 0 || x > w || y < 0 || y > h;
      if (pin.hidden) continue;
      const side = x > w / 2 ? 1 : -1;
      const dx = Math.min(198, w * 0.26);
      const px = T.MathUtils.clamp(x + side * dx, 66, w - 66);
      let py = T.MathUtils.clamp(y + (y > h / 2 ? 0.09 : -0.055) * h, 86, h - 90);
      for (
        let n = 0;
        n < 10 && taken.some(([a, b]) => Math.abs(a - px) < 124 && Math.abs(b - py) < 38);
        n++
      ) {
        py = py + 40 > h - 78 ? 86 : py + 40;
      }
      taken.push([px, py]);
      pin.style.left = px + "px";
      pin.style.top = py + "px";
      const elbow = x + (px - x) * 0.42;
      lines +=
        '<g stroke="' +
        accent +
        '" stroke-width="1.6" fill="none">' +
        '<path d="M' +
        x +
        " " +
        y +
        " L" +
        elbow +
        " " +
        py +
        " H" +
        px +
        '"/>' +
        '<path d="M' +
        x +
        " " +
        y +
        " L" +
        u +
        " " +
        v +
        '" stroke-width="2.5" stroke-dasharray="4 2"/>' +
        '<circle cx="' +
        u +
        '" cy="' +
        v +
        '" r="3.5" fill="white"/>' +
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="5" fill="' +
        accent +
        '" stroke="white" stroke-width="2"/></g>';
    }
    $("leaders").innerHTML = lines;
    const inverse = this.camera.quaternion.clone().invert();
    $("axes").innerHTML =
      ["X", "Y", "Z"]
        .map((letter, i) => {
          const p = new T.Vector3().setComponent(i, 1).applyQuaternion(inverse);
          const color = ["#bf4536", "#288254", "#3370ac"][i];
          return (
            '<g stroke="' +
            color +
            '"><path d="M0 0 L' +
            p.x * 24 +
            " " +
            -p.y * 24 +
            '" stroke-width="1.6"/>' +
            '<text x="' +
            p.x * 33 +
            '" y="' +
            (4 - p.y * 33) +
            '" stroke="none" text-anchor="middle" fill="' +
            color +
            '" font-family="Jet" font-size="12" font-weight="600">' +
            letter +
            "</text></g>"
          );
        })
        .join("") + '<circle r="3" fill="#535d68"/>';
  }

  // A second orthographic camera keeps the measured segment horizontal at any orbit angle.
  detail() {
    const gap = this.report?.gaps[this.selected];
    const w = $("lens").clientWidth,
      h = $("lens").clientHeight;
    if (!gap || !w || !h || !gap.distance) return;
    const mid = point(gap.from).lerp(point(gap.to), 0.5);
    const right = point(gap.from).sub(point(gap.to)).normalize();
    const up = point(Math.abs(right.y) > 0.95 ? [0, 0, 1] : [0, 1, 0])
      .projectOnPlane(right)
      .normalize();
    const back = right.clone().cross(up);
    const a = gap.distance * 1.43,
      b = (a * h) / w;
    const camera = new T.OrthographicCamera(-a, a, b, -b, 0.001 * this.radius, 10 * this.radius);
    camera.position.copy(mid).addScaledVector(back, 4 * this.radius);
    camera.up.copy(up);
    camera.lookAt(mid);
    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xfafcff, 0x8394a6, 1.85));
    const key = new T.DirectionalLight(0xffffff, 2.45);
    key.position.copy(back).add(up);
    scene.add(key);
    const materials = [0x57616e, 0xed5e47].map(
      (color) => new T.MeshStandardMaterial({ color, side: T.DoubleSide }),
    );
    [gap.target, gap.source].forEach((id, i) =>
      scene.add(new T.Mesh(this.mesh[id].geometry, materials[i])),
    );
    this.lens.setPixelRatio(2);
    this.lens.setSize(w, h, false);
    this.lens.render(scene, camera);
    const canvas = $("closeup") as HTMLCanvasElement;
    canvas.width = 2 * w;
    canvas.height = 2 * h;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(2, 2);
    ctx.drawImage(this.lens.domElement, 0, 0, w, h);
    const half = w / 5.72;
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = ctx.fillStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    ctx.lineTo(half, 0);
    ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * half, -h * 0.27);
      ctx.lineTo(s * half, h * 0.29);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * half, 0);
      ctx.lineTo(s * (half - 7), -4);
      ctx.lineTo(s * (half - 7), 4);
      ctx.fill();
    }
    materials.forEach((m) => m.dispose());
  }
}
