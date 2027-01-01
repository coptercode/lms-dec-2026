import type { Dashboard } from "./api";
import { TreasureQuestCard } from "./TreasureQuest";
import { HeroArt, Medal, Tile } from "./Kuest";
import { Person, looks, roleLabels } from "./People";
import { Bars, Empty, label } from "./ui";


export function Overview({ data, lists }: { data: Dashboard; lists: string[] }) {
  const student = data.role === "STUDENT";
  const results = data.results;
  const avg = results.length ? Math.round(results.reduce((t, r) => t + Number(r.percentage), 0) / results.length) : 0;
  const rank = results.length ? "Results released" : "Explorer";
  const start = student ? "courses" : lists[0];

  return (
    <>
      <section className="panel mb-5">
        <div className="p-6"><h2 className="title text-2xl">Learn, Play and Grow!</h2>
          <p className="my-3 text-slate-600">{student ? "Learn your chapters, practise on the islands and track your progress." : data.school ?? "All institutions"}</p>
          {student && lists.includes("rewards") && <a href="#rewards" className="mr-3 inline-flex min-h-11 items-center rounded-full border border-ink px-5 font-semibold">View Rewards</a>}
          {start && <a href={`#${start}`} className="btn inline-flex items-center">Get Started</a>}
        </div>
        <div className="art"><HeroArt /></div>
      </section>
      <h2 className="mb-2 font-bold">Overview</h2>
      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <div className="card text-center"><div className="mx-auto h-20 w-20 overflow-hidden rounded-full border-4 border-[#f4a62a] bg-cyan"><Person {...looks[0]} width={72} /></div><b>{data.name}</b><p className="text-xs text-slate-500">{roleLabels[data.role]}</p></div>
        <div className="card text-center"><Medal color={results.length ? "#f4a62a" : "#a9b4c8"} /><p className="text-lg font-bold text-[#e58a12]">{student ? rank.toUpperCase() : roleLabels[data.role].toUpperCase()}</p></div>
        <div className="card"><b>Performance</b>{results.length ? <><p className="my-2 text-4xl font-bold text-violet">{avg}%</p><progress className="w-full accent-violet" max={100} value={avg} aria-label="Average score" /><p className="text-xs">Average of {results.length} released assessment scores</p></> : <p className="mt-3 text-slate-500">No scores yet.</p>}</div>
      </div>
      {Object.keys(data.stats).length > 0 && <div className="mb-5 grid gap-3 sm:grid-cols-3">{Object.entries(data.stats).map(([key,value]) => <div className="card" key={key}><p className="text-xs text-slate-500">{label(key)}</p><strong className="text-2xl">{value ?? "—"}{key === "videoCompletion" || key === "completionRate" ? "%" : ""}</strong></div>)}</div>}
      <TreasureQuestCard studentId={student ? data.userId : `practice-${data.userId}`} />
      {!student && <>
        <h2 className="mb-2 font-bold">Modules</h2>
        <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
          {lists.map((k, i) => <Tile key={k} i={i} title={label(k)} note={`${data.sections[k].length} records`} href={`#${k}`} />)}
        </div>
      </>}
      <div className="grid gap-4">
        {student && <section className="card"><h2 className="mb-3 font-bold">Results</h2>{results.length ? <Bars rows={results.slice(0, 6)} /> : <Empty text="No results yet." />}</section>}

      </div>
    </>
  );
}
