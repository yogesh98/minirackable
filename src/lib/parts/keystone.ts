import type { Manifold } from "manifold-3d";
import { innerRange, panelHeight } from "../rack";
import { faceplate, KEYSTONE, keystoneCut, keystoneRecess } from "./common";
import { bool, num, str, type ParamValues, type PartDef } from "./types";

/**
 * Centre-to-centre spacing per jack type. Every keystone insert shares one
 * cutout; only the width of the body behind the panel differs.
 */
const SPACING: Record<string, number> = { standard: 19, compact: 17.5, wide: 22 };
const isCustom = (p: ParamValues) => p.jack === "custom";

export const keystonePanel: PartDef = {
  id: "keystone",
  name: "Keystone patch panel",
  description: "Snap-in keystone jacks (RJ45, HDMI, USB…) in rows.",
  orientations: ["face"],
  params: [
    { key: "units", label: "Height", type: "number", min: 1, max: 3, step: 1, unit: "U" },
    {
      key: "jack",
      label: "Jack type",
      type: "select",
      options: [
        { value: "standard", label: "Standard jacks, 19 mm apart" },
        { value: "compact", label: "Slim jacks, 17.5 mm apart" },
        { value: "wide", label: "Bulky jacks, 22 mm apart" },
        { value: "custom", label: "Custom spacing" },
      ],
      help: "RJ45, audio (3.5 mm, RCA, speaker posts), HDMI and USB inserts all share one opening and fit Standard. Slim fits 12 across a 10\" rack with bodies up to 17 mm wide. Bulky suits toolless or shielded Cat6A.",
    },
    { key: "cols", label: "Jacks per row", type: "number", min: 1, max: 24, step: 1 },
    { key: "rows", label: "Rows", type: "number", min: 1, max: 5, step: 1 },
    { key: "pitch", label: "Jack spacing", type: "number", min: 17, max: 40, step: 0.5, unit: "mm", showIf: isCustom },
    { key: "holeW", label: "Opening width", type: "number", min: 13, max: 17, step: 0.1, unit: "mm", help: "Standard keystone: 14.9" },
    { key: "openH", label: "Opening height", type: "number", min: 18, max: 20.5, step: 0.1, unit: "mm", help: "Standard keystone: 19.2. The jack's hook and latch clip onto the bottom and top edges." },
    { key: "lip", label: "Clip thickness", type: "number", min: 1.2, max: 3, step: 0.1, unit: "mm", help: "Lip the jack clips onto. Jacks are made for 1.6 mm panels." },
    { key: "ribs", label: "Stiffening ribs", type: "boolean" },
  ],
  defaults: {
    units: 1,
    jack: "standard",
    cols: 8,
    rows: 1,
    pitch: SPACING.standard,
    holeW: KEYSTONE.holeW,
    openH: KEYSTONE.holeH,
    lip: KEYSTONE.clip,
    ribs: true,
  },
  build(ctx, p) {
    const { g, rack, s } = ctx;
    const warnings: string[] = [];
    const units = num(p, "units");
    const H = panelHeight(units);
    const t = s.panelThickness;
    const inner = innerRange(rack, 1);
    const pitch = isCustom(p) ? num(p, "pitch") : (SPACING[str(p, "jack")] ?? SPACING.standard);
    const hw = num(p, "holeW");
    const hh = num(p, "openH");
    const clip = Math.min(num(p, "lip"), t);
    const { recessW, recessH } = keystoneRecess(hw, hh);
    const rowPitch = recessH + 2.5;
    const ribH = 2.4;

    let cols = num(p, "cols");
    let rows = num(p, "rows");
    const maxCols = Math.floor((inner.width - recessW) / pitch) + 1;
    const maxRows = Math.max(1, Math.floor((H - recessH - 2) / rowPitch) + 1);
    if (cols > maxCols) {
      warnings.push(`Only ${maxCols} jacks fit per row at ${pitch} mm spacing.`);
      cols = maxCols;
    }
    if (rows > maxRows) {
      warnings.push(`Only ${maxRows} row(s) fit in ${units}U.`);
      rows = maxRows;
    }

    const cuts: Manifold[] = [];
    const bodies: Manifold[] = [];
    const x0 = rack.panelWidth / 2 - ((cols - 1) * pitch) / 2;
    const z0 = H / 2 - ((rows - 1) * rowPitch) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = keystoneCut(g, x0 + c * pitch, z0 + r * rowPitch, t, { holeW: hw, holeH: hh, clip });
        cuts.push(...k.cuts);
        bodies.push(k.body);
      }
    }

    let solid = g.sub(faceplate(ctx, units), cuts);
    if (bool(p, "ribs")) {
      const ribD = 6;
      solid = g.union([
        solid,
        g.box([inner.width, ribD, ribH], [inner.x0, t, 0]),
        g.box([inner.width, ribD, ribH], [inner.x0, t, H - ribH]),
      ]);
      if (z0 - recessH / 2 < ribH || z0 + (rows - 1) * rowPitch + recessH / 2 > H - ribH) {
        // ribs overlap the jack recesses; carve them back out
        solid = g.sub(solid, cuts);
      }
    }

    return {
      solid,
      joins: keystoneJoins(t, H, z0 - recessH / 2, z0 + (rows - 1) * rowPitch + recessH / 2),
      keepout: g.union(bodies),
      warnings,
    };
  },
};

function keystoneJoins(t: number, H: number, jackBottom: number, jackTop: number) {
  const h = 8;
  const joins = [];
  if (jackBottom >= h + 0.5) joins.push({ y: t, z: 0.25, h });
  if (H - jackTop >= h + 0.5) joins.push({ y: t, z: H - h - 0.25, h });
  return joins.length ? joins : [{ y: t, z: H / 2 - 5 }];
}
