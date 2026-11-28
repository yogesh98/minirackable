import type { Manifold, ManifoldToplevel } from "manifold-3d";
import { Geo } from "./geo";
import { partById, type GlobalSettings, type Orientation, type ParamValues } from "./parts";
import { splitSolid } from "./parts/common";
import { RACKS } from "./rack";
import type { MeshData } from "./stl";

export interface OutputPiece {
  name: string;
  /** Mesh in rack orientation (for preview). */
  preview: MeshData;
  /** Mesh rotated to print orientation, resting on z=0 at the origin. */
  print: MeshData;
  /** Print-orientation size [x, y, z]. */
  size: [number, number, number];
  fitsBed: boolean;
  volume: number;
  manifold: boolean;
}

export interface GenerateResult {
  pieces: OutputPiece[];
  warnings: string[];
  /** Rack-orientation bounding size of the whole part. */
  size: [number, number, number];
  /** Orientation the print meshes are in. */
  orientation: Orientation;
}

export const ORIENTATION_LABEL: Record<Orientation, string> = {
  face: "Faceplate down",
  flat: "Base down",
};

/** Rotation that takes rack coordinates to print coordinates. */
const PRINT_ROTATION: Record<Orientation, [number, number, number]> = {
  face: [90, 0, 0], // front face (Y=0) onto the bed, depth goes up
  flat: [0, 0, 0], // floor (Z=0) onto the bed
};

function toMeshData(m: Manifold): MeshData {
  const mesh = m.getMesh();
  const n = mesh.numProp;
  const count = mesh.vertProperties.length / n;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = mesh.vertProperties[i * n];
    positions[i * 3 + 1] = mesh.vertProperties[i * n + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * n + 2];
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}

function fits(size: [number, number, number], s: GlobalSettings) {
  const [x, y, z] = size;
  if (z > s.bedZ) return false;
  return (x <= s.bedX && y <= s.bedY) || (y <= s.bedX && x <= s.bedY);
}

export function generate(
  wasm: ManifoldToplevel,
  partId: string,
  params: ParamValues,
  settings: GlobalSettings,
): GenerateResult {
  const g = new Geo(wasm);
  try {
    const part = partById(partId);
    const allowed = part.orientations ?? ["face", "flat"];
    const pref = settings.orientation;
    const order: Orientation[] =
      pref === "auto" ? allowed : allowed.includes(pref) ? [pref] : [allowed[0]];

    let result: GenerateResult | null = null;
    for (const orient of order) {
      result = build(g, partId, params, settings, orient);
      if (result.pieces.every((p) => p.fitsBed)) break;
    }
    const r = result!;
    if (pref === "auto" && r.orientation !== order[0]) {
      r.warnings.unshift(
        `${ORIENTATION_LABEL[order[0]]} is too tall for your printer, so this prints ${ORIENTATION_LABEL[r.orientation].toLowerCase()}.`,
      );
    }
    if (pref !== "auto" && !allowed.includes(pref)) {
      r.warnings.unshift(`${part.name} always prints ${ORIENTATION_LABEL[allowed[0]].toLowerCase()}.`);
    }
    if (r.pieces.some((p) => !p.fitsBed)) {
      r.warnings.push(
        settings.split
          ? "A half is still larger than your print bed."
          : "Part is larger than your print bed. Turn on Split to print it in two halves.",
      );
    }
    return r;
  } finally {
    g.dispose();
  }
}

function build(
  g: Geo,
  partId: string,
  params: ParamValues,
  settings: GlobalSettings,
  orient: Orientation,
): GenerateResult {
  const part = partById(partId);
  const rack = RACKS[settings.rack];
  const res = part.build({ g, rack, s: settings, orient }, { ...part.defaults, ...params });
  const warnings = [...res.warnings];

  const bb = res.solid.boundingBox();
  const size: [number, number, number] = [
    bb.max[0] - bb.min[0],
    bb.max[1] - bb.min[1],
    bb.max[2] - bb.min[2],
  ];

  let solids: { name: string; m: Manifold; explode: number }[];
  if (settings.split) {
    const seam = (res.preferredSeam ?? rack.panelWidth / 2) + settings.splitOffset;
    const split = splitSolid(g, res.solid, seam, res.joins, res.keepout);
    warnings.push(...split.warnings);
    const [l, r] = split.halves;
    solids = [
      { name: `${part.id}-left`, m: l, explode: -4 },
      { name: `${part.id}-right`, m: r, explode: 4 },
    ];
  } else {
    solids = [{ name: part.id, m: res.solid, explode: 0 }];
  }

  const pieces = solids.map(({ name, m, explode }) => {
    const preview = toMeshData(explode ? g.move(m, [explode, 0, 0]) : m);
    const rotated = g.rot(m, PRINT_ROTATION[orient]);
    const rb = rotated.boundingBox();
    const placed = g.move(rotated, [-rb.min[0], -rb.min[1], -rb.min[2]]);
    const psize: [number, number, number] = [
      rb.max[0] - rb.min[0],
      rb.max[1] - rb.min[1],
      rb.max[2] - rb.min[2],
    ];
    return {
      name,
      preview,
      print: toMeshData(placed),
      size: psize,
      fitsBed: fits(psize, settings),
      volume: m.volume(),
      manifold: m.status() === "NoError" && m.genus() >= 0,
    };
  });

  return { pieces, warnings, size, orientation: orient };
}
