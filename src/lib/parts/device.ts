import type { Manifold } from "manifold-3d";
import type { Geo } from "../geo";
import { innerRange, panelHeight, PANEL_GAP, RACKS, U, type RackSpec } from "../rack";
import { faceplate, KEYSTONE, keystoneCut, profileX, profileY, rampProfile, vents } from "./common";
import { bool, list, num, str, type GlobalSettings, type ParamValues, type PartDef } from "./types";

type Side = "left" | "right";
type PassType = "none" | "round" | "notch" | "keystone";
type StopStyle = "ears" | "flat" | "ramp";

const isPass = (p: ParamValues) => p.pass !== "none";
const hasExtra = (p: ParamValues) => list(p, "extra").length > 0;

const DIM = {
  w: { min: 10, max: 440, step: 0.5 },
  h: { min: 5, max: 260, step: 0.5 },
  d: { min: 10, max: 300, step: 0.5 },
};
const MAX_DEVICES = 8;
/** Rear corner ears: max leg length, the shortest worth printing, min thickness. */
const EAR = { leg: 12, minLeg: 4, minT: 3 };
/** Clearance kept between the trays and each rail. */
const EDGE = 1;

interface Dims {
  w: number;
  h: number;
  d: number;
}

/** Every device's size, left to right: the first one plus the added ones. */
function deviceDims(p: ParamValues): Dims[] {
  const clamp = (v: unknown, k: keyof Dims, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(Math.max(n, DIM[k].min), DIM[k].max) : fallback;
  };
  const first = { w: num(p, "w"), h: num(p, "h"), d: num(p, "d") };
  const extra = list(p, "extra")
    .slice(0, MAX_DEVICES - 1)
    .map((it) => ({ w: clamp(it.w, "w", first.w), h: clamp(it.h, "h", first.h), d: clamp(it.d, "d", first.d) }));
  return [first, ...extra];
}

/** Width the trays take up side by side, gaps included. */
function groupWidth(dims: Dims[], p: ParamValues, tol: number) {
  const gap = dims.length > 1 ? num(p, "gap") : 0;
  return dims.reduce((sum, d) => sum + d.w + 2 * tol + 2 * num(p, "wall"), 0) + gap * (dims.length - 1);
}

const usableWidth = (rack: RackSpec) => innerRange(rack, 0.5).width - 2 * EDGE;

/** The device "Add a device" would append: a copy of the last one, narrowed to fit. */
function nextDevice(p: ParamValues, s: GlobalSettings) {
  const dims = deviceDims(p);
  if (dims.length >= MAX_DEVICES) return { item: null, note: `Up to ${MAX_DEVICES} devices per panel.` };
  // room the side pass-throughs need; a centred group must leave it on both sides
  const align = str(p, "align");
  const passType = str(p, "pass") as PassType;
  const sides = resolveSides(passType, str(p, "passSide"), align);
  const passW = passType === "keystone" ? KEYSTONE.holeW + 3 : num(p, "passSize");
  const reserved = sides.length ? (passW + num(p, "passGap")) * (align === "center" ? 2 : sides.length) : 0;
  const free = usableWidth(RACKS[s.rack]) - groupWidth(dims, p, s.tolerance) - reserved;
  // what is left for the device itself after its gap, tray walls and clearance
  const room = free - num(p, "gap") - 2 * num(p, "wall") - 2 * s.tolerance;
  if (room < DIM.w.min) {
    return {
      item: null,
      note:
        free < 0
          ? `No room for another device. These are ${(-free).toFixed(1)} mm too wide for the rack.`
          : `No room for another device. Only ${free.toFixed(1)} mm is free${reserved ? " beside the pass-through" : " between the rails"}.`,
    };
  }
  const last = dims[dims.length - 1];
  return {
    item: { ...last, w: Math.min(last.w, Math.floor(room * 2) / 2) },
    note: `${free.toFixed(1)} mm free${reserved ? " beside the pass-through" : " between the rails"}.`,
  };
}

