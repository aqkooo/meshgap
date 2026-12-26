import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

await mkdir("dist", { recursive: true });
await build({
  entryPoints: ["web/main.ts", "web/worker.ts"],
  external: ["node:fs", "node:path"], // Only NodeIO uses these dynamic imports.
  bundle: true,
  format: "esm",
  outdir: "dist",
  minify: true,
  target: "es2022",
});
for (const name of ["index.html", "style.css", "mark.svg"]) {
  await copyFile("web/" + name, "dist/" + name);
}
await copyFile("examples/scout.glb", "dist/scout.glb");
for (const version of ["before", "after"]) {
  await copyFile("examples/robot/" + version + ".glb", "dist/robot-" + version + ".glb");
}
const fonts = ["ibm-plex-sans", "jetbrains-mono"];
for (const font of fonts) {
  await copyFile(
    "node_modules/@fontsource-variable/" + font + "/files/" + font + "-latin-wght-normal.woff2",
    "dist/" + font + ".woff2",
  );
}
const packages = [
  "three",
  "three-mesh-bvh",
  "@gltf-transform/core",
  "@gltf-transform/extensions",
  "ktx-parse",
  "property-graph",
  "lucide",
  ...fonts.map((font) => "@fontsource-variable/" + font),
];
const licenses = await Promise.all(
  packages.map(async (name) => {
    const file = name.startsWith("@gltf-transform/") ? "LICENSE.md" : "LICENSE";
    return name + "\n\n" + (await readFile("node_modules/" + name + "/" + file, "utf8"));
  }),
);
await writeFile("dist/licenses.txt", licenses.join("\n\n"));
