import { TRACK } from './formations';

/**
 * One draw call for the whole story. Every particle carries all five target positions; the vertex shader
 * blends between the two formations either side of `uProgress` (0..4), staggered by each particle's seed
 * and lifted along an arc while in flight. Track positions are computed here so runners keep running.
 */
export const riseVertex = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uSize;
  uniform float uPixelRatio;

  attribute vec3 aTrack;
  attribute vec3 aDistricts;
  attribute vec3 aRise;
  attribute vec3 aPathway;
  attribute vec3 aSun;
  attribute float aSeed;
  attribute vec3 aColor;
  attribute float aSize;

  varying vec3 vColor;
  varying float vAlpha;

  vec3 trackPos() {
    float th = aTrack.y + uTime * aTrack.z;
    float k = aTrack.x * ${TRACK.laneWidth.toFixed(3)};
    return vec3(cos(th) * (${TRACK.radiusX.toFixed(3)} + k), 0.0, sin(th) * (${TRACK.radiusZ.toFixed(3)} + k));
  }

  vec3 formation(float k) {
    if (k < 0.5) return trackPos();
    if (k < 1.5) return aDistricts;
    if (k < 2.5) return aRise;
    if (k < 3.5) return aPathway;
    return aSun;
  }

  void main() {
    float p = clamp(uProgress, 0.0, 4.0);
    float district = smoothstep(0.5, 1.0, p) * (1.0 - smoothstep(1.0, 1.5, p));
    float i = min(floor(p), 3.0);
    float f = p - i;
    // Stagger: each particle starts its flight a little later than the last, then eases in and out.
    float t = clamp((f - aSeed * 0.4) / 0.6, 0.0, 1.0);
    t = t * t * (3.0 - 2.0 * t);

    vec3 a = formation(i);
    vec3 b = formation(i + 1.0);
    vec3 pos = mix(a, b, t);

    // Lift along an arc mid-flight, and breathe gently at rest.
    float flight = sin(t * 3.14159);
    pos.y += flight * (0.6 + aSeed * 0.9);
    pos.z += flight * (aSeed - 0.5) * 1.6;
    pos += mix(0.025, 0.007, district) * vec3(
      sin(uTime * 0.7 + aSeed * 40.0),
      cos(uTime * 0.9 + aSeed * 31.0),
      sin(uTime * 0.5 + aSeed * 17.0)
    );

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * aSize * uPixelRatio * (1.0 / -mv.z) * (1.0 + 0.15 * district);

    // Warm toward sunrise as the story reaches its end; sparkle a little in flight.
    vec3 warm = vec3(1.0, 0.62, 0.26);
    vColor = mix(aColor, warm, smoothstep(3.0, 4.0, p) * 0.75);
    vAlpha = 0.55 + 0.45 * flight + 0.25 * smoothstep(3.4, 4.0, p) + 0.28 * district;
  }
`;

export const riseFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    a *= a;
    gl_FragColor = vec4(vColor * a * vAlpha, a * vAlpha);
  }
`;
