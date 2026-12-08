import type { ComponentType } from 'react';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { StyleSheet, type ViewStyle } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { SKELETON, type Landmark } from '@khel/core';

export interface PoseFrame {
  sessionId: string;
  ms: number;
  aspect: number;
  points: [index: number, x: number, y: number, visibility: number][];
}
interface Props {
  sessionId: string;
  onPose: (event: { nativeEvent: PoseFrame }) => void;
  onFailure: () => void;
  style: ViewStyle;
}
export const LivePoseCamera: ComponentType<Props> | null = requireOptionalNativeModule('LivePose')
  ? requireNativeView('LivePose')
  : null;

export function landmarksOf(frame: PoseFrame) {
  const points: Landmark[] = [];
  for (const [index, x, y, visibility] of frame.points) points[index] = { x, y, visibility };
  return points;
}

export function PoseOverlay({ frame }: { frame: PoseFrame }) {
  const points = landmarksOf(frame);
  const width = frame.aspect * 1000;
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      pointerEvents="none"
      viewBox={`0 0 ${width} 1000`}
      preserveAspectRatio="xMidYMid meet"
    >
      {SKELETON.map(([a, b]) => {
        const p = points[a],
          q = points[b];
        if (!p || !q || (p.visibility ?? 0) < 0.5 || (q.visibility ?? 0) < 0.5) return null;
        return (
          <Line
            key={a + '-' + b}
            x1={p.x * width}
            y1={p.y * 1000}
            x2={q.x * width}
            y2={q.y * 1000}
            stroke="#53f2be"
            strokeWidth={5}
            strokeLinecap="round"
          />
        );
      })}
    </Svg>
  );
}
