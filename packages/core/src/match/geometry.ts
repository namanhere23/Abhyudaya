/**
 * Plane geometry for match analysis (P25): 3×3 homographies between court metres and image pixels, small
 * linear solves and polygon tests. Pure functions, so the browser and the server map points identically.
 */

export type Point = readonly [number, number];
/** Row-major 3×3 matrix. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

const EPS = 1e-12;

export function mul3(a: Mat3, b: Mat3): Mat3 {
  const out: number[] = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[r * 3 + k]! * b[k * 3 + c]!;
      out.push(s);
    }
  return out as unknown as Mat3;
}

export function invert3(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < EPS) return null;
  const inv = [
    A,
    -(b * i - c * h),
    b * f - c * e,
    B,
    a * i - c * g,
    -(a * f - c * d),
    C,
    -(a * h - b * g),
    a * e - b * d,
  ];
  return inv.map((v) => v / det) as unknown as Mat3;
}

/** Maps a point through a homography; null when it lands on the line at infinity. */
export function applyHomography(h: Mat3, p: Point): Point | null {
  const [x, y] = p;
  const w = h[6] * x + h[7] * y + h[8];
  if (Math.abs(w) < EPS) return null;
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

/** Gaussian elimination with partial pivoting; null when the system is singular. */
export function solveLinear(a: readonly (readonly number[])[], b: readonly number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < EPS) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const row = m[col]!;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const target = m[r]!;
      const factor = target[col]! / row[col]!;
      if (!factor) continue;
      for (let k = col; k <= n; k++) target[k] = target[k]! - factor * row[k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Similarity that moves the points' centroid to the origin with a mean distance of √2 (Hartley). */
function normaliser(points: readonly Point[]): Mat3 {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const mean = points.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / points.length;
  const k = mean > EPS ? Math.SQRT2 / mean : 1;
  return [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1];
}

/**
 * Least-squares homography from `src` to `dst` (normalised DLT with h33 = 1). Needs at least four
 * correspondences, no three of the first four on one line; null when the points are degenerate.
 */
export function fitHomography(src: readonly Point[], dst: readonly Point[]): Mat3 | null {
  if (src.length !== dst.length || src.length < 4) return null;
  const ts = normaliser(src);
  const td = normaliser(dst);
  const s = src.map((p) => applyHomography(ts, p)!);
  const d = dst.map((p) => applyHomography(td, p)!);
  const ata = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
  const atb = new Array<number>(8).fill(0);
  const add = (row: number[], rhs: number) => {
    for (let i = 0; i < 8; i++) {
      atb[i] = atb[i]! + row[i]! * rhs;
      const line = ata[i]!;
      for (let j = 0; j < 8; j++) line[j] = line[j]! + row[i]! * row[j]!;
    }
  };
  s.forEach(([x, y], i) => {
    const [u, v] = d[i]!;
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  });
  const h = solveLinear(ata, atb);
  if (!h) return null;
  const hn = [...h, 1] as unknown as Mat3;
  const tdInv = invert3(td);
  if (!tdInv) return null;
  const out = mul3(mul3(tdInv, hn), ts);
  const scale = out[8];
  if (Math.abs(scale) < EPS) return null;
  return out.map((v) => v / scale) as unknown as Mat3;
}

/** Root-mean-square distance, in `dst` units, between mapped `src` points and `dst`. */
export function homographyRms(h: Mat3, src: readonly Point[], dst: readonly Point[]): number {
  let sum = 0;
  src.forEach((p, i) => {
    const q = applyHomography(h, p);
    const target = dst[i]!;
    sum += q ? (q[0] - target[0]) ** 2 + (q[1] - target[1]) ** 2 : 1e12;
  });
  return Math.sqrt(sum / Math.max(1, src.length));
}

/** Even-odd rule; points on an edge may fall either way. */
export function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
