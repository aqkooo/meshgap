import {
  createIcons,
  FolderOpen,
  ArrowUpRight,
  CircleHelp,
  Download,
  Box,
  Waypoints,
  Minus,
  Scan,
  Plus,
  RotateCcw,
  Focus,
  Magnet,
  CircleCheck,
  Undo2,
  FileJson,
  X,
} from "lucide";
import { Viewer, label, mm } from "./viewer.ts";
import type { Part, Report } from "../src/geometry.ts";

createIcons({
  icons: {
    FolderOpen,
    ArrowUpRight,
    CircleHelp,
    Download,
    Box,
    Waypoints,
    Minus,
    Scan,
    Plus,
    RotateCcw,
    Focus,
    Magnet,
    CircleCheck,
    Undo2,
    FileJson,
    X,
  },
  nameAttr: "data-icon",
});
const $ = (id: string) => document.getElementById(id)!;
const button = (id: string) => $(id) as HTMLButtonElement;
const file = $("file") as HTMLInputElement;
const tolerance = $("tolerance") as HTMLInputElement;
type State = { bytes: Uint8Array; parts: Part[]; report: Report };
let state: State | undefined;
let name = "scout.glb";
const history: Uint8Array[] = [];
let busy = false;
let timeout = 0;
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const viewer = start();
function start() {
  try {
    return new Viewer();
  } catch (error) {
    $("summary").textContent = "3D preview unavailable";
    $("notice").textContent = "Enable WebGL 2 to use the inspector.";
    throw error;
  }
}

function notice(message: string, duration = 0) {
  clearTimeout(timeout);
  $("notice").textContent = message;
  if (duration) timeout = window.setTimeout(() => notice(""), duration);
}

function controls() {
  for (const id of ["open", "reset"]) button(id).disabled = busy;
  for (const id of ["undo", "export", "snap", "json"]) button(id).disabled = busy || !state;
  button("undo").disabled ||= !history.length;
  tolerance.disabled = busy || !state;
}

function select(index: number) {
  const gap = state?.report.gaps[index];
  Array.from($("list").children).forEach((b, j) => b.setAttribute("aria-pressed", String(j === index)));
  $("detail").hidden = !gap;
  $("clean").hidden = Boolean(gap);
  if (gap && state) {
    $("source").textContent = gap.name;
    $("target").textContent = state.parts[gap.target].name;
    $("distance").textContent = mm(gap.distance);
  }
  viewer.select(index);
}
viewer.pick = select;

function show(next: State, reset: boolean) {
  const { parts, report } = next;
  viewer.load(parts, report, reset);
  state = next;
  $("filename").textContent = name;
  $("stats").textContent =
    report.triangles.toLocaleString("en-US") + " triangles · " + report.islands + " islands";
  const n = report.gaps.length;
  $("summary").textContent = n ? n + " detached group" + (n === 1 ? "" : "s") : "No gaps detected";
  $("summary").classList.toggle("ok", !n);
  $("list").replaceChildren(
    ...report.gaps.map((gap, i) => {
      const row = document.createElement("button");
      const title = document.createElement("span");
      title.textContent = title.title = gap.name;
      const distance = document.createElement("small");
      distance.textContent = mm(gap.distance);
      row.append(label(i), title, distance);
      row.onclick = () => select(i);
      return row;
    }),
  );
  select(0);
}

type Action = "load" | "snap" | "undo" | "tolerance";
function run(bytes: Uint8Array, action: Action, filename = name) {
  if (busy) return;
  busy = true;
  controls();
  const index = action === "snap" ? viewer.selected : undefined;
  notice(action === "snap" ? "Moving and rechecking…" : "Measuring surfaces…");
  const finish = (error?: string) => {
    busy = false;
    controls();
    if (error && !state) $("summary").textContent = "Could not inspect this file";
    if (error) tolerance.value = String((state?.report.tolerance ?? 0.0001) * 1000);
    notice(error ?? (action === "snap" ? "Contact verified" : ""), error ? 6500 : 1700);
  };
  worker.onerror = () => finish("Inspection failed. Reload the page and try a smaller file.");
  worker.onmessage = ({ data }) => {
    if (data.error) return finish(data.error);
    if (action === "load") history.length = 0;
    if (action === "undo") history.pop();
    if (action === "snap" && state) {
      history.push(state.bytes);
      if (history.length > 8) history.shift();
    }
    name = filename;
    show(data, action === "load");
    finish();
  };
  worker.postMessage({ bytes, tolerance: tolerance.valueAsNumber / 1000, index });
}

function download(contents: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(contents);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
$("export").onclick = () => {
  if (state)
    download(
      new Blob([state.bytes.slice()], { type: "model/gltf-binary" }),
      name.replace(/\.glb$/i, "") + "-checked.glb",
    );
};
$("json").onclick = () => {
  if (!state) return;
  const json = JSON.stringify(
    { unit: "m", ...state.report, names: state.parts.map((p) => p.name) },
    null,
    2,
  );
  download(new Blob([json], { type: "application/json" }), name + ".json");
};

async function openFile(f?: File) {
  if (!f || busy) return;
  if (!/\.glb$/i.test(f.name)) return notice("Choose a .glb file", 4500);
  try {
    run(new Uint8Array(await f.arrayBuffer()), "load", f.name);
  } catch {
    notice("Could not read file", 5000);
  }
}
async function demo() {
  tolerance.value = "0.1";
  try {
    const response = await fetch("./scout.glb");
    if (!response.ok) throw new Error();
    run(new Uint8Array(await response.arrayBuffer()), "load", "scout.glb");
  } catch {
    notice("Sample unavailable. Open a local GLB or reload.", 6500);
  }
}
$("reset").onclick = demo;
$("snap").onclick = () => state && run(state.bytes, "snap");
$("undo").onclick = () => run(history[history.length - 1], "undo");
$("help").onclick = () => document.querySelector("dialog")!.showModal();
$("open").onclick = () => file.click();
file.onchange = () => {
  openFile(file.files?.[0]);
  file.value = "";
};
tolerance.onchange = () => {
  if (!state) return;
  if (!tolerance.validity.valid || !Number.isFinite(tolerance.valueAsNumber)) {
    tolerance.value = String(state.report.tolerance * 1000);
    return notice("Use a nonnegative tolerance in millimetres", 4000);
  }
  run(state.bytes, "tolerance");
};
window.ondragover = (e) => {
  e.preventDefault();
  $("droptarget").hidden = false;
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) $("droptarget").hidden = true;
};
window.ondrop = (e) => {
  e.preventDefault();
  $("droptarget").hidden = true;
  openFile(e.dataTransfer?.files[0]);
};
$("export").setAttribute("aria-label", "Export GLB");
controls();
demo();
