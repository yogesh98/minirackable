import type { Manifold } from "manifold-3d";
import type { Geo } from "../geo";
import { holeXs, holeZs, panelHeight } from "../rack";
import type { BuildContext, JoinPoint, VentStyle } from "./types";

/** Flat faceplate with rail holes, front face at Y=0. */
export function faceplate(ctx: BuildContext, units: number): Manifold {
  const { g, rack, s } = ctx;
  const W = rack.panelWidth;
  const H = panelHeight(units);
  const t = s.panelThickness;
  const plate = g.box([W, t, H]);
  const holes: Manifold[] = [];
  for (const x of holeXs(rack)) {
    for (const z of holeZs(units, s.holePattern)) {
      holes.push(railHole(g, s.holeDiameter, s.holeSlot, t, x, z));
    }
  }
  return g.sub(plate, holes);
}

function railHole(
  g: Geo,
  d: number,
  slot: number,
  t: number,
  x: number,
  z: number,
) {
  if (slot <= 0.01) return g.cyl(d / 2, t * 3, "y", [x, t / 2, z], 32);
  return g.slot(d, slot, t * 3, "y", "x", [x, t / 2, z]);
}

export interface Rect2 {
  a0: number;
  a1: number;
  b0: number;
  b1: number;
}

export type Axis = "x" | "y" | "z";

/**
 * Ventilation cutters filling a rectangle. `axis` is the direction the holes
 * go through; the rectangle is in the other two axes, listed in xyz order
 * (a, b) = XZ for "y", XY for "z", YZ for "x". `center` is the coordinate on
 * `axis` the holes are centred on.
 *
 * `up` is the build direction in the chosen print orientation. Hexagons are
 * turned so a vertex points along it, which makes every hole self-supporting
 * (60° overhangs) no matter how the part lies on the bed.
 */
export function vents(
  g: Geo,
  style: VentStyle,
  r: Rect2,
  axis: Axis,
  center: number,
  depth: number,
  up: Axis = "z",
): Manifold[] {
  if (style === "none") return [];
  const out: Manifold[] = [];
  const wA = r.a1 - r.a0;
  const wB = r.b1 - r.b0;
  if (wA < 8 || wB < 8) return out;

  const place = (a: number, b: number): [number, number, number] =>
    axis === "y" ? [a, center, b] : axis === "z" ? [a, b, center] : [center, a, b];

  if (style === "slots" && axis !== "x") {
    const sw = 3.2; // slot width
    const pitch = 7;
    const n = Math.floor((wB - sw) / pitch) + 1;
    const used = (n - 1) * pitch;
    const len = wA - sw;
    for (let i = 0; i < n; i++) {
      const b = r.b0 + (wB - used) / 2 + i * pitch;
      out.push(g.slot(sw, len, depth, axis, "x", place((r.a0 + r.a1) / 2, b)));
    }
    return out;
  }

  // Honeycomb. A vertex points along `up`, so rows stack along `up`.
  const hr = 3.6; // circumradius
  const web = 3; // wall between neighbouring holes
  const across = Math.sqrt(3) * hr + web; // pitch perpendicular to up
  const along = across * (Math.sqrt(3) / 2); // row pitch along up
  // Which rectangle axis is "up"? (if up is the hole axis, any works)
  const axesAB: [Axis, Axis] = axis === "y" ? ["x", "z"] : axis === "z" ? ["x", "y"] : ["y", "z"];
  const upIsA = up === axesAB[0];
  const [lenAcross, lenAlong] = upIsA ? [wB, wA] : [wA, wB];
  const nAcross = Math.floor((lenAcross - 2 * hr) / across) + 1;
  const nAlong = Math.floor((lenAlong - 2 * hr) / along) + 1;
  if (nAcross < 1 || nAlong < 1) return out;
  const offAcross = (lenAcross - (nAcross - 1) * across) / 2;
  const offAlong = (lenAlong - (nAlong - 1) * along) / 2;

  const proto = hexPrism(g, hr, depth, axis, up === axis ? axesAB[1] : up);
  for (let j = 0; j < nAlong; j++) {
    const shift = j % 2 ? across / 2 : 0;
    for (let i = 0; i < nAcross; i++) {
      const u = offAcross + i * across + shift;
      if (u + hr > lenAcross) continue;
      const v = offAlong + j * along;
      const [a, b] = upIsA ? [r.a0 + v, r.b0 + u] : [r.a0 + u, r.b0 + v];
      out.push(g.move(proto, place(a, b)));
    }
  }
  return out;
}

/** Hexagonal prism centred on the origin, through `axis`, with a vertex along `vertex`. */
export function hexPrism(g: Geo, r: number, depth: number, axis: Axis, vertex: Axis): Manifold {
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const t = (i * Math.PI) / 3;
    pts.push([-r * Math.sin(t), r * Math.cos(t)]); // CCW, vertex on local +Y
  }
  // centred extrusion along local Z
  let m = g.move(g.extrude(g.polygon(pts), depth), [0, 0, -depth / 2]);
  if (axis === "z") {
    if (vertex === "x") m = g.rot(m, [0, 0, 90]);
  } else if (axis === "y") {
    if (vertex === "x") m = g.rot(m, [0, 0, 90]);
    m = g.rot(m, [-90, 0, 0]); // local Z -> Y, local Y -> Z
  } else {
    m = g.rot(m, [0, 90, 0]); // local Z -> X, Y stays
    if (vertex === "z") m = g.rot(m, [90, 0, 0]); // Y -> Z
  }
  return m;
}

/**
 * 45° ramp profile (in YZ) from a foot at (y0, z0) rising to (y0+h, z0+h),
 * filled down to z=0. Below z0 it reaches back `overlap` mm so it fuses with
 * the floor/walls it meets instead of just touching them.
 */
