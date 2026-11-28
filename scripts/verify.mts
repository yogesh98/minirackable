/**
 * Generates every part with defaults (and a split variant) under Node and
 * checks the output is a valid manifold with sane dimensions.
 *   npx tsx scripts/verify.mts [outDir]
 */
import fs from "node:fs";
import path from "node:path";
import Module from "manifold-3d";
import { generate } from "../src/lib/generate";
import { DEFAULT_SETTINGS, PARTS } from "../src/lib/parts";
import { toBinaryStl } from "../src/lib/stl";

const outDir = process.argv[2];

async function main() {
  const wasm = await Module();
  wasm.setup();
  let failed = 0;
  const cases = PARTS.flatMap((part) => [
    { part, settings: DEFAULT_SETTINGS, label: part.id },
    { part, settings: { ...DEFAULT_SETTINGS, split: true }, label: `${part.id} (split)` },
    { part, settings: { ...DEFAULT_SETTINGS, rack: "19in" as const }, label: `${part.id} (19in)` },
  ]).map((c) => ({ ...c, params: c.part.defaults }));

  // Device mount: alignment and side pass-through variants.
  const device = PARTS.find((p) => p.id === "device")!;
  const deviceVariants: [string, Record<string, unknown>, object?][] = [
    ["dev left+keystone", { align: "left", pass: "keystone" }],
    ["dev right+notch both", { align: "right", pass: "notch", passSide: "both" }],
    ["dev center+round both", { pass: "round", passSide: "both", passSize: 16 }],
    ["dev vcenter 2U", { h: 40, autoUnits: false, units: 2, vAlign: "center" }],
    ["dev vtop 3U+keystone", { h: 50, autoUnits: false, units: 3, vAlign: "top", pass: "keystone" }],
    ["dev split+keystone", { pass: "keystone", passSide: "both" }, { split: true }],
    ["dev x2", { extra: [{ w: 70, h: 30, d: 100 }] }],
    ["dev x3", { w: 60, gap: 8, extra: [{ w: 60, h: 30, d: 100 }, { w: 50, h: 20, d: 60 }] }],
    ["dev x4 19in", { extra: [{ w: 100, h: 30, d: 100 }, { w: 80, h: 30, d: 100 }, { w: 60, h: 30, d: 80 }] }, { rack: "19in" }],
    ["dev x2 left+keystone", { w: 80, extra: [{ w: 70, h: 30, d: 100 }], align: "left", pass: "keystone" }],
    ["dev x2 mixed 2U top", { extra: [{ w: 70, h: 55, d: 60 }], vAlign: "top", stopStyle: "ramp" }],
    ["dev x2 gap0 bezel", { extra: [{ w: 70, h: 30, d: 100 }], gap: 0, mode: "bezel" }],
    ["dev x3 gap0 mixed", { w: 60, gap: 0, extra: [{ w: 60, h: 55, d: 140 }, { w: 50, h: 20, d: 60 }], vAlign: "center" }],
    ["dev x3 split", { w: 60, gap: 8, extra: [{ w: 60, h: 30, d: 100 }, { w: 50, h: 20, d: 60 }] }, { split: true }],
    ["dev x2 too wide", { extra: [{ w: 120, h: 30, d: 100 }] }],
    ["dev bad list", { extra: [{ w: "x", h: -5 }, null, 3] }],
    ["dev too wide pass", { w: 200, pass: "round", passSide: "both" }],
    ["dev top lip", { topLip: true }],
    ["dev top lip solid", { topLip: true, ventLip: false }],
    ["dev top lip x2 vcenter 2U", { topLip: true, extra: [{ w: 70, h: 20, d: 80 }], autoUnits: false, units: 2, vAlign: "center" }],
    ["dev top lip tight 1U", { topLip: true, h: 40, autoUnits: false, units: 1 }],
    ["dev top lip bezel ramp", { topLip: true, mode: "bezel", stopStyle: "ramp", topLipD: 100 }],
  ];
  const shelf = PARTS.find((p) => p.id === "shelf")!;
  const orientVariants: [string, typeof device, Record<string, unknown>, object?][] = [
    ["dev flat vented", device, { ventWalls: true, ventFloor: true }, { orientation: "flat" }],
    ["dev face vented 2U", device, { h: 60, ventWalls: true, ventFloor: true }, { orientation: "face" }],
    ["dev flat top lip", device, { topLip: true }, { orientation: "flat" }],
    ["dev face top lip", device, { topLip: true, h: 60, topLipD: 60 }, { orientation: "face" }],
    ["dev face ramp stop", device, { stopStyle: "ramp" }, { orientation: "face" }],
    ["dev face ramp riser", device, { h: 40, autoUnits: false, units: 2, vAlign: "center", stopStyle: "ramp" }, { orientation: "face" }],
    ["shelf flat walls", shelf, { walls: 40, ventWalls: true }, { orientation: "flat" }],
    ["shelf face walls", shelf, { walls: 40, ventWalls: true, lip: 15 }, { orientation: "face" }],
    ["shelf face ramp lip", shelf, { walls: 40, lip: 15, lipStyle: "ramp" }, { orientation: "face" }],
    ["shelf deep auto->flat", shelf, { depth: 290 }, { orientation: "auto" }],
    ["blank forced flat", PARTS.find((p) => p.id === "blank")!, {}, { orientation: "flat" }],
  ];
  for (const [label, part, params, settings] of orientVariants) {
    cases.push({
      part,
      label,
      params: { ...part.defaults, ...params } as typeof part.defaults,
      settings: { ...DEFAULT_SETTINGS, ...settings },
    });
  }

  const keystone = PARTS.find((p) => p.id === "keystone")!;
  const keystoneVariants: [string, Record<string, unknown>, object?][] = [
    ["ks slim x12", { jack: "compact", cols: 12 }],
    ["ks bulky 2 rows 2U", { jack: "wide", units: 2, rows: 2 }],
    ["ks custom 25mm", { jack: "custom", pitch: 25, cols: 6 }],
    ["ks slim x24 19in split", { jack: "compact", cols: 24 }, { rack: "19in", split: true }],
  ];
  for (const [label, params, settings] of keystoneVariants) {
    cases.push({
      part: keystone,
      label,
      params: { ...keystone.defaults, ...params } as typeof keystone.defaults,
      settings: { ...DEFAULT_SETTINGS, ...settings },
    });
  }

  for (const [label, params, settings] of deviceVariants) {
    cases.push({
      part: device,
      label,
      params: { ...device.defaults, ...params } as typeof device.defaults,
      settings: { ...DEFAULT_SETTINGS, ...settings },
    });
  }

  for (const { part, settings, label, params } of cases) {
    const t0 = performance.now();
    const r = generate(wasm, part.id, params, settings);
    const ms = (performance.now() - t0).toFixed(0);
    for (const p of r.pieces) {
      const ok = p.manifold && p.volume > 0 && p.print.indices.length > 0;
      if (!ok) failed++;
      console.log(
        `${ok ? "OK  " : "FAIL"} ${label.padEnd(20)} ${p.name.padEnd(16)} ` +
          `${p.size.map((v) => v.toFixed(1)).join(" x ").padEnd(24)} ` +
          `${(p.volume / 1000).toFixed(1)} cm³  ${p.print.indices.length / 3} tris  ${r.orientation}  bed:${p.fitsBed ? "yes" : "NO"}  ${ms}ms`,
      );
      if (outDir) {
        fs.mkdirSync(outDir, { recursive: true });
        const file = path.join(outDir, `${label.replace(/[^a-z0-9]+/gi, "_")}-${p.name}.stl`);
        fs.writeFileSync(file, Buffer.from(toBinaryStl(p.print)));
      }
    }
    for (const w of r.warnings) console.log(`     ⚠ ${w}`);
  }
  if (failed) {
    console.error(`${failed} piece(s) failed`);
    process.exit(1);
  }
}

main();
