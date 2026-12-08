/**
 * Particle formations for the landing page's "The Rise" story. Pure and seeded, so every visitor sees the
 * same composition and the shapes are unit-testable without WebGL.
 *
 *   0 track      athletes in eight lanes (positions computed on the GPU from `track`, so they can run)
 *   1 districts  seventy-five clusters on a phyllotaxis disc: one state, every district
 *   2 rise       a performance curve climbing over its own histogram
 *   3 pathway    a stepped pyramid, grassroots to podium
 *   4 sun        a rising sun with twenty-four rays
 *
 * World units: the camera sits around z = 9 looking at the origin. The track lies on the ground plane
 * (y = 0); every later formation stands up in the x/y plane facing the camera.
 */

export const FORMATION_COUNT = 5;
export const DISTRICTS = 75;
export const LANES = 8;
export const SUN_RAYS = 24;

/** Track geometry shared with the vertex shader (keep in sync with `rise-shader.ts`). */
export const TRACK = { radiusX: 4.4, radiusZ: 2.1, laneWidth: 0.2 } as const;

export interface FormationSet {
  count: number;
  /** Per particle: lane index, starting angle (rad), angular speed (rad/s). */
  track: Float32Array;
  districts: Float32Array;
  rise: Float32Array;
  pathway: Float32Array;
  sun: Float32Array;
  /** Per particle 0..1, staggers each morph so the shapes flow instead of snapping. */
  seed: Float32Array;
  /** Per particle RGB (linear 0..1). */
  color: Float32Array;
  /** Per particle size multiplier (runners and district hubs are larger). */
  size: Float32Array;
}

