"use client";

import { Bounds, Grid, OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import type { OutputPiece } from "@/lib/generate";
import type { MeshData } from "@/lib/stl";

function useGeometry(mesh: MeshData) {
  return useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.dispose();
    return flat;
  }, [mesh]);
}

const PALETTE = {
  dark: {
    background: "#151613",
    cell: "#24231f",
    section: "#3a3833",
    pieces: ["#ff5a22", "#d6d3d1"],
    rail: "#a8a29e",
    railOpacity: 0.14,
    bed: "#292524",
  },
  light: {
    background: "#f7f6f2",
    cell: "#e7e4dc",
    section: "#cdc8bd",
    pieces: ["#ff5a22", "#57534e"],
    rail: "#57534e",
    railOpacity: 0.12,
    bed: "#d3cec3",
  },
};

function Piece({ mesh, color }: { mesh: MeshData; color: string }) {
  const geo = useGeometry(mesh);
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.55} metalness={0.05} />
    </mesh>
  );
}

export interface ViewerProps {
  pieces: OutputPiece[];
  mode: "rack" | "print";
  bed: { x: number; y: number };
  rack: { panelWidth: number; innerWidth: number; panelThickness: number };
  showRails: boolean;
  dark: boolean;
}

export default function Viewer({ pieces, mode, bed, rack, showRails, dark }: ViewerProps) {
  const c = dark ? PALETTE.dark : PALETTE.light;
  // Lay pieces out on the bed: side by side if they fit, else stacked in Y.
  const layout = useMemo(() => {
    const gap = 6;
    const sumX = pieces.reduce((s, p) => s + p.size[0], 0) + gap * (pieces.length - 1);
    const sumY = pieces.reduce((s, p) => s + p.size[1], 0) + gap * (pieces.length - 1);
    const alongY = sumX > bed.x && sumY <= bed.y;
    return pieces.map((_, i) => {
      const before = pieces.slice(0, i);
      return alongY
        ? ([0, before.reduce((s, p) => s + p.size[1] + gap, 0), 0] as const)
        : ([before.reduce((s, p) => s + p.size[0] + gap, 0), 0, 0] as const);
    });
  }, [pieces, bed.x, bed.y]);

  const height = pieces.length ? Math.max(...pieces.map((p) => p.size[1])) : 0;
  const key = `${mode}-${pieces.length}-${pieces.map((p) => p.name).join()}`;

  return (
    <Canvas
      shadows
      camera={{ position: [140, 220, 360], fov: 40, near: 1, far: 5000 }}
      dpr={[1, 2]}
    >
      <color attach="background" args={[c.background]} />
      <hemisphereLight args={["#ffffff", dark ? "#44403c" : "#d6d3d1", dark ? 0.9 : 1.2]} />
      <directionalLight position={[200, 400, 300]} intensity={1.6} castShadow />
      <directionalLight position={[-300, 150, -200]} intensity={0.5} />

      {/* Z-up CAD space -> Y-up three space */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <Bounds key={key} fit clip observe margin={1.5}>
          {mode === "rack" ? (
            <group position={[-rack.panelWidth / 2, 0, 0]}>
              {pieces.map((p, i) => (
                <Piece key={p.name} mesh={p.preview} color={c.pieces[i % 2]} />
              ))}
              {showRails && <Rails rack={rack} height={Math.max(160, height + 80)} color={c.rail} opacity={c.railOpacity} />}
            </group>
          ) : (
            <group position={[-bed.x / 2, -bed.y / 2, 0]}>
              {pieces.map((p, i) => (
                <group key={p.name} position={[...layout[i]]}>
                  <Piece mesh={p.print} color={c.pieces[i % 2]} />
                </group>
              ))}
              <BedOutline x={bed.x} y={bed.y} color={c.bed} />
            </group>
          )}
        </Bounds>
      </group>

      <Grid
        position={[0, -0.01, 0]}
        args={[2000, 2000]}
        cellSize={10}
        sectionSize={50}
        cellColor={c.cell}
        sectionColor={c.section}
        fadeDistance={1400}
        infiniteGrid
      />
      <OrbitControls makeDefault enableDamping />
    </Canvas>
  );
}

function Rails({
  rack,
  height,
  color,
  opacity,
}: {
  rack: ViewerProps["rack"];
  height: number;
  color: string;
  opacity: number;
}) {
  const ear = (rack.panelWidth - rack.innerWidth) / 2;
  const depth = 20;
  const y = rack.panelThickness + 0.5;
  return (
    <>
      {[ear / 2, rack.panelWidth - ear / 2].map((x) => (
        <mesh key={x} position={[x, y + depth / 2, height / 2 - 20]}>
          <boxGeometry args={[ear, depth, height]} />
          <meshStandardMaterial color={color} transparent opacity={opacity} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

function BedOutline({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <mesh position={[x / 2, y / 2, -0.6]}>
      <boxGeometry args={[x, y, 1]} />
      <meshStandardMaterial color={color} transparent opacity={0.8} />
    </mesh>
  );
}
