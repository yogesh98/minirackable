import type { Manifold } from "manifold-3d";
import { innerRange, panelHeight } from "../rack";
import { faceplate, gusset, profileX, rampProfile, vents } from "./common";
import { bool, num, str, type PartDef, type VentStyle } from "./types";

export const shelf: PartDef = {
  id: "shelf",
  name: "Shelf",
  description: "A cantilever shelf for routers, mini PCs, hubs and other loose gear.",
  params: [
    { group: "Shape", key: "units", label: "Height", type: "number", min: 1, max: 6, step: 1, unit: "U" },
    { group: "Shape", key: "depth", label: "Depth", type: "number", min: 40, max: 300, step: 1, unit: "mm" },
    { group: "Shape", key: "floor", label: "Floor thickness", type: "number", min: 1.6, max: 6, step: 0.2, unit: "mm" },
    {
      group: "Shape",
      key: "lip",
      label: "Rear lip height",
      type: "number",
      min: 0,
      max: 40,
      step: 1,
      unit: "mm",
    },
    {
      group: "Shape",
      key: "lipStyle",
      label: "Rear lip style",
      type: "select",
      options: [
        { value: "flat", label: "Flat upright lip" },
        { value: "ramp", label: "45° ramp (no supports when faceplate down)" },
      ],
      showIf: (p) => Number(p.lip) > 0,
    },
    { group: "Shape", key: "walls", label: "Side wall height", type: "number", min: 0, max: 120, step: 1, unit: "mm", help: "0 for no side walls" },
    { group: "Shape", key: "gussets", label: "Corner gussets", type: "boolean" },
    { group: "Shape", key: "window", label: "Open front window", type: "boolean", help: "Cuts the faceplate open above the floor." },
    {
      group: "Ventilation",
      key: "vent",
      label: "Floor ventilation",
      type: "select",
      options: [
        { value: "none", label: "Solid" },
        { value: "slots", label: "Slots" },
        { value: "hex", label: "Hex grid" },
      ],
    },
    {
      group: "Ventilation",
      key: "ventWalls",
      label: "Vented side walls",
      type: "boolean",
      help: "Hex vents, oriented to print without supports",
      showIf: (p) => Number(p.walls) > 0,
    },
  ],
  defaults: {
    units: 2,
    depth: 160,
    floor: 3,
    lip: 6,
    lipStyle: "flat",
    walls: 0,
    gussets: true,
    vent: "hex",
    ventWalls: true,
    window: false,
  },
  build(ctx, p) {
    const { g, rack, s, orient } = ctx;
    const up = orient === "face" ? "y" : "z"; // build direction, in rack coordinates
    const warnings: string[] = [];
    const units = num(p, "units");
    const H = panelHeight(units);
    const t = s.panelThickness;
    const depth = Math.max(num(p, "depth"), t + 10);
    const ft = num(p, "floor");
    const inner = innerRange(rack, 1);
    const wallT = 2.4;
    const wallH = Math.min(num(p, "walls"), H - ft);
    const lip = Math.min(num(p, "lip"), H - ft);

    let face = faceplate(ctx, units);
    if (bool(p, "window")) {
      const win = g.boxFromTo([inner.x0 + 6, -1, ft + 4], [inner.x1 - 6, t + 1, H - 6]);
      face = g.sub(face, [win]);
    }

    let floor = g.box([inner.width, depth, ft], [inner.x0, 0, 0]);
    const ventRect = {
      a0: inner.x0 + 10,
      a1: inner.x1 - 10,
      b0: t + 10,
      b1: depth - (str(p, "lipStyle") === "ramp" ? Math.max(10, lip + 4) : 10),
    };
    floor = g.sub(floor, vents(g, str(p, "vent") as VentStyle, ventRect, "z", ft / 2, ft * 3, up));

    const parts: Manifold[] = [face, floor];

    if (lip > 0) {
      const ramp = str(p, "lipStyle") === "ramp";
      parts.push(
        ramp
          ? profileX(g, rampProfile(depth - lip, ft, lip), inner.x0, inner.width)
          : g.box([inner.width, wallT, ft + lip], [inner.x0, depth - wallT, 0]),
      );
      if (!ramp && orient === "face" && lip > 3) {
        warnings.push(
          `Printed faceplate down, the flat rear lip is a ${lip} mm overhang. Turn on supports, or switch the lip to a 45° ramp.`,
        );
      }
    }
    if (wallH > 0) {
      for (const x of [inner.x0, inner.x1 - wallT]) {
        let w = g.box([wallT, depth, ft + wallH], [x, 0, 0]);
        if (bool(p, "ventWalls")) {
          const rect = { a0: t + 6, a1: depth - 6, b0: ft + 3, b1: ft + wallH - 3 };
          w = g.sub(w, vents(g, "hex", rect, "x", x + wallT / 2, wallT * 3, up));
        }
        parts.push(w);
      }
    }
    if (bool(p, "gussets")) {
      const size = Math.min(H - ft - 2, depth * 0.35, 45);
      if (size > 4) {
        const gt = 3;
        const off = wallH > 0 ? wallT : 0;
        // sunk 0.5 mm into the faceplate and floor so they fuse
        parts.push(gusset(g, inner.x0 + off, gt, t - 0.5, ft - 0.5, size + 0.5));
        parts.push(gusset(g, inner.x1 - off - gt, gt, t - 0.5, ft - 0.5, size + 0.5));
      }
    }
    if (depth > 220) warnings.push("Deep shelves can sag. Consider side walls or a rear support.");

    return {
      solid: g.union(parts),
      joins: [
        { y: t, z: H - 12 },
        { y: depth - 14, z: ft },
      ],
      warnings,
    };
  },
};
