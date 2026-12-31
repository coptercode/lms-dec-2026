import React from 'react';
import { SubjectThemeConfig } from '../../types/treasureHunt';

interface AdventurePathProps {
  points: { x: number; y: number }[];
  completedCount: number;
  width: number;
  height: number;
  theme: SubjectThemeConfig;
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev.x + curr.x) / 2;
    d += ` C ${mx} ${prev.y}, ${mx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  return d;
}

export const AdventurePath: React.FC<AdventurePathProps> = ({
  points,
  completedCount,
  width,
  height,
  theme,
}) => {
  const fullPath = buildSmoothPath(points);
  const completedPoints = points.slice(0, Math.min(points.length, completedCount + 1));
  const completedPath = buildSmoothPath(completedPoints);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Wide translucent backdrop track */}
      <path
        d={fullPath}
        fill="none"
        stroke="rgba(15, 23, 42, 0.25)"
        strokeWidth="16"
        strokeLinecap="round"
      />
      {/* Dotted uncompleted path */}
      <path
        d={fullPath}
        fill="none"
        stroke={theme.pathBase}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="10 12"
      />
      {/* Glowing golden completed segment */}
      {completedPath && (
        <>
          <path
            d={completedPath}
            fill="none"
            stroke={theme.pathGlow}
            strokeWidth="10"
            strokeLinecap="round"
            opacity="0.32"
          />
          <path
            d={completedPath}
            fill="none"
            stroke="#FBBF24"
            strokeWidth="5"
            strokeLinecap="round"
            className="qg-path-shimmer"
          />
        </>
      )}
    </svg>
  );
};