export const deviceMount: PartDef = {
  id: "device",
  name: "Device mount",
  description:
    "Faceplate with a cutout sized to your device, plus a tray that holds it. Add more devices to mount them side by side.",
  params: [
    { group: "Device", key: "w", label: "Device width", type: "number", ...DIM.w, unit: "mm" },
    { group: "Device", key: "h", label: "Device height", type: "number", ...DIM.h, unit: "mm" },
    { group: "Device", key: "d", label: "Device depth", type: "number", ...DIM.d, unit: "mm" },

    {
      group: "More devices",
      key: "extra",
      label: "More devices",
      type: "list",
      itemLabel: (i) => `Device ${i + 2}`,
      addLabel: "Add a device",
      fields: [
        { key: "w", label: "Width", type: "number", ...DIM.w, unit: "mm" },
        { key: "h", label: "Height", type: "number", ...DIM.h, unit: "mm" },
        { key: "d", label: "Depth", type: "number", ...DIM.d, unit: "mm" },
      ],
      next: nextDevice,
      help: "Each device gets its own cutout and tray, side by side on the same panel, left to right.",
    },
    { group: "More devices", key: "gap", label: "Gap between devices", type: "number", min: 0, max: 200, step: 0.5, unit: "mm", showIf: hasExtra, help: "At 0, neighbouring trays share one double-thick wall as tall as the taller device's." },

    { group: "Panel", key: "autoUnits", label: "Auto height (U)", type: "boolean" },
    { group: "Panel", key: "units", label: "Height", type: "number", min: 1, max: 6, step: 1, unit: "U", showIf: (p) => !p.autoUnits },
    {
      group: "Panel",
      key: "mode",
      label: "Front style",
      type: "select",
      options: [
        { value: "pass", label: "Pass-through (slide in from front)" },
        { value: "bezel", label: "Bezel (insert from back, lip holds front)" },
      ],
    },
    { group: "Panel", key: "lip", label: "Bezel lip", type: "number", min: 1, max: 15, step: 0.5, unit: "mm", showIf: (p) => p.mode === "bezel" },

    {
      group: "Alignment",
      key: "align",
      label: "Horizontal",
      type: "select",
      options: [
        { value: "left", label: "Left" },
        { value: "center", label: "Center" },
        { value: "right", label: "Right" },
      ],
    },
    {
      group: "Alignment",
      key: "vAlign",
      label: "Vertical",
      type: "select",
      options: [
        { value: "bottom", label: "Bottom" },
        { value: "center", label: "Center" },
        { value: "top", label: "Top" },
      ],
      help: "Raised devices get a ribbed riser under the tray (prints without supports).",
    },
    { group: "Alignment", key: "offsetX", label: "Fine offset", type: "number", min: -150, max: 150, step: 0.5, unit: "mm" },

    {
      group: "Side pass-through",
      key: "pass",
      label: "Type",
      type: "select",
      options: [
        { value: "none", label: "None" },
        { value: "round", label: "Round cable hole" },
        { value: "notch", label: "Cable notch (open bottom)" },
        { value: "keystone", label: "Keystone jack" },
      ],
      help: "An opening beside the device, e.g. to bring a power cable or network port to the front.",
    },
    {
      group: "Side pass-through",
      key: "passSide",
      label: "Side",
      type: "select",
      options: [
        { value: "auto", label: "Auto (opposite alignment)" },
        { value: "left", label: "Left" },
        { value: "right", label: "Right" },
        { value: "both", label: "Both" },
      ],
      showIf: isPass,
    },
    {
      group: "Side pass-through",
      key: "passSize",
      label: "Hole diameter",
      type: "number",
      min: 4,
      max: 36,
      step: 0.5,
      unit: "mm",
      showIf: (p) => p.pass === "round" || p.pass === "notch",
    },
    { group: "Side pass-through", key: "passGap", label: "Gap from tray", type: "number", min: 2, max: 60, step: 0.5, unit: "mm", showIf: isPass },

    { group: "Tray", key: "floor", label: "Tray floor", type: "number", min: 1.6, max: 6, step: 0.2, unit: "mm" },
    { group: "Tray", key: "wall", label: "Wall thickness", type: "number", min: 1.2, max: 6, step: 0.2, unit: "mm" },
    { group: "Tray", key: "wallH", label: "Side wall height", type: "number", min: 0, max: 100, step: 1, unit: "%", help: "% of device height" },
    { group: "Tray", key: "ventWalls", label: "Vented side walls", type: "boolean", help: "Hex vents, oriented to print without supports" },
    { group: "Tray", key: "ventFloor", label: "Vented floor", type: "boolean" },
    {
      group: "Tray",
      key: "rearStop",
      label: "Rear stop",
      type: "boolean",
    },
    {
      group: "Tray",
      key: "stopStyle",
      label: "Rear stop style",
      type: "select",
      options: [
        { value: "ears", label: "Corner ears (bridge, no supports)" },
        { value: "flat", label: "Flat upright stop" },
        { value: "ramp", label: "45° ramp (no supports when faceplate down)" },
      ],
      showIf: (p) => Boolean(p.rearStop),
    },
    { group: "Tray", key: "zipTies", label: "Zip-tie slots", type: "boolean" },
    {
      group: "Tray",
      key: "topLip",
      label: "Top lip",
      type: "boolean",
      help: "A shelf that sticks straight back from the faceplate over the top of the device. Prints without supports faceplate down.",
    },
    {
      group: "Tray",
      key: "topLipD",
      label: "Top lip depth",
      type: "number",
      min: 5,
      max: 100,
      step: 1,
      unit: "%",
      help: "% of device depth",
      showIf: (p) => Boolean(p.topLip),
    },
    { group: "Tray", key: "ventLip", label: "Vented top lip", type: "boolean", showIf: (p) => Boolean(p.topLip) },
  ],
  defaults: {
    w: 100,
    h: 30,
    d: 100,
    autoUnits: true,
    units: 1,
    mode: "pass",
    lip: 3,
    extra: [],
    gap: 20,
    align: "center",
    vAlign: "bottom",
    offsetX: 0,
    pass: "none",
    passSide: "auto",
    passSize: 12,
    passGap: 6,
    floor: 3,
    wall: 2.4,
    wallH: 60,
    ventWalls: true,
    ventFloor: true,
    rearStop: true,
    stopStyle: "ears",
    zipTies: true,
    topLip: false,
    topLipD: 30,
    ventLip: true,
  },
  build(ctx, p) {
    const { g, rack, s, orient } = ctx;
    const up = orient === "face" ? "y" : "z"; // build direction, in rack coordinates
    const warnings: string[] = [];
    const tol = s.tolerance;
    const t = s.panelThickness;
    const ft = num(p, "floor");
    const wall = num(p, "wall");
    const bezel = str(p, "mode") === "bezel";
    const lip = num(p, "lip");
    const rearStop = bool(p, "rearStop");
    const topLip = bool(p, "topLip");
    const topLipD = num(p, "topLipD");
    // the lip is as thick as the walls (at least 1.6 mm so it isn't flimsy)
    const lipT = topLip ? Math.max(wall, 1.6) : 0;

    // Devices left to right, with fit clearance added.
    const dims = deviceDims(p);
    const many = dims.length > 1;
    const devices = dims.map((d) => ({ dw: d.w + 2 * tol, dh: d.h + 2 * tol, dd: d.d + tol }));

    // ---- height ---------------------------------------------------------
    const needed = ft + Math.max(...devices.map((d) => d.dh)) + Math.max(3, lipT + 0.5);
    const units = bool(p, "autoUnits")
      ? Math.max(1, Math.ceil((needed + PANEL_GAP) / U))
      : num(p, "units");
    const H = panelHeight(units);
    if (needed > H)
      warnings.push(
        `${many ? "The tallest device" : "Device"} is too tall for ${units}U. Needs ${Math.ceil((needed + PANEL_GAP) / U)}U.`,
      );

    // ---- horizontal layout --------------------------------------------------
    // The trays (and the gap between them) are placed as one group.
    const W = rack.panelWidth;
    const inner = innerRange(rack, 0.5);
    const gap = many ? num(p, "gap") : 0;
    const groupW = groupWidth(dims, p, tol);
    const align = str(p, "align") as "left" | "center" | "right";

    const passType = str(p, "pass") as PassType;
    const passD = num(p, "passSize");
    const passGap = num(p, "passGap");
    const passW = passType === "keystone" ? KEYSTONE.holeW + 3 : passD;
    const sides = resolveSides(passType, str(p, "passSide"), align);
    const hasL = sides.includes("left");
    const hasR = sides.includes("right");
    const edge = EDGE; // keep clear of the rail itself

    let gx0: number;
    if (align === "left") gx0 = inner.x0 + edge + (hasL ? passW + passGap : 0);
    else if (align === "right") gx0 = inner.x1 - edge - (hasR ? passW + passGap : 0) - groupW;
    else gx0 = W / 2 - groupW / 2;
    gx0 += num(p, "offsetX");
    const gx1 = gx0 + groupW;

    if (gx0 < inner.x0 || gx1 > inner.x1)
      warnings.push(
        many
          ? `The ${dims.length} trays and their gaps (${groupW.toFixed(1)} mm wide) hit the rails. Max inside width is ${inner.width.toFixed(1)} mm.`
          : `Tray (${groupW.toFixed(1)} mm wide) hits the rails. Max inside width is ${inner.width.toFixed(1)} mm.`,
      );

    // ---- one bay per device: faceplate cutout + tray ------------------------
    const vAlign = str(p, "vAlign");
    const topMargin = 3;
    const faceCuts: Manifold[] = [];
    const keepouts: Manifold[] = [];
    const occupied: [number, number][] = [];
    const trayParts: Manifold[] = [];
    let flatStopH = 0;
    let earFallback = false;
    let lipClipped = false;
    let lipDepth = 0;
    // Side walls are built after the loop so neighbouring trays with no gap
    // between them can share one wall instead of standing two side by side.
    const shareWalls = many && gap <= 0;
    const walls: { x0: number; x1: number; top: number; len: number; ventEnd: number }[] = [];

    let tx0 = gx0;
    for (const { dw, dh, dd } of devices) {
      const trayW = dw + 2 * wall;
      const tx1 = tx0 + trayW;
      const cx = (tx0 + tx1) / 2;

      // vertical alignment: z of the tray floor's top surface
      const floorTop =
        vAlign === "center"
          ? Math.max(ft, (H - dh) / 2)
          : vAlign === "top"
            ? Math.max(ft, H - topMargin - dh)
            : ft;
      const lift = floorTop - ft;

      const c = bezel
        ? { x0: cx - dw / 2 + lip, x1: cx + dw / 2 - lip, z0: floorTop + lip, z1: Math.min(floorTop + dh - lip, H - 1.5) }
        : { x0: cx - dw / 2, x1: cx + dw / 2, z0: floorTop, z1: Math.min(floorTop + dh, H - 1.5) };
      faceCuts.push(g.boxFromTo([c.x0, -1, c.z0], [c.x1, t + 1, c.z1]));
      // A bezel lip stops the device behind the faceplate; a pass-through lets
      // it slide forward until its front is flush with the panel face.
      const devFront = bezel ? t : 0;
      const len = Math.max(devFront + dd, t + 1);
      keepouts.push(
        g.boxFromTo([cx - dw / 2, t - 0.01, floorTop], [cx + dw / 2, len + 0.01, floorTop + dh]),
      );
      occupied.push([tx0, tx1]);

      // Corner ears need side walls to bridge from; without them use a flat stop.
      const wallH = Math.min((num(p, "wallH") / 100) * dh, H - floorTop);
      const earLeg = Math.min(EAR.leg, dw * 0.25, wallH);
      let stopStyle = rearStop ? (str(p, "stopStyle") as StopStyle) : null;
      if (stopStyle === "ears" && earLeg < EAR.minLeg) {
        stopStyle = "flat";
        if (!earFallback) {
          earFallback = true;
          warnings.push(`Corner ears need side walls at least ${EAR.minLeg} mm tall, so a flat rear stop is used instead.`);
        }
      }
      const earT = Math.max(wall, EAR.minT);
      // how far the floor, risers and walls run past the device so they fuse with the stop
      const floorRun = stopStyle === "ears" ? earT : stopStyle ? 1 : 0;
      const wallRun = stopStyle === "ears" ? earT : stopStyle === "flat" ? wall : stopStyle ? 1 : 0;

      let floor = g.box([trayW, len + floorRun, ft], [tx0, 0, lift]);

      if (bool(p, "zipTies") && dd > 30) {
        const cuts: Manifold[] = [];
        for (const yy of [Math.max(t + 2, devFront + dd * 0.3), devFront + dd * 0.75]) {
          for (const xx of [tx0 + wall + 4, tx1 - wall - 4]) {
            cuts.push(g.slot(3, 2.5, ft * 3, "z", "y", [xx, yy, lift + ft / 2]));
          }
        }
        floor = g.sub(floor, cuts);
      }
      if (bool(p, "ventFloor")) {
        // keep clear of the walls and the zip-tie slots
        const m = bool(p, "zipTies") ? 8 : 3;
        const rect = { a0: tx0 + wall + m, a1: tx1 - wall - m, b0: t + 4, b1: len - 4 };
        floor = g.sub(floor, vents(g, "hex", rect, "z", lift + ft / 2, ft * 3, up));
      }
      trayParts.push(floor);

      if (lift > 0.5) {
        // Riser: ribs running front-to-back so the raised floor only bridges short spans.
        const span = 22;
        const n = Math.max(2, Math.ceil((trayW - wall) / span) + 1);
        for (let i = 0; i < n; i++) {
          const x = tx0 + ((trayW - wall) * i) / (n - 1);
          trayParts.push(g.box([wall, len + floorRun, lift + 0.01], [x, 0, 0]));
        }
      }

      if (wallH > 0.5) {
        // walls run into the rear stop so the pieces overlap instead of touching
        const top = floorTop + wallH;
        const wallLen = len + wallRun;
        const prev = walls[walls.length - 1];
        if (shareWalls && prev && Math.abs(prev.x1 - tx0) < 0.01) {
          // Touching the previous tray's right wall: fuse the two into one
          // double-thick wall, as tall and as long as the bigger of the two.
          prev.x1 = tx0 + wall;
          prev.top = Math.max(prev.top, top);
          prev.len = Math.max(prev.len, wallLen);
          prev.ventEnd = Math.max(prev.ventEnd, len - 4);
        } else {
          walls.push({ x0: tx0, x1: tx0 + wall, top, len: wallLen, ventEnd: len - 4 });
        }
        walls.push({ x0: tx1 - wall, x1: tx1, top, len: wallLen, ventEnd: len - 4 });
      }
      if (topLip) {
        // Shelf over the device, cantilevered straight back from the faceplate
        // (starting inside it so the two fuse). Faceplate down it grows
        // straight up off the panel, so it needs no supports.
        const lipZ = Math.min(floorTop + dh, H - lipT); // underside
        if (lipZ < floorTop + dh - 0.01) lipClipped = true;
        const lipLen = Math.max(devFront + (topLipD / 100) * dd, t + 1);
        lipDepth = Math.max(lipDepth, lipLen - t);
        let lipPart = g.box([trayW, lipLen, lipT], [tx0, 0, lipZ]);
        if (bool(p, "ventLip")) {
          const rect = { a0: tx0 + wall + 3, a1: tx1 - wall - 3, b0: t + 3, b1: lipLen - 3 };
          lipPart = g.sub(lipPart, vents(g, "hex", rect, "z", lipZ + lipT / 2, lipT * 3, up));
        }
        trayParts.push(lipPart);
      }
      if (stopStyle === "ears") {
        // A 45° triangle in each back corner, between the side wall and the floor.
        // Its flat front face stops the device; printed faceplate down it bridges
        // between the wall and floor edges, printed base down its slope is 45°.
        const a = wall + earLeg; // reach from the tray's outer edge
        const left: [number, number][] = [
          [tx0, lift],
          [tx0 + a, lift],
          [tx0 + a, floorTop],
          [tx0 + wall, floorTop + earLeg],
          [tx0, floorTop + earLeg],
        ];
        const right = left.map(([x, z]) => [tx0 + tx1 - x, z] as [number, number]).reverse();
        for (const pts of [left, right]) trayParts.push(profileY(g, pts, len, earT));
      } else if (stopStyle) {
        const stopH = Math.min(Math.max(8, dh * 0.3), H - floorTop);
        // leave a centre gap for cables
        const cableGap = Math.min(dw * 0.5, 40);
        const pieceW = (trayW - cableGap) / 2;
        const ramp = stopStyle === "ramp";
        for (const x of [tx0, cx + cableGap / 2]) {
          trayParts.push(
            ramp
              ? profileX(g, rampProfile(len, floorTop, stopH), x, pieceW)
              : g.box([pieceW, wall, floorTop + stopH], [x, len, 0]),
          );
        }
        if (!ramp) flatStopH = Math.max(flatStopH, stopH);
      }

      tx0 = tx1 + gap;
    }

    for (const { x0, x1, top, len, ventEnd } of walls) {
      const wt = x1 - x0;
      let w = g.box([wt, len, top], [x0, 0, 0]);
      if (bool(p, "ventWalls")) {
        const rect = { a0: t + 4, a1: ventEnd, b0: 2.5, b1: top - 2.5 };
        w = g.sub(w, vents(g, "hex", rect, "x", x0 + wt / 2, wt * 3, up));
      }
      trayParts.push(w);
    }

    if (lipClipped) {
      warnings.push("The top lip doesn't fit above the device at this panel height, so it sits lower and will pinch the device. Add a U or turn on Auto height.");
    }
    if (topLip && orient === "flat") {
      warnings.push(
        `Printed base down, the top lip is a ${lipDepth.toFixed(0)} mm overhang. Print faceplate down, or turn on supports.`,
      );
    }

    if (orient === "face" && flatStopH > 3) {
      warnings.push(
        `Printed faceplate down, the flat rear stop is a ${flatStopH.toFixed(0)} mm overhang. Turn on supports, or switch the stop to corner ears or a 45° ramp.`,
      );
    }

    // ---- side pass-throughs, outside the group ------------------------------
    for (const side of sides) {
      const px = side === "left" ? gx0 - passGap - passW / 2 : gx1 + passGap + passW / 2;
      if (px - passW / 2 < inner.x0 || px + passW / 2 > inner.x1) {
        warnings.push(
          `No room for the ${side} pass-through (needs ${(passW + passGap).toFixed(1)} mm beside the tray). Try another alignment or a smaller gap.`,
        );
        continue;
      }
      const pt = passThrough(g, passType, px, H, t, passD, warnings);
      faceCuts.push(...pt.cuts);
      keepouts.push(pt.body);
      occupied.push([px - passW / 2, px + passW / 2]);
    }

    const face = g.sub(faceplate(ctx, units), faceCuts);

    return {
      solid: g.union([face, ...trayParts]),
      joins: [{ y: t, z: H / 2 - 5 }],
      preferredSeam: preferredSeam(W / 2, occupied, inner),
      keepout: g.union(keepouts),
      warnings,
    };
  },
};

