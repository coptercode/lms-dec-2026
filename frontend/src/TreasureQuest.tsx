import { useEffect, useState } from "react";

const STORAGE_KEY = "learnsphere.treasurequest.practice.v2";
const QUEST_URL = `${import.meta.env.BASE_URL}quest.html`;
const ART_URL = `${import.meta.env.BASE_URL}quest-art/`;
const UNIT_IDS = ["geometry", "motion"] as const;
const LEVEL_COUNT = 5;
type PracticeProgress = { cleared: number; coins: number; keys: number };

function storageKey(studentId: string) { return `${STORAGE_KEY}:${studentId}`; }
function questUrl(studentId: string) { return `${QUEST_URL}?student=${encodeURIComponent(studentId)}`; }
function readPracticeProgress(studentId: string): PracticeProgress {
  const empty = { cleared: 0, coins: 0, keys: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(studentId)) || "null");
    if (!raw || raw.version !== 2 || !Array.isArray(raw.explorers)) return empty;
    const progress = raw.progress;
    if (progress && Array.isArray(progress.done) && Number.isFinite(progress.coins) && Number.isFinite(progress.keys)) return { cleared: progress.done.length, coins: progress.coins, keys: progress.keys };
    const explorer = raw.explorers.find((entry: { id?: string } | null) => entry?.id === raw.active);
    if (!explorer) return empty;
    let cleared = 0;
    let keys = 0;
    for (const id of UNIT_IDS) {
      const levels = explorer.units?.[id]?.levels;
      const count = Array.from({ length: LEVEL_COUNT }, (_, i) => levels?.[i]?.passed === true).filter(Boolean).length;
      cleared += count;
      if (count === LEVEL_COUNT) keys++;
    }
    return { cleared, coins: cleared * 100, keys };
  } catch {
    return empty;
  }
}

export function TreasureQuestCard({ studentId }: { studentId: string }) {
  const [progress, setProgress] = useState(() => readPracticeProgress(studentId));
  useEffect(() => {
    const update = () => setProgress(readPracticeProgress(studentId));
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey(studentId) || event.key === null) update();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", update);
    update();
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", update);
    };
  }, [studentId]);

  return (
    <section aria-labelledby="treasure-quest-title" className="mb-5 overflow-hidden rounded-3xl border-2 border-[#ddb256] bg-[#073b51] text-white shadow-sm">
      <div className="grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="relative min-h-44 overflow-hidden">
          <img src={ART_URL + "map.png"} alt="Five tropical islands connected by an adventure route" className="h-full w-full object-cover" />
        </div>
        <div className="flex flex-col justify-center gap-3 p-5 lg:p-7">
          <div className="flex items-center gap-3">
            <img src={ART_URL + "parrot.png"} alt="" className="h-20 w-20 shrink-0 object-contain" />
            <div>
              <p className="text-xs font-semibold text-[#a8ecdf]">Five islands per unit</p>
              <h2 id="treasure-quest-title" className="font-display text-2xl font-extrabold text-[#ffdf88]">Treasure Quest</h2>
              <p className="text-sm text-[#d7f0ed]">Solve puzzles, conquer islands and discover your treasure.</p>
            </div>
          </div>
          <a href="#treasure_quest" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#ffe8a6] bg-[#ffce60] px-4 py-2 font-bold text-[#193c43] hover:bg-[#ffe08a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            {progress.cleared ? "Continue expedition" : "Start expedition"} &rarr;
          </a>
          <div className="grid grid-cols-3 gap-2 border-t border-white/20 pt-3 text-center" aria-label="Local practice progress">
            <div><strong className="block text-xl text-[#ffe091]">{progress.cleared}/{UNIT_IDS.length * LEVEL_COUNT}</strong><span className="text-xs text-[#c9e5e3]">Islands</span></div>
            <div><strong className="block text-xl text-[#ffe091]">{progress.coins}</strong><span className="text-xs text-[#c9e5e3]">Coins</span></div>
            <div><strong className="block text-xl text-[#ffe091]">{progress.keys}</strong><span className="text-xs text-[#c9e5e3]">Keys</span></div>
          </div>
          <p className="text-xs text-[#c9e5e3]">Local practice progress for this learner on this device. Keys are not exam lifelines.</p>
        </div>
      </div>
    </section>
  );
}

export function TreasureQuest({ studentId }: { studentId: string }) {
  const url = questUrl(studentId);
  return (
    <section aria-label="Treasure Quest practice games" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Five mini-games per unit · Unlimited retries · Practice mode</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-[#c29e4c] bg-white px-4 py-2 text-sm font-semibold text-[#183c45] hover:bg-[#fff4d7]">Open in new tab</a>
      </div>
      <iframe
        title="Treasure Quest island expeditions"
        src={url}
        className="block h-[82dvh] min-h-[520px] w-full rounded-3xl border-2 border-[#d9ae56] bg-[#073b51]"
      />
    </section>
  );
}
