import { load, snap } from "../src/glb.ts";

export type Job = { bytes: Uint8Array; tolerance: number; index?: number };

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const { bytes, tolerance, index } = data;
    const result =
      index === undefined
        ? { model: await load(bytes, tolerance), bytes }
        : await snap(bytes, index, tolerance);
    const { parts, report } = result.model;
    self.postMessage({ parts, report, bytes: result.bytes });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