function resolveSides(type: PassType, side: string, align: string): Side[] {
  if (type === "none") return [];
  if (side === "both") return ["left", "right"];
  if (side === "left" || side === "right") return [side];
  return [align === "right" ? "left" : "right"];
}

/** Faceplate cutters + rear keepout for one side pass-through centred at x. */
function passThrough(
  g: Geo,
  type: PassType,
  x: number,
  H: number,
  t: number,
  d: number,
  warnings: string[],
): { cuts: Manifold[]; body: Manifold } {
  if (type === "keystone") {
    const k = keystoneCut(g, x, H / 2, t);
    if (k.recessH > H - 2) warnings.push("Keystone pass-through needs at least 1U of panel height.");
    return { cuts: k.cuts, body: k.body };
  }
  const maxD = H - 4;
  if (d > maxD) warnings.push(`Cable hole is limited to ${maxD.toFixed(1)} mm at this panel height.`);
  const r = Math.min(d, maxD) / 2;
  const zc = H / 2;
  const cuts: Manifold[] = [g.cyl(r, t * 3, "y", [x, t / 2, zc], 48)];
  if (type === "notch") {
    // open slot from the bottom edge up to the round end
    cuts.push(g.boxFromTo([x - r, -1, -1], [x + r, t + 1, zc]));
  }
  const body = g.boxFromTo([x - r, t - 0.01, type === "notch" ? 0 : zc - r], [x + r, t + 30, zc + r]);
  return { cuts, body };
}

/**
 * Pick a split seam that avoids the tray and pass-throughs. If the panel
 * centre lands inside an occupied span, move to the nearest free edge.
 */
function preferredSeam(
  centre: number,
  occupied: [number, number][],
  inner: { x0: number; x1: number },
) {
  const margin = 9; // half a bolt tab + a little
  const spans = occupied
    .map(([a, b]) => [a - margin, b + margin] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  // merge overlapping spans
  const merged: [number, number][] = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
    else merged.push([...sp]);
  }
  const hit = merged.find(([a, b]) => centre >= a && centre <= b);
  if (!hit) return centre;
  const ok = (x: number) => x > inner.x0 + margin && x < inner.x1 - margin;
  const [left, right] = hit;
  if (ok(left) && ok(right)) return Math.abs(left - centre) <= Math.abs(right - centre) ? left : right;
  if (ok(left)) return left;
  if (ok(right)) return right;
  return centre;
}
