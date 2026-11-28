import { blankPanel } from "./blank";
import { deviceMount } from "./device";
import { keystonePanel } from "./keystone";
import { shelf } from "./shelf";
import type { GlobalSettings, PartDef } from "./types";

export const PARTS: PartDef[] = [shelf, deviceMount, keystonePanel, blankPanel];

export const partById = (id: string) => PARTS.find((p) => p.id === id) ?? PARTS[0];

export const DEFAULT_SETTINGS: GlobalSettings = {
  rack: "10in",
  panelThickness: 4,
  holeDiameter: 6.5,
  holeSlot: 2,
  holePattern: "all",
  tolerance: 0.4,
  bedX: 256,
  bedY: 256,
  bedZ: 256,
  orientation: "auto",
  split: false,
  splitOffset: 0,
};

export * from "./types";