/** Mulberry32: small, fast, seeded PRNG. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample from two uniforms (Box–Muller). */
function gauss(r: () => number) {
  const u = Math.max(r(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Palette in linear RGB: moonlit white, tricolour saffron and green, and Chakra blue. */
export const PALETTE = {
  pale: [0.78, 0.84, 1.0],
  saffron: [1.0, 0.52, 0.12],
  green: [0.14, 0.75, 0.42],
  chakra: [0.36, 0.5, 1.0],
} as const;

function setXYZ(a: Float32Array, i: number, x: number, y: number, z: number) {
  a[i * 3] = x;
  a[i * 3 + 1] = y;
  a[i * 3 + 2] = z;
}

export function buildFormations(count: number, seed = 1947): FormationSet {
  const r = rng(seed);
  const set: FormationSet = {
    count,
    track: new Float32Array(count * 3),
    districts: new Float32Array(count * 3),
    rise: new Float32Array(count * 3),
    pathway: new Float32Array(count * 3),
    sun: new Float32Array(count * 3),
    seed: new Float32Array(count),
    color: new Float32Array(count * 3),
    size: new Float32Array(count),
  };

  // District hubs on a sunflower disc; each hub gets a weight so clusters differ in size like real districts.
  const hubs: { x: number; y: number; w: number }[] = [];
  for (let d = 0; d < DISTRICTS; d++) {
    const rad = 3.1 * Math.sqrt((d + 0.5) / DISTRICTS);
    const th = d * GOLDEN_ANGLE;
    hubs.push({ x: Math.cos(th) * rad * 1.25, y: 1.0 + Math.sin(th) * rad * 0.82, w: 0.5 + r() });
  }
  const hubWeight = hubs.reduce((s, h) => s + h.w, 0);
  const hubOf = (u: number) => {
    let acc = 0;
    for (let d = 0; d < hubs.length; d++) {
      acc += hubs[d]!.w / hubWeight;
      if (u <= acc) return d;
    }
    return hubs.length - 1;
  };

  // Pathway tiers: wide grassroots base to a narrow podium; points per tier follow the tier's area.
  const tiers = [5.6, 4.4, 3.2, 2.1, 1.1].map((w, i) => ({ w, y: -0.9 + i * 0.62, d: 1.5 - i * 0.18 }));
  const tierArea = tiers.map((t) => t.w * (t.d + 0.62));
  const tierTotal = tierArea.reduce((s, a) => s + a, 0);

  for (let i = 0; i < count; i++) {
    set.seed[i] = r();
    const runner = r() < 0.14;

    // 0 track: lane, start angle, speed. Runners circle; the rest drift slowly as lane markings.
    const lane = Math.floor(r() * LANES);
    set.track[i * 3] = lane + (r() - 0.5) * 0.35;
    set.track[i * 3 + 1] = r() * Math.PI * 2;
    set.track[i * 3 + 2] = runner ? 0.18 + r() * 0.34 : 0.006 + r() * 0.01;

    // 1 districts: Gaussian cloud around a weighted hub; hubs' own centres glow brighter.
    const hub = hubs[hubOf(r())]!;
    const spread = 0.09 + hub.w * 0.07;
    setXYZ(set.districts, i, hub.x + gauss(r) * spread, hub.y + gauss(r) * spread, gauss(r) * 0.12);

    // 2 rise: 62% on a climbing ribbon, the rest as histogram columns beneath it.
    const x = -5 + r() * 10;
    const curve = (t: number) => -0.9 + 3.6 / (1 + Math.exp(-0.9 * t)) + 0.08 * Math.sin(t * 2.2);
    if (r() < 0.62) {
      setXYZ(set.rise, i, x, curve(x) + gauss(r) * 0.035, (r() - 0.5) * 1.4);
    } else {
      const col = Math.round((x + 5) / 0.42) * 0.42 - 5;
      setXYZ(set.rise, i, col + (r() - 0.5) * 0.12, -0.9 + r() * (curve(col) + 0.9) * 0.92, (r() - 0.5) * 0.3);
    }

    // 3 pathway: points on each tier's top face and front riser.
    let u = r() * tierTotal;
    let ti = 0;
    while (ti < tiers.length - 1 && u > tierArea[ti]!) u -= tierArea[ti++]!;
    const tier = tiers[ti]!;
    const px = (r() - 0.5) * tier.w;
    if (r() < 0.55) setXYZ(set.pathway, i, px, tier.y + 0.62, (r() - 0.5) * tier.d);
    else setXYZ(set.pathway, i, px, tier.y + r() * 0.62, tier.d / 2);

    // 4 sun: a filled disc (denser at the rim) and twenty-four rays.
    if (r() < 0.68) {
      const rr = 1.55 * Math.sqrt(r()) ** 0.6;
      const th = r() * Math.PI * 2;
      setXYZ(set.sun, i, Math.cos(th) * rr, 1.15 + Math.sin(th) * rr, (r() - 0.5) * 0.2);
    } else {
      const ray = Math.floor(r() * SUN_RAYS);
      const th = (ray / SUN_RAYS) * Math.PI * 2 + (r() - 0.5) * 0.02;
      const rr = 1.95 + r() ** 1.6 * 2.4;
      setXYZ(set.sun, i, Math.cos(th) * rr, 1.15 + Math.sin(th) * rr, (r() - 0.5) * 0.1);
    }

    // Colour and size: runners carry the tricolour; the field is moonlit with a hint of Chakra blue.
    const c = runner
      ? r() < 0.6
        ? PALETTE.saffron
        : PALETTE.green
      : r() < 0.12
        ? PALETTE.chakra
        : PALETTE.pale;
    set.color[i * 3] = c[0];
    set.color[i * 3 + 1] = c[1];
    set.color[i * 3 + 2] = c[2];
    set.size[i] = runner ? 1.7 + r() * 0.8 : 0.7 + r() * 0.6;
  }
  return set;
}

/** Track position of one particle at time `t`, mirroring the shader (used by tests and the poster). */
export function trackPosition(lane: number, angle: number, speed: number, t: number) {
  const th = angle + t * speed;
  const k = lane * TRACK.laneWidth;
  return { x: Math.cos(th) * (TRACK.radiusX + k), y: 0, z: Math.sin(th) * (TRACK.radiusZ + k) };
}
