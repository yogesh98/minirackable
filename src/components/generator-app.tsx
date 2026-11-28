"use client";

import {
  AlertTriangle,
  Box,
  Check,
  Download,
  Link2,
  Loader2,
  Moon,
  Printer,
  RotateCcw,
  Sun,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ListField, ParamField } from "@/components/param-field";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { generate, ORIENTATION_LABEL, type GenerateResult } from "@/lib/generate";
import { loadManifold } from "@/lib/manifold-loader";
import { list, partById, PARTS, type GlobalSettings, type ParamDef, type ParamValue } from "@/lib/parts";
import { RACKS } from "@/lib/rack";
import {
  clearLocal,
  decodeState,
  defaultState,
  encodeState,
  loadLocal,
  saveLocal,
  type DesignState,
} from "@/lib/share";
import { toBinaryStl } from "@/lib/stl";
import { setTheme, useTheme } from "@/lib/theme";

const Viewer = dynamic(() => import("@/components/viewer"), {
  ssr: false,
  loading: () => <ViewerPlaceholder label="Loading viewer…" />,
});

const RACK_SETTINGS: ParamDef[] = [
  {
    key: "rack",
    label: "Rack standard",
    type: "select",
    options: Object.values(RACKS).map((r) => ({ value: r.id, label: r.name })),
  },
  { key: "panelThickness", label: "Faceplate thickness", type: "number", min: 2, max: 8, step: 0.2, unit: "mm" },
  { key: "holeDiameter", label: "Rail hole Ø", type: "number", min: 3, max: 9, step: 0.1, unit: "mm", help: "6.5 for M6, 5.5 for M5" },
  { key: "holeSlot", label: "Hole slot length", type: "number", min: 0, max: 8, step: 0.5, unit: "mm", help: "Horizontal slack for alignment" },
  {
    key: "holePattern",
    label: "Holes per U",
    type: "select",
    options: [
      { value: "all", label: "All 3 holes" },
      { value: "outer", label: "Outer 2 holes" },
    ],
  },
  { key: "tolerance", label: "Fit tolerance", type: "number", min: 0, max: 2, step: 0.05, unit: "mm", help: "Clearance added around devices" },
];

const PRINT_SETTINGS: ParamDef[] = [
  {
    key: "orientation",
    label: "Print orientation",
    type: "select",
    options: [
      { value: "auto", label: "Auto (faceplate down if it fits)" },
      { value: "face", label: "Faceplate down" },
      { value: "flat", label: "Base down" },
    ],
    help: "Faceplate down gives a clean front face, round rail holes and accurate panel dimensions. Ramps and vents adapt so nothing needs supports.",
  },
  { key: "bedX", label: "Bed X", type: "number", min: 100, max: 500, step: 1, unit: "mm" },
  { key: "bedY", label: "Bed Y", type: "number", min: 100, max: 500, step: 1, unit: "mm" },
  { key: "bedZ", label: "Max height", type: "number", min: 100, max: 500, step: 1, unit: "mm" },
  { key: "split", label: "Split into two halves", type: "boolean", help: "Bolt-together halves (M3 + nut) for small beds" },
  { key: "splitOffset", label: "Split offset", type: "number", min: -100, max: 100, step: 1, unit: "mm", help: "Move the seam away from cutouts" },
];

type Panel = "part" | "rack" | "printer";

