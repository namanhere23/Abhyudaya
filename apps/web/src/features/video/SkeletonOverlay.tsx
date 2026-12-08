import { SKELETON, type Landmark } from '@khel/core';
import type { VideoAnnotation } from '@khel/api-client';

export interface LinePoint {
  x: number;
  y: number;
}

/**
 * Drawn over the video in normalised coordinates (0–1): the pose skeleton for the current frame, the
 * reviewer's lines, and a half-drawn line while marking. Clicks report normalised points.
 */
export function SkeletonOverlay({
  pose,
  bodyLine,
  showSkeleton,
  lines,
  pending,
  marking,
  onPoint,
}: {
  pose: Landmark[] | null;
  bodyLine?: { shoulder: Landmark; hip: Landmark; ankle: Landmark } | null;
  showSkeleton: boolean;
  lines: VideoAnnotation[];
  pending: LinePoint | null;
  marking: boolean;
  onPoint: (p: LinePoint) => void;
}) {
  const visible = (p: Landmark | undefined): p is Landmark => !!p && (p.visibility ?? 1) >= 0.5;
  return (
    <svg
      className={`absolute inset-0 size-full ${marking ? 'cursor-crosshair' : 'pointer-events-none'}`}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-hidden
      data-testid="overlay"
      onClick={(e) => {
        if (!marking) return;
        const r = e.currentTarget.getBoundingClientRect();
        onPoint({ x: (e.clientX - r.left) / (r.width || 1), y: (e.clientY - r.top) / (r.height || 1) });
      }}
    >
      {showSkeleton &&
        pose &&
        SKELETON.map(([a, b]) => {
          const p = pose[a];
          const q = pose[b];
          return visible(p) && visible(q) ? (
            <line
              key={`${a}-${b}`}
              x1={p.x}
              y1={p.y}
              x2={q.x}
              y2={q.y}
              stroke="#22d3ee"
              strokeWidth={0.006}
              strokeLinecap="round"
            />
          ) : null;
        })}
      {showSkeleton &&
        pose?.filter(visible).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={0.006} fill="#f8fafc" />)}
      {lines.map((l) => {
        const d = l.data as { x1: number; y1: number; x2: number; y2: number };
        return (
          <line
            key={l.id}
            x1={d.x1}
            y1={d.y1}
            x2={d.x2}
            y2={d.y2}
            stroke="#facc15"
            strokeWidth={0.005}
            strokeDasharray="0.02 0.01"
          />
        );
      })}
      {showSkeleton && bodyLine && (
        <>
          <line
            x1={bodyLine.shoulder.x}
            y1={bodyLine.shoulder.y}
            x2={bodyLine.ankle.x}
            y2={bodyLine.ankle.y}
            stroke="white"
            strokeWidth={0.004}
            strokeDasharray="0.016 0.008"
          />
          <circle cx={bodyLine.hip.x} cy={bodyLine.hip.y} r={0.01} fill="#facc15" />
        </>
      )}
      {pending && <circle cx={pending.x} cy={pending.y} r={0.01} fill="#facc15" />}
    </svg>
  );
}
