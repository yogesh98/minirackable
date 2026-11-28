/**
 * Rack standards. All dimensions in millimetres.
 *
 * Coordinate system used by every part generator:
 *   X = width  (left → right, 0 at the left edge of the panel)
 *   Y = depth  (0 at the front face, +Y goes into the rack)
 *   Z = height (0 at the bottom edge of the panel)
 */

export const U = 44.45; // 1.75"

/** Hole centres within one U, measured from the bottom of that U (EIA-310). */
export const U_HOLE_OFFSETS = [6.35, 22.225, 38.1];

/** Panels are made slightly shorter than nU so stacked panels don't bind. */
export const PANEL_GAP = 0.8;

export type RackId = "10in" | "19in";

export interface RackSpec {
  id: RackId;
  name: string;
  /** Overall faceplate width including ears. */
  panelWidth: number;
  /** Clear width between the rails — anything behind the faceplate must fit here. */
  innerWidth: number;
  /** Horizontal centre-to-centre distance of the rail holes. */
  holeSpacing: number;
}

export const RACKS: Record<RackId, RackSpec> = {
  "10in": {
    id: "10in",
    name: '10" mini rack',
    panelWidth: 254,
    innerWidth: 222.25,
    holeSpacing: 236.525,
  },
  "19in": {
    id: "19in",
    name: '19" rack',
    panelWidth: 482.6,
    innerWidth: 450.85,
    holeSpacing: 465.1,
  },
};

export function panelHeight(units: number) {
  return units * U - PANEL_GAP;
}

/** Z positions (relative to panel bottom) of rail holes for an n-U panel. */
export function holeZs(units: number, pattern: "all" | "outer") {
  const zs: number[] = [];
  for (let u = 0; u < units; u++) {
    U_HOLE_OFFSETS.forEach((o, i) => {
      if (pattern === "outer" && i === 1) return;
      zs.push(u * U + o - PANEL_GAP / 2);
    });
  }
  return zs;
}

/** X positions of the left and right rail-hole centres. */
export function holeXs(rack: RackSpec) {
  const m = (rack.panelWidth - rack.holeSpacing) / 2;
  return [m, rack.panelWidth - m];
}

/** X range that is clear between the rails (with clearance on each side). */
export function innerRange(rack: RackSpec, clearance = 1) {
  const m = (rack.panelWidth - rack.innerWidth) / 2 + clearance;
  return { x0: m, x1: rack.panelWidth - m, width: rack.panelWidth - 2 * m };
}
