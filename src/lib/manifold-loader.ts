import type { ManifoldToplevel } from "manifold-3d";

let promise: Promise<ManifoldToplevel> | null = null;

/** Lazily load the manifold WASM module in the browser (served from /public). */
export function loadManifold(): Promise<ManifoldToplevel> {
  if (!promise) {
    promise = import("manifold-3d").then(async (mod) => {
      const wasm = await mod.default({ locateFile: () => "/manifold.wasm" });
      wasm.setup();
      return wasm;
    });
  }
  return promise;
}