export function rampProfile(y0: number, z0: number, h: number, overlap = 1): [number, number][] {
  return [
    [y0 - overlap, 0],
    [y0 + h, 0],
    [y0 + h, z0 + h],
    [y0, z0],
    // dip back into the floor rather than lying flush on its top surface
    [y0 - overlap, Math.max(0, z0 - overlap)],
  ];
}

/** Triangular gusset in the YZ plane, extruded along X. */
export function gusset(
  g: Geo,
  x: number,
  thickness: number,
  y0: number,
  z0: number,
  size: number,
): Manifold {
  const tri = g.polygon([
    [0, 0],
    [size, 0],
    [0, size],
  ]);
  // polygon (x,y) = (Y,Z), extruded along Z = X.  (x,y,z) -> (z,x,y)
  const m = g.rot(g.extrude(tri, thickness), [90, 0, 90]);
  return g.move(m, [x, y0, z0]);
}

/** Extrude a YZ-profile polygon along X from x to x+thickness. */
export function profileX(
  g: Geo,
  pts: [number, number][],
  x: number,
  thickness: number,
): Manifold {
  return g.move(g.rot(g.extrude(g.polygon(pts), thickness), [90, 0, 90]), [
    x,
    0,
    0,
  ]);
}

/** XZ polygon extruded along Y, from y0 to y0 + thickness. */
export function profileY(g: Geo, pts: [number, number][], y0: number, thickness: number): Manifold {
  // rotating +90° about X maps the sketch's Y onto Z and the extrusion onto -Y
  return g.move(g.rot(g.extrude(g.polygon(pts), thickness), [90, 0, 0]), [0, y0 + thickness, 0]);
}

const TAB = { halfW: 7, d: 10, h: 10, bolt: 3.4, nut: 6.4 };

/**
 * Split the solid at seamX into [left, right]. Bolt tabs are added at each
 * join point first so the halves can be screwed back together (M3).
 */
export function splitSolid(
  g: Geo,
  solid: Manifold,
  seamX: number,
  joins: JoinPoint[],
  keepout?: Manifold,
): { halves: [Manifold, Manifold]; warnings: string[] } {
  const warnings: string[] = [];
  const tabs = joins.map((j) =>
    g.box([TAB.halfW * 2, TAB.d, j.h ?? TAB.h], [seamX - TAB.halfW, j.y, j.z]),
  );
  const holes = joins.flatMap((j) => {
    const cy = j.y + TAB.d / 2;
    const cz = j.z + (j.h ?? TAB.h) / 2;
    const bolt = g.cyl(TAB.bolt / 2, TAB.halfW * 2 + 2, "x", [seamX, cy, cz]);
    // hex nut trap on the right tab
    let nut = g.cyl(TAB.nut / 2 / Math.cos(Math.PI / 6), 3, "x", [0, 0, 0], 6);
    nut = g.rot(nut, [30, 0, 0]);
    nut = g.move(nut, [seamX + TAB.halfW - 1.4, cy, cz]);
    return [bolt, nut];
  });
  let joined = g.sub(g.union([solid, ...tabs]), holes);
  if (keepout) {
    const clash = tabs.some((t) => g.intersect(t, keepout).volume() > 1);
    if (clash)
      warnings.push(
        "Split seam runs through a device bay or jack. Bolt tabs were trimmed, so adjust Split offset to move the seam.",
      );
    joined = g.sub(joined, [keepout]);
  }
  const [right, left] = joined.splitByPlane([1, 0, 0], seamX);
  g.track(right);
  g.track(left);
  return { halves: [left, right], warnings };
}

/**
 * Keystone cutout for a thin panel. The jack's fixed hook and spring latch
 * clip onto the bottom and top edges of the opening, so it is 19.2 mm tall;
 * the jack's 14.5 x 16 mm face is smaller than the opening it latches into.
 * `clip` is the lip thickness the jack's ~1.65 mm grooves are made for.
 */
export const KEYSTONE = { holeW: 14.9, holeH: 19.2, clip: 1.6 };

/** Rear recess that clears the jack body and latch shoulders behind the lip. */
export function keystoneRecess(holeW = KEYSTONE.holeW, holeH = KEYSTONE.holeH) {
  return { recessW: holeW + 3, recessH: holeH + 4.6 };
}

/**
 * Cutters for one keystone jack centred at (x, z) in a faceplate of thickness
 * t: the through-opening plus a rear recess that thins the panel to `clip`.
 * `body` is the space the jack occupies behind the panel (for keepouts).
 */
export function keystoneCut(
  g: Geo,
  x: number,
  z: number,
  t: number,
  opts: { holeW?: number; holeH?: number; clip?: number } = {},
) {
  const hw = opts.holeW ?? KEYSTONE.holeW;
  const hh = opts.holeH ?? KEYSTONE.holeH;
  const clip = Math.min(opts.clip ?? KEYSTONE.clip, t);
  const { recessW, recessH } = keystoneRecess(hw, hh);
  const cuts = [g.boxFromTo([x - hw / 2, -1, z - hh / 2], [x + hw / 2, t + 1, z + hh / 2])];
  if (t - clip > 0.05) {
    cuts.push(
      g.boxFromTo([x - recessW / 2, clip, z - recessH / 2], [x + recessW / 2, t + 1, z + recessH / 2]),
    );
  }
  const body = g.boxFromTo(
    [x - recessW / 2, clip, z - recessH / 2],
    [x + recessW / 2, t + 40, z + recessH / 2],
  );
  return { cuts, body, recessW, recessH };
}