export default function GeneratorApp() {
  const [state, setState] = useState<DesignState>(defaultState);
  const [hydrated, setHydrated] = useState(false);
  const [wasm, setWasm] = useState<Awaited<ReturnType<typeof loadManifold>> | null>(null);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"rack" | "print">("rack");
  const [showRails, setShowRails] = useState(true);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>("part");
  const theme = useTheme();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load the design once on mount.
  useEffect(() => {
    // A share link wins; otherwise restore what was saved in this browser.
    const saved = loadLocal() ?? defaultState();
    const initial = decodeState(window.location.hash, saved) ?? saved;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(initial);
    setHydrated(true);
    loadManifold().then(setWasm, (e) => setError(`Failed to load geometry engine: ${e}`));
  }, []);

  const part = partById(state.partId);
  const stored = state.params[part.id];
  const params = useMemo(() => ({ ...part.defaults, ...stored }), [part, stored]);

  // Regenerate (debounced) whenever inputs change.
  useEffect(() => {
    if (!wasm) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setBusy(true);
      try {
        setResult(generate(wasm, part.id, params, state.settings));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    }, 80);
  }, [wasm, part.id, params, state.settings]);

  // Keep the URL in sync so any design can be shared/bookmarked.
  useEffect(() => {
    if (!hydrated) return;
    history.replaceState(null, "", `#d=${encodeState(state)}`);
    saveLocal(state);
  }, [state, hydrated]);

  const resetPart = () => {
    setState((s) => ({ ...s, params: { ...s.params, [s.partId]: { ...partById(s.partId).defaults } } }));
    toast.success(`${partById(state.partId).name} reset to defaults`);
  };
  const resetAll = () => {
    clearLocal();
    setState((s) => ({ ...defaultState(), partId: s.partId }));
    toast.success("All settings reset to defaults");
  };

  const setParam = (k: string, v: ParamValue) =>
    setState((s) => ({
      ...s,
      params: { ...s.params, [s.partId]: { ...s.params[s.partId], [k]: v } },
    }));
  const setSetting = (k: string, v: ParamValue) =>
    setState((s) => ({ ...s, settings: { ...s.settings, [k]: v } as GlobalSettings }));

  const units = useMemo(() => {
    if (!result) return null;
    return Math.round((result.size[2] + 0.8) / 44.45);
  }, [result]);

  const download = () => {
    if (!result) return;
    for (const p of result.pieces) {
      const blob = new Blob([toBinaryStl(p.print, p.name)], { type: "model/stl" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `minirackable-${p.name}-${state.settings.rack}.stl`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    toast.success(result.pieces.length > 1 ? `Downloaded ${result.pieces.length} STL files` : "STL downloaded");
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Share link copied to clipboard");
    } catch {
      toast.error("Couldn't copy the link. Copy it from the address bar instead.");
    }
  };

  const rack = RACKS[state.settings.rack];
  const dark = theme === "dark";

  // Visible part fields, split into their headed groups.
  const groups: { title?: string; defs: ParamDef[] }[] = [];
  for (const def of part.params) {
    if (def.showIf && !def.showIf(params)) continue;
    const last = groups[groups.length - 1];
    if (last && last.title === def.group) last.defs.push(def);
    else groups.push({ title: def.group, defs: [def] });
  }

  const partTabs = (
    <Tabs
      className="part-tabs"
      value={state.partId}
      onValueChange={(v) => setState((s) => ({ ...s, partId: String(v) }))}
    >
      <TabsList aria-label="Part type">
        {PARTS.map((p) => (
          <TabsTrigger key={p.id} value={p.id}>
            {p.name}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );

  const notices = [...(result?.warnings ?? []), ...(result && error ? [error] : [])];

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-11 shrink-0 items-center gap-4 border-b px-4">
        <div className="flex shrink-0 items-center gap-2">
          <Mark />
          <span className="wordmark">
            minirackable<span className="wordmark-period">.</span>
          </span>
        </div>
        <div className="hidden min-w-0 md:block">{partTabs}</div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setTheme(dark ? "light" : "dark")}
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
            title={dark ? "Light theme" : "Dark theme"}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
          <Button variant="outline" size="sm" onClick={share} aria-label="Copy share link">
            <Link2 /> <span className="hidden sm:inline">Share</span>
          </Button>
          <Button size="sm" onClick={download} disabled={!result || busy}>
            <Download /> Download<span className="hidden sm:inline"> STL{result && result.pieces.length > 1 ? "s" : ""}</span>
          </Button>
        </div>
      </header>
      <div className="shrink-0 overflow-x-auto border-b px-4 py-1.5 md:hidden">{partTabs}</div>

      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <aside className="flex min-h-0 flex-1 flex-col border-t bg-sidebar md:w-[340px] md:flex-none md:border-t-0 md:border-r">
          <Tabs value={panel} onValueChange={(v) => setPanel(v as Panel)} className="shrink-0 border-b px-4">
            <TabsList variant="line" className="h-10! w-full justify-start gap-4" aria-label="Settings">
              <TabsTrigger value="part" className="flex-none px-0 text-[13px]">Part</TabsTrigger>
              <TabsTrigger value="rack" className="flex-none px-0 text-[13px]">Rack</TabsTrigger>
              <TabsTrigger value="printer" className="flex-none px-0 text-[13px]">Printer</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="settings-scroll min-h-0 flex-1 overflow-y-auto">
            {panel === "part" && (
              <>
                <div className="flex items-start justify-between gap-3 border-b p-4">
                  <div className="space-y-1">
                    <h2 className="text-[15px] leading-tight font-[650]">{part.name}</h2>
                    <p className="text-xs leading-relaxed text-muted-foreground">{part.description}</p>
                  </div>
                  <Button variant="outline" size="xs" onClick={resetPart} title="Reset this part to defaults">
                    <RotateCcw /> Reset
                  </Button>
                </div>
                {groups.map((g, i) => (
                  <Section key={`${part.id}-${g.title ?? i}`} title={g.title}>
                    {g.defs.map((def) =>
                      def.type === "list" ? (
                        <ListField
                          key={`${part.id}-${def.key}`}
                          def={def}
                          value={list(params, def.key)}
                          onChange={(v) => setParam(def.key, v)}
                          next={def.next(params, state.settings)}
                        />
                      ) : (
                        <ParamField
                          key={`${part.id}-${def.key}`}
                          def={def}
                          value={params[def.key]}
                          onChange={(v) => setParam(def.key, v)}
                        />
                      ),
                    )}
                  </Section>
                ))}
              </>
            )}
            {panel === "rack" && (
              <Section title="Rack and mounting">
                {RACK_SETTINGS.map((def) => (
                  <ParamField
                    key={def.key}
                    def={def}
                    value={state.settings[def.key as keyof GlobalSettings]}
                    onChange={(v) => setSetting(def.key, v)}
                  />
                ))}
              </Section>
            )}
            {panel === "printer" && (
              <>
                <Section title="Orientation">
                  {PRINT_SETTINGS.slice(0, 1).map((def) => (
                    <ParamField
                      key={def.key}
                      def={def}
                      value={state.settings[def.key as keyof GlobalSettings]}
                      onChange={(v) => setSetting(def.key, v)}
                    />
                  ))}
                </Section>
                <Section title="Build volume">
                  {PRINT_SETTINGS.slice(1, 4).map((def) => (
                    <ParamField
                      key={def.key}
                      def={def}
                      value={state.settings[def.key as keyof GlobalSettings]}
                      onChange={(v) => setSetting(def.key, v)}
                    />
                  ))}
                </Section>
                <Section title="Split">
                  {PRINT_SETTINGS.slice(4).map((def) => (
                    <ParamField
                      key={def.key}
                      def={def}
                      value={state.settings[def.key as keyof GlobalSettings]}
                      onChange={(v) => setSetting(def.key, v)}
                      disabled={def.key === "splitOffset" && !state.settings.split}
                    />
                  ))}
                </Section>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t px-4 py-2 text-[11px] text-muted-foreground">
            <span>Settings are saved in this browser.</span>
            <Button variant="ghost" size="xs" onClick={resetAll}>
              Reset all
            </Button>
          </div>
        </aside>

        <main className="relative h-[40dvh] min-w-0 shrink-0 md:h-auto md:flex-1 md:shrink">
          {result ? (
            <Viewer
              pieces={result.pieces}
              mode={view}
              bed={{ x: state.settings.bedX, y: state.settings.bedY }}
              rack={{
                panelWidth: rack.panelWidth,
                innerWidth: rack.innerWidth,
                panelThickness: state.settings.panelThickness,
              }}
              showRails={showRails}
              dark={dark}
            />
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="grid size-10 place-items-center bg-destructive/10 text-destructive">
                <AlertTriangle className="size-5" />
              </div>
              <p className="max-w-sm text-[13px] text-muted-foreground" role="alert">
                {error}
              </p>
              <Button variant="outline" size="sm" onClick={resetPart}>
                <RotateCcw /> Reset part
              </Button>
            </div>
          ) : (
            <ViewerPlaceholder label="Loading geometry engine…" />
          )}

          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
            <div className="pointer-events-auto flex h-9 items-center gap-3 border bg-background/90 px-1 backdrop-blur">
              <Tabs value={view} onValueChange={(v) => setView(v as "rack" | "print")}>
                <TabsList aria-label="View" className="bg-transparent p-0">
                  <TabsTrigger value="rack" className="px-2 text-[13px]">
                    <Box /> Rack
                  </TabsTrigger>
                  <TabsTrigger value="print" className="px-2 text-[13px]">
                    <Printer /> Print bed
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              {view === "rack" && (
                <label className="flex cursor-pointer items-center gap-2 border-l py-1 pr-2 pl-3 text-xs text-muted-foreground">
                  <Switch size="sm" checked={showRails} onCheckedChange={setShowRails} />
                  Rails
                </label>
              )}
            </div>

            {notices.length > 0 && (
              <div className="pointer-events-auto flex max-w-sm flex-col gap-2" role="status">
                {notices.map((w) => (
                  <div
                    key={w}
                    className="flex items-start gap-2 border border-(--warning) bg-[color-mix(in_srgb,var(--warning)_10%,var(--background))] px-2.5 py-2 text-xs leading-relaxed"
                  >
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-(--warning)" />
                    {w}
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      <footer className="flex min-h-7 shrink-0 items-center gap-x-4 gap-y-1 overflow-x-auto border-t bg-sidebar px-4 py-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
        <span className="flex items-center gap-1.5">
          {busy || (!result && !error) ? (
            <Loader2 className="size-3 animate-spin" />
          ) : (
            <span className={`size-[7px] rounded-full ${error ? "bg-destructive" : "bg-[#22c55e]"}`} />
          )}
          {error ? "Error" : busy ? "Generating" : result ? "Ready" : "Loading"}
        </span>
        {result && (
          <>
            {units ? <Stat label="Height" value={`${units}U`} /> : null}
            <Stat label="Size" value={`${result.size.map((v) => v.toFixed(1)).join(" × ")} mm`} />
            <Stat label="Prints" value={ORIENTATION_LABEL[result.orientation].toLowerCase()} />
            {result.pieces.map((p) => (
              <span key={p.name} className={`flex items-center gap-1 ${p.fitsBed ? "" : "text-destructive"}`}>
                {p.fitsBed ? <Check className="size-3" /> : <AlertTriangle className="size-3" />}
                <span className="text-foreground">{p.name}</span> {(p.volume / 1000).toFixed(0)} cm³
                {p.fitsBed ? "" : ", too big for bed"}
              </span>
            ))}
          </>
        )}
        <span className="ml-auto hidden lg:inline">Drag to orbit · scroll to zoom · right-drag to pan</span>
      </footer>
    </div>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-b p-4 last:border-b-0">
      {title && (
        <h3 className="text-[11px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">{title}</h3>
      )}
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span>
      {label} <span className="text-foreground">{value}</span>
    </span>
  );
}

/** A rack seen from the front: two rails, the top bay in brand orange. */
function Mark() {
  return (
    <svg viewBox="0 0 22 20" className="h-[18px] w-auto" aria-hidden="true">
      <path fill="currentColor" d="M0 0h3v20H0zm19 0h3v20h-3z" />
      <path fill="#ff5a22" d="M5 2h12v7H5z" />
      <path fill="currentColor" d="M5 11h12v7H5z" />
    </svg>
  );
}

function ViewerPlaceholder({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      {label}
    </div>
  );
}
