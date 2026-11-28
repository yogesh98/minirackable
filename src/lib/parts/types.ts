import type { Manifold } from "manifold-3d";
import type { Geo } from "../geo";
import type { RackId, RackSpec } from "../rack";

interface ParamBase {
  key: string;
  label: string;
  help?: string;
  /** Heading the field is listed under in the UI. */
  group?: string;
  /** Hide the field unless this returns true for the current values. */
  showIf?: (p: ParamValues) => boolean;
}

interface NumberSpec {
  type: "number";
  min: number;
  max: number;
  step: number;
  unit?: string;
}

/** One entry of a list param: a set of numeric fields. */
export type ListItem = Record<string, number>;

export type ParamDef = ParamBase &
  (
    | NumberSpec
    | { type: "boolean" }
    | {
        type: "select";
        options: { value: string; label: string }[];
      }
    | {
        /** A list the user can add entries to and remove them from. */
        type: "list";
        fields: (ParamBase & NumberSpec)[];
        itemLabel: (index: number) => string;
        addLabel: string;
        /**
         * The entry "add" would append, or null when another one can't be
         * added, plus a short note shown under the button.
         */
        next: (p: ParamValues, s: GlobalSettings) => { item: ListItem | null; note: string };
      }
  );

export type ParamValue = number | boolean | string | ListItem[];
export type ParamValues = Record<string, ParamValue>;

export type VentStyle = "none" | "slots" | "hex";

/** "face" = faceplate down on the bed, "flat" = base (floor) down. */
export type Orientation = "face" | "flat";

export interface GlobalSettings {
  rack: RackId;
  /** Faceplate thickness. */
  panelThickness: number;
  /** Rail hole diameter (M6 clearance ≈ 6.5). */
  holeDiameter: number;
  /** Extra horizontal slot length on rail holes, 0 = round. */
  holeSlot: number;
  holePattern: "all" | "outer";
  /** Clearance added around devices/cutouts. */
  tolerance: number;
  bedX: number;
  bedY: number;
  bedZ: number;
  /** Print orientation; "auto" prefers faceplate-down unless it won't fit. */
  orientation: "auto" | Orientation;
  /** Split the part in two at the seam so it fits a smaller bed. */
  split: boolean;
  /** Seam offset from panel centre (mm). */
  splitOffset: number;
}

/** A spot where bolt-together tabs are added when the part is split. */
export interface JoinPoint {
  /** Min Y of the tab block. */
  y: number;
  /** Min Z of the tab block. */
  z: number;
  /** Tab height (default 10). */
  h?: number;
}

export interface BuildContext {
  g: Geo;
  rack: RackSpec;
  s: GlobalSettings;
  /** Resolved print orientation for this build. */
  orient: Orientation;
}

export interface BuildResult {
  solid: Manifold;
  joins: JoinPoint[];
  /** Space that join tabs must not intrude into (device bay, jack bodies…). */
  keepout?: Manifold;
  /** Absolute X where a split seam works best (default: panel centre). */
  preferredSeam?: number;
  warnings: string[];
}

export interface PartDef {
  id: string;
  name: string;
  description: string;
  params: ParamDef[];
  defaults: ParamValues;
  /** Orientations this part can print in, best first (default: face, flat). */
  orientations?: Orientation[];
  build(ctx: BuildContext, p: ParamValues): BuildResult;
}

export const num = (p: ParamValues, k: string) => Number(p[k]);
export const bool = (p: ParamValues, k: string) => Boolean(p[k]);
export const str = (p: ParamValues, k: string) => String(p[k]);
export const list = (p: ParamValues, k: string): ListItem[] => {
  const v = p[k];
  return Array.isArray(v) ? v.filter((it) => it && typeof it === "object") : [];
};
