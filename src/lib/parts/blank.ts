import { innerRange, panelHeight } from "../rack";
import { faceplate, vents } from "./common";
import { bool, num, str, type PartDef, type VentStyle } from "./types";

export const blankPanel: PartDef = {
  id: "blank",
  name: "Blank / vent panel",
  description: "A faceplate to fill empty rack space, optionally vented.",
  orientations: ["face"],
  params: [
    { key: "units", label: "Height", type: "number", min: 1, max: 8, step: 1, unit: "U" },
    {
      key: "vent",
      label: "Ventilation",
      type: "select",
      options: [
        { value: "none", label: "Solid" },
        { value: "slots", label: "Slots" },
        { value: "hex", label: "Hex grid" },
      ],
    },
    { key: "ventMargin", label: "Vent margin", type: "number", min: 2, max: 30, step: 1, unit: "mm" },
    {
      key: "ribs",
      label: "Stiffening ribs",
      type: "boolean",
      help: "Adds lips along the top and bottom of the back face.",
    },
  ],
  defaults: { units: 1, vent: "hex", ventMargin: 6, ribs: true },
  build(ctx, p) {
    const { g, rack, s } = ctx;
    const units = num(p, "units");
    const H = panelHeight(units);
    const t = s.panelThickness;
    const inner = innerRange(rack, 1);
    const m = num(p, "ventMargin");

    let solid = faceplate(ctx, units);
    const ribH = 2.4;
    const ribD = 8;
    const ventRect = {
      a0: inner.x0 + m,
      a1: inner.x1 - m,
      b0: (bool(p, "ribs") ? ribH : 0) + m,
      b1: H - (bool(p, "ribs") ? ribH : 0) - m,
    };
    solid = g.sub(solid, vents(g, str(p, "vent") as VentStyle, ventRect, "y", t / 2, t * 3));

    if (bool(p, "ribs")) {
      solid = g.union([
        solid,
        g.box([inner.width, ribD, ribH], [inner.x0, t, 0]),
        g.box([inner.width, ribD, ribH], [inner.x0, t, H - ribH]),
      ]);
    }

    return {
      solid,
      joins: [{ y: t, z: H / 2 - 5 }],
      warnings: [],
    };
  },
};
