import { useEffect, useState } from "react";
import { api, type Dashboard, type Row } from "./api";
import { HeroArt, Medal, Tile } from "./Kuest";
import { Person, looks } from "./People";
import { Bars, Empty, label } from "./ui";

const islands = ["Sets Bay", "Algebra Volcano", "Geometry Jungle", "Trigonometry Cave"];

export function Overview({ data, lists }: { data: Dashboard; lists: string[] }) {
  const student = data.role === "student";
  const results = (data.results ?? []) as Row[];
  const avg = results.length ? Math.round(results.reduce((t, r) => t + Number(r.percentage), 0) / results.length) : 0;
  const rank = !results.length ? "Explorer" : avg > 70 ? "Master" : avg >= 50 ? "Rising" : "Beginner";
  const [quest, setQuest] = useState<{ done?: number[]; keys?: number; coins?: number }>({});
  const [error, setError] = useState("");
  useEffect(() => { if (student) api.quest().then(setQuest).catch(() => setError("Quest progress could not load.")); }, [student]);
  const start = student ? "courses" : lists[0];

  return (
    <>
      <section className="panel mb-5">
        <div className="p-6"><h2 className="title text-2xl">Learn, Play and Grow!</h2>
          <p className="my-3 text-slate-600">{student ? "Pass your chapter tests and collect treasure on the islands." : data.school ?? "All institutions"}</p>
          {student && <a href="#rewards" className="mr-3 inline-flex min-h-11 items-center rounded-full border border-ink px-5 font-semibold">View Rewards</a>}
          {start && <a href={`#${start}`} className="btn inline-flex items-center">Get Started</a>}
        </div>
        <div className="art"><HeroArt /></div>
      </section>
      <h2 className="mb-2 font-bold">Overview</h2>
      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <div className="card text-center"><div className="mx-auto h-20 w-20 overflow-hidden rounded-full border-4 border-[#f4a62a] bg-cyan"><Person {...looks[0]} width={72} /></div><b>{data.name ?? "Admin"}</b><p className="text-xs text-slate-500">{label(data.role)}</p></div>
        <div className="card text-center"><Medal color={results.length && avg > 70 ? "#f4a62a" : "#a9b4c8"} /><p className="text-lg font-bold text-[#e58a12]">{"results" in data ? rank.toUpperCase() : label(data.role).toUpperCase()}</p></div>
        <div className="card"><b>Performance</b>{results.length ? <><p className="my-2 text-4xl font-bold text-violet">{avg}%</p><progress className="w-full accent-violet" max={100} value={avg} aria-label="Average score" /><p className="text-xs">Average of {results.length} attempts</p></> : <p className="mt-3 text-slate-500">No scores yet.</p>}</div>
      </div>
      <h2 className="mb-2 font-bold">{student ? "Mini Games" : "Modules"}</h2>
      <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {student ? islands.map((n, i) => <Tile key={n} i={i} title={n} note={quest.done?.includes(i) ? "Cleared" : "Not cleared yet"} href="#treasure_quest" />)
          : lists.map((k, i) => <Tile key={k} i={i} title={label(k)} note={`${(data[k] as Row[]).length} records`} href={`#${k}`} />)}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {"results" in data && <section className="card"><h2 className="mb-3 font-bold">Results</h2>{results.length ? <Bars rows={results.slice(0, 6)} /> : <Empty text="No results yet." />}</section>}
        {student && <section className="card"><h2 className="mb-3 font-bold">Quest Progress</h2>{error && <p role="alert">{error}</p>}
          <p>🗺️ Islands cleared: <b>{quest.done?.length ?? 0} / 4</b></p><progress className="my-2 w-full accent-[#f4a62a]" max={4} value={quest.done?.length ?? 0} aria-label="Islands cleared" />
          <p>🪙 Coins: <b>{quest.coins ?? 0}</b></p><p>🔑 Keys: <b>{quest.keys ?? 0}</b></p></section>}
      </div>
    </>
  );
}
