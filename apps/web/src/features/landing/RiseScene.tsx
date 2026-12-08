import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector3 } from 'three';
import { buildFormations } from './formations';
import { riseFragment, riseVertex } from './rise-shader';

/** Camera keyframes per formation: low over the track, then pulled back for the standing shapes. */
const CAMERA = [
  { pos: [0, 1.6, 8.4], look: [0, 0.35, 0] },
  { pos: [0, 1.1, 9.6], look: [0, 0.95, 0] },
  { pos: [0, 1.2, 10.2], look: [0, 0.9, 0] },
  { pos: [0, 1.7, 10.0], look: [0, 0.75, 0] },
  { pos: [0, 1.0, 9.8], look: [0, 1.15, 0] },
] as const;

const tmpPos = new Vector3();
const tmpLook = new Vector3();

function lerpKey(progress: number, key: 'pos' | 'look', out: Vector3) {
  const p = Math.min(Math.max(progress, 0), CAMERA.length - 1);
  const i = Math.min(Math.floor(p), CAMERA.length - 2);
  const f = p - i;
  const e = f * f * (3 - 2 * f);
  const a = CAMERA[i]![key];
  const b = CAMERA[i + 1]![key];
  return out.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e);
}

function Particles({ count, progress }: { count: number; progress: RefObject<number> }) {
  const { gl, camera, size, pointer } = useThree();
  const smooth = useRef(progress.current ?? 0);
  const look = useRef(new Vector3());

  const geometry = useMemo(() => {
    const f = buildFormations(count);
    const g = new BufferGeometry();
    // `position` is required by three for bounds; the shader reads the formation attributes instead.
    g.setAttribute('position', new BufferAttribute(f.districts, 3));
    g.setAttribute('aTrack', new BufferAttribute(f.track, 3));
    g.setAttribute('aDistricts', new BufferAttribute(f.districts, 3));
    g.setAttribute('aRise', new BufferAttribute(f.rise, 3));
    g.setAttribute('aPathway', new BufferAttribute(f.pathway, 3));
    g.setAttribute('aSun', new BufferAttribute(f.sun, 3));
    g.setAttribute('aSeed', new BufferAttribute(f.seed, 1));
    g.setAttribute('aColor', new BufferAttribute(f.color, 3));
    g.setAttribute('aSize', new BufferAttribute(f.size, 1));
    return g;
  }, [count]);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: riseVertex,
        fragmentShader: riseFragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uProgress: { value: 0 },
          uSize: { value: 52 },
          uPixelRatio: { value: gl.getPixelRatio() },
        },
      }),
    [gl],
  );

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state, delta) => {
    // Ease toward the scroll position so a flick of the wheel becomes a glide, not a jump.
    smooth.current += ((progress.current ?? 0) - smooth.current) * Math.min(1, delta * 3.2);
    const p = smooth.current;
    material.uniforms.uTime!.value = state.clock.elapsedTime;
    material.uniforms.uProgress!.value = p;

    // Portrait screens pull the camera back so the shapes fit the narrow frame.
    const aspect = size.width / Math.max(size.height, 1);
    const baseFit = Math.min(Math.max(1.35 / aspect, 1), 1.85);
    const districtFocus = Math.max(0, 1 - Math.abs(p - 1));
    const fit = baseFit + districtFocus * Math.max(0, 1.06 / aspect - baseFit);
    // Text sits on the left of wide screens and at the bottom of tall ones, so the shapes move aside:
    // right on landscape (the hero track stays centred, it runs behind everything), up on portrait.
    const wide = Math.min(Math.max((aspect - 1.15) / 0.6, 0), 1) * Math.min(p, 1);
    const shiftX = -2.6 * wide;
    // Aim lower (camera height unchanged) so shapes ride up into the space above the text.
    const shiftY = aspect < 0.9
      ? -(1.3 + 2.2 * (1 - Math.min(p, 1)) + districtFocus * (fit * 1.4 - 1.3))
      : 0;
    lerpKey(p, 'pos', tmpPos);
    tmpPos.z *= fit;
    tmpPos.x += pointer.x * 0.5 + shiftX;
    // On portrait the opening track is seen from higher up, or the far camera sees it edge-on.
    tmpPos.y += pointer.y * 0.25 + (aspect < 0.9 ? 4.2 * (1 - Math.min(p, 1)) : 0);
    camera.position.lerp(tmpPos, Math.min(1, delta * 2.5));
    lerpKey(p, 'look', tmpLook);
    tmpLook.x += shiftX;
    tmpLook.y += shiftY;
    look.current.lerp(tmpLook, Math.min(1, delta * 2.5));
    camera.lookAt(look.current);
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/**
 * The WebGL layer of the landing page. Loaded lazily and only on capable devices; `progress` (0..4) is
 * written by the page's scroll timeline and read here every frame, so scrolling never re-renders React.
 */
export default function RiseScene({
  count,
  progress,
  dpr,
  active,
  eventSource,
}: {
  count: number;
  progress: RefObject<number>;
  dpr: [number, number];
  active: boolean;
  /** The story element: pointer movement anywhere over it steers the camera (text sits above the canvas). */
  eventSource: RefObject<HTMLElement | null>;
}) {
  return (
    <Canvas
      aria-hidden
      eventSource={eventSource as RefObject<HTMLElement>}
      eventPrefix="client"
      dpr={dpr}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 42, near: 0.1, far: 60, position: [0, 1.6, 8.4] }}
      gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Particles count={count} progress={progress} />
    </Canvas>
  );
}
