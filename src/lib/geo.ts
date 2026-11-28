import type {
  CrossSection,
  Manifold,
  ManifoldToplevel,
  Vec2,
  Vec3,
} from "manifold-3d";

type Deletable = { delete(): void };

/**
 * Thin wrapper around manifold-3d that tracks every WASM object it creates,
 * so a whole generation pass can be freed with one `dispose()` call.
 */
export class Geo {
  private live: Deletable[] = [];
  constructor(public readonly w: ManifoldToplevel) {}

  private keep<T extends Deletable>(x: T): T {
    this.live.push(x);
    return x;
  }

  /** Axis-aligned box with its min corner at `at`. */
  box(size: Vec3, at: Vec3 = [0, 0, 0]): Manifold {
    const c = this.keep(this.w.Manifold.cube(size, false));
    return this.keep(c.translate(at));
  }

  /** Box given by min and max corners. */
  boxFromTo(min: Vec3, max: Vec3): Manifold {
    return this.box(
      [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      min,
    );
  }

  /** Cylinder along an axis, centred on `at`. */
  cyl(
    radius: number,
    length: number,
    axis: "x" | "y" | "z",
    at: Vec3,
    segments = 32,
  ): Manifold {
    let m = this.keep(
      this.w.Manifold.cylinder(length, radius, radius, segments, true),
    );
    if (axis === "x") m = this.keep(m.rotate([0, 90, 0]));
    if (axis === "y") m = this.keep(m.rotate([90, 0, 0]));
    return this.keep(m.translate(at));
  }

  /**
   * Stadium (rounded slot) prism. The slot lies in the plane perpendicular to
   * `axis`; `len` is the straight length along `dir`.
   */
  slot(
    width: number,
    len: number,
    depth: number,
    axis: "y" | "z",
    dir: "x" | "z" | "y",
    at: Vec3,
  ): Manifold {
    const r = width / 2;
    const circle = this.keep(this.w.CrossSection.circle(r, 24));
    const a = this.keep(circle.translate([-len / 2, 0]));
    const b = this.keep(circle.translate([len / 2, 0]));
    const hull = this.keep(this.w.CrossSection.hull([a, b]));
    let m = this.keep(this.w.Manifold.extrude(hull, depth, 0, 0, [1, 1], true));
    // m lies in XY with length along X and extrudes along Z.
    if (axis === "y") {
      m = this.keep(m.rotate([90, 0, 0])); // extrude along Y, slot in XZ
      if (dir === "z") m = this.keep(m.rotate([0, 90, 0]));
    } else if (dir === "y") {
      m = this.keep(m.rotate([0, 0, 90]));
    }
    return this.keep(m.translate(at));
  }

  extrude(cs: CrossSection, h: number): Manifold {
    return this.keep(this.w.Manifold.extrude(cs, h));
  }

  polygon(points: Vec2[]): CrossSection {
    return this.keep(this.w.CrossSection.ofPolygons([points]));
  }

  union(parts: (Manifold | null | undefined | false)[]): Manifold {
    const list = parts.filter(Boolean) as Manifold[];
    if (list.length === 0) return this.box([0.001, 0.001, 0.001]);
    if (list.length === 1) return list[0];
    return this.keep(this.w.Manifold.union(list));
  }

  sub(base: Manifold, cutters: (Manifold | null | undefined | false)[]) {
    const list = cutters.filter(Boolean) as Manifold[];
    if (list.length === 0) return base;
    const cut = this.union(list);
    return this.keep(base.subtract(cut));
  }

  intersect(a: Manifold, b: Manifold) {
    return this.keep(a.intersect(b));
  }

  move(m: Manifold, v: Vec3) {
    return this.keep(m.translate(v));
  }

  rot(m: Manifold, v: Vec3) {
    return this.keep(m.rotate(v));
  }

  mirror(m: Manifold, normal: Vec3) {
    return this.keep(m.mirror(normal));
  }

  track<T extends Deletable>(x: T): T {
    return this.keep(x);
  }

  dispose() {
    for (const x of this.live) {
      try {
        x.delete();
      } catch {
        /* already freed */
      }
    }
    this.live = [];
  }
}
