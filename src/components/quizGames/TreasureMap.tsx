import React from 'react';
import {
  AdventureSubject,
  AdventureUnit,
  SubjectAdventureProgress,
} from '../../types/treasureHunt';
import { AdventurePath } from './AdventurePath';
import { SubjectSceneSvg } from './SubjectSceneSvg';
import { UnitCheckpoint } from './UnitCheckpoint';
import { TreasureChest } from './TreasureChest';

interface TreasureMapProps {
  subject: AdventureSubject;
  chapterTitles: string[];
  progress: SubjectAdventureProgress;
  keysCollected: number;
  remainingKeys: number;
  treasureStatus: 'locked' | 'ready' | 'opened';
  onSelectCheckpoint: (unit: AdventureUnit) => void;
  onUnlockTreasure: () => void;
  onViewAchievement: () => void;
}

const SVG_WIDTH = 940;
const SVG_HEIGHT = 400;

function computeDesktopPoints(nodeCount: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const marginX = 88;
  const usableW = SVG_WIDTH - marginX * 2;
  for (let i = 0; i < nodeCount; i++) {
    const t = nodeCount === 1 ? 0.5 : i / (nodeCount - 1);
    const x = Math.round(marginX + t * usableW);
    const wave = i % 2 === 0 ? 124 : 272;
    const y = i === nodeCount - 1 ? 196 : wave;
    pts.push({ x, y });
  }
  return pts;
}

export const TreasureMap: React.FC<TreasureMapProps> = ({
  subject,
  chapterTitles,
  progress,
  keysCollected,
  remainingKeys,
  treasureStatus,
  onSelectCheckpoint,
  onUnlockTreasure,
  onViewAchievement,
}) => {
  const totalNodes = subject.units.length + 1;
  const desktopPoints = computeDesktopPoints(totalNodes);

  const currentUnitId = subject.units.find((u) => {
    const st = progress.units[u.id]?.status;
    return st === 'available' || st === 'in_progress' || st === 'failed';
  })?.id;

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-slate-200/80 shadow-md p-4 sm:p-6"
      style={{ background: subject.mapGradient }}
    >
      {/* Subject-themed Illustrated Background */}
      <SubjectSceneSvg subjectId={subject.id} variant="map" />

      {/* Decorative ambient glow blobs */}
      <div
        className="absolute -top-20 -right-16 h-60 w-60 rounded-full blur-3xl opacity-30 pointer-events-none"
        style={{ background: subject.secondaryHex }}
        aria-hidden="true"
      />
      <div
        className="absolute -bottom-24 -left-16 h-60 w-60 rounded-full blur-3xl opacity-25 pointer-events-none"
        style={{ background: subject.primaryHex }}
        aria-hidden="true"
      />

      {/* Map Header Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 relative z-10">
        <div className="text-white">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            {subject.themeName} · Interactive Map
          </p>
          <p className="text-xs text-white/85 mt-0.5">
            Tap any unlocked chapter checkpoint to launch its quiz and earn a gemstone key.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/90 bg-slate-950/35 backdrop-blur-sm border border-white/20 rounded-full px-3 py-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300" /> Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Locked
          </span>
        </div>
      </div>

      {/* Desktop / Laptop Wide Curved Map */}
      <div className="hidden md:block relative w-full h-[410px]">
        <AdventurePath
          points={desktopPoints}
          completedCount={keysCollected}
          width={SVG_WIDTH}
          height={SVG_HEIGHT}
          theme={subject}
        />

        {subject.units.map((unit, idx) => {
          const pt = desktopPoints[idx];
          return (
            <div
              key={unit.id}
              style={{
                left: `${(pt.x / SVG_WIDTH) * 100}%`,
                top: `${(pt.y / SVG_HEIGHT) * 100}%`,
                transform: 'translate(-50%, -44%)',
              }}
              className="absolute z-10"
            >
              <UnitCheckpoint
                unit={unit}
                displayTitle={chapterTitles[idx] || unit.title}
                progress={progress.units[unit.id]}
                isCurrent={unit.id === currentUnitId}
                onSelect={() => onSelectCheckpoint(unit)}
              />
            </div>
          );
        })}

        {/* Final Treasure Chest */}
        {(() => {
          const last = desktopPoints[desktopPoints.length - 1];
          return (
            <div
              style={{
                left: `${(last.x / SVG_WIDTH) * 100}%`,
                top: `${(last.y / SVG_HEIGHT) * 100}%`,
                transform: 'translate(-50%, -48%)',
              }}
              className="absolute z-10"
            >
              <TreasureChest
                status={treasureStatus}
                remainingKeys={remainingKeys}
                subjectName={subject.name}
                onUnlock={onUnlockTreasure}
                onViewAchievement={onViewAchievement}
              />
            </div>
          );
        })()}
      </div>

      {/* Mobile Vertical Adventure Path */}
      <div className="md:hidden relative flex flex-col items-center gap-5 py-3 z-10">
        <div
          className="absolute top-8 bottom-8 left-1/2 -translate-x-1/2 w-1 border-l-4 border-dotted border-amber-300/60 pointer-events-none"
          aria-hidden="true"
        />
        {subject.units.map((unit, idx) => (
          <div key={unit.id} className="relative z-10">
            <UnitCheckpoint
              unit={unit}
              displayTitle={chapterTitles[idx] || unit.title}
              progress={progress.units[unit.id]}
              isCurrent={unit.id === currentUnitId}
              onSelect={() => onSelectCheckpoint(unit)}
            />
          </div>
        ))}
        <div className="relative z-10 pt-2">
          <TreasureChest
            status={treasureStatus}
            remainingKeys={remainingKeys}
            subjectName={subject.name}
            onUnlock={onUnlockTreasure}
            onViewAchievement={onViewAchievement}
          />
        </div>
      </div>
    </div>
  );
};
