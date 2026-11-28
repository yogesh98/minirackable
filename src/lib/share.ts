import { DEFAULT_SETTINGS, partById, PARTS, type GlobalSettings, type ParamValues } from "./parts";

export interface DesignState {
  partId: string;
  params: Record<string, ParamValues>;
  settings: GlobalSettings;
}

export function defaultState(): DesignState {
  return {
    partId: PARTS[0].id,
    params: Object.fromEntries(PARTS.map((p) => [p.id, { ...p.defaults }])),
    settings: { ...DEFAULT_SETTINGS },
  };
}

function diff<T extends Record<string, unknown>>(v: T, base: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(v) as (keyof T)[]) if (v[k] !== base[k]) out[k] = v[k];
  return out;
}

const b64 = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const unb64 = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
  );

/** Encode the current part (only values that differ from defaults) into a URL hash. */
export function encodeState(s: DesignState): string {
  const part = partById(s.partId);
  const payload = {
    p: s.partId,
    v: diff(s.params[s.partId] ?? {}, part.defaults),
    s: diff(s.settings as unknown as Record<string, unknown>, DEFAULT_SETTINGS as unknown as Record<string, unknown>),
  };
  return b64(JSON.stringify(payload));
}

/**
 * Decode a share link. The shared part and settings are applied on top of
 * `base` (e.g. your saved settings) so your other parts are left alone.
 */
export function decodeState(hash: string, base: DesignState = defaultState()): DesignState | null {
  try {
    const raw = hash.replace(/^#/, "").replace(/^d=/, "");
    if (!raw) return null;
    const { p, v, s } = JSON.parse(unb64(raw));
    const st: DesignState = {
      ...base,
      params: { ...base.params },
      settings: { ...DEFAULT_SETTINGS },
    };
    const part = partById(p);
    st.partId = part.id;
    st.params[part.id] = { ...part.defaults, ...v };
    st.settings = { ...st.settings, ...s };
    return st;
  } catch {
    return null;
  }
}

// ---- local persistence ------------------------------------------------------

const STORAGE_KEY = "minirackable:design:v1";

/** Save the full design (every part's params) to localStorage. */
export function saveLocal(state: DesignState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or disabled */
  }
}

/**
 * Load the saved design. Saved values are merged over current defaults, so
 * params added in newer versions get their defaults and removed ones are dropped.
 */
export function loadLocal(): DesignState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<DesignState>;
    const st = defaultState();
    st.partId = partById(String(saved.partId ?? st.partId)).id;
    for (const part of PARTS) {
      const sp = saved.params?.[part.id] ?? {};
      st.params[part.id] = {
        ...part.defaults,
        ...Object.fromEntries(Object.entries(sp).filter(([k]) => k in part.defaults)),
      };
    }
    const ss = (saved.settings ?? {}) as Record<string, unknown>;
    st.settings = {
      ...DEFAULT_SETTINGS,
      ...Object.fromEntries(Object.entries(ss).filter(([k]) => k in DEFAULT_SETTINGS)),
    };
    return st;
  } catch {
    return null;
  }
}

export function clearLocal() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
