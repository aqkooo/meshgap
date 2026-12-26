import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { load } from "./glb.ts";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      "tolerance-mm": { type: "string", default: "0.1" },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.log("node src/cli.ts <file.glb> [--tolerance-mm 0.1] [--json]");
    return values.help ? 0 : 2;
  }
  const mm = Number(values["tolerance-mm"]);
  if (!values["tolerance-mm"].trim() || !Number.isFinite(mm) || mm < 0) {
    throw new Error("Tolerance must be a nonnegative number of millimetres.");
  }
  const { report, parts } = await load(await readFile(positionals[0]), mm / 1000);
  if (values.json) {
    console.log(JSON.stringify({ unit: "m", ...report, names: parts.map((p) => p.name) }, null, 2));
  } else {
    console.log(
      report.triangles +
        " triangles · " +
        report.islands +
        " islands · " +
        report.gaps.length +
        " detached groups (tolerance " +
        mm +
        " mm)",
    );
    for (const gap of report.gaps) {
      console.log(
        (gap.distance < 0.0000005 ? "<0.001" : (gap.distance * 1000).toFixed(3)) +
          " mm   " + gap.name + " → " + parts[gap.target].name,
      );
    }
  }
  return report.gaps.length ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
