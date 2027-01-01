import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { Logo } from "./Art";
import { ClassGroup, Person, looks } from "./People";
import { Overview } from "./Overview";
import { SideList } from "./Kuest";
import { api, ApiError, type Dashboard, type Row } from "./api";
import { DataTable, Loading, Notice, label } from "./ui";
import { Courses, Reviews } from "./Features";
import { TreasureQuest } from "./TreasureQuest";

const icons: Record<string, string> = { overview: "🏠", courses: "📚", treasure_quest: "🗺️", reviews: "🔓", results: "🏆", attendance: "📅", rewards: "🎁", classes: "🏫", members: "👥", lessons: "📝", schools: "🎓" };
const tips: Record<string, string> = { courses: "One chapter at a time. You've got this!", treasure_quest: "Explore the islands and collect your keys.", reviews: "Help a student take the next step.", results: "See how the learning is going.", attendance: "Showing up counts.", rewards: "Treasures earned so far." };

function App() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(location.hash.slice(1) || "overview");
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState(false);

  async function load() {
    try { setData(await api.dashboard()); setError(""); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) setData(null);
      else setError((e as Error).message + ". Check that the backend is running.");
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
    const go = () => { setPage(location.hash.slice(1) || "overview"); setSearch(""); setMenu(false); };
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await api.login(Object.fromEntries(new FormData(event.currentTarget))); location.hash = ""; await load(); }
    catch (e) { setError((e as Error).message); }
  }

  if (loading) return <main className="p-8"><Loading /></main>;
  if (!data) return (
    <main className="mx-auto grid min-h-screen max-w-5xl place-items-center p-4">
      <div className="stars" />
      <div className="panel w-full">
        <form onSubmit={login} className="space-y-4 p-8">
          <h1 className="title text-5xl">LearnSphere<span>Learn every day</span></h1>
          <p>Classes 9 to 12. Sign in to continue.</p>
          <Notice text={error} />
          <label className="block">Email<input className="field" name="email" type="email" autoComplete="username" required /></label>
          <label className="block">Password<input className="field" name="password" type="password" autoComplete="current-password" required /></label>
          <button className="btn w-full">Sign in</button>
        </form>
        <div className="art"><ClassGroup /></div>
      </div>
    </main>
  );

  const lists = Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k]) => k);
  const extra = data.role === "student" ? ["courses", "treasure_quest"] : data.role === "teacher" ? ["reviews"] : [];
  const pages = ["overview", ...extra, ...lists];
  const current = pages.includes(page) ? page : "overview"; // role-based route guard
  const side = lists.filter((k) => k !== "results").slice(0, 2); // any list the API returns shows up automatically

  return (
    <div className="min-h-screen md:flex md:flex-wrap xl:flex-nowrap">
      <div className="stars" />
      <aside className="border-r border-slate-200 bg-white p-4 md:w-60 md:shrink-0">
        <div className="flex items-center justify-between"><span className="flex items-center gap-2 font-display text-2xl"><Logo className="h-9 w-9" />LearnSphere</span>
          <button className="min-h-11 md:hidden" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button></div>
        <nav className={`${menu ? "block" : "hidden"} mt-4 space-y-1 md:block`}>
          {pages.map((p) => <a key={p} href={`#${p}`} aria-current={p === current ? "page" : undefined} className={`block rounded-full px-4 py-2 transition hover:bg-cyan ${p === current ? "bg-violet font-semibold text-white" : ""}`}><span aria-hidden="true" className="mr-2">{icons[p] ?? "✨"}</span>{label(p)}</a>)}
        </nav>
        <div className="mt-8 hidden rounded-2xl bg-cyan p-4 text-center md:block"><img src="/art/rocket.png" alt="" className="mx-auto h-20 w-20" /><b>Keep going!</b><p className="text-xs">Small steps every day.</p></div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <header className="mb-6 flex flex-wrap items-center gap-3">
          <div className="mr-auto"><p className="text-sm">{label(data.role)} / {label(current)}</p><h1 className="font-display text-3xl">{label(current)}</h1></div>
          {current !== "overview" && current !== "reviews" && current !== "treasure_quest" && <input className="field max-w-xs" type="search" aria-label="Search this page" placeholder="Search this page" value={search} onChange={(e) => setSearch(e.target.value)} />}
          <details className="relative"><summary className="btn flex cursor-pointer list-none items-center">{data.name ?? label(data.role)}</summary>
            <div className="card absolute right-0 z-10 mt-2 w-56"><p>{data.school}</p><button className="btn mt-3" onClick={() => api.logout().then(() => { location.hash = ""; setData(null); }).catch((e) => setError(e.message))}>Sign out</button></div></details>
        </header>
        <Notice text={error} />
        {current !== "overview" && current !== "treasure_quest" && (
          <div className="card mb-4 flex items-center gap-4 overflow-hidden py-0">
            <Person {...looks[pages.indexOf(current) % looks.length]} width={96} className="mt-3 shrink-0" />
            <p className="py-4 font-semibold">{icons[current] ?? "✨"} {tips[current] ?? "Everything in one place."}</p>
          </div>
        )}
        {current === "overview" && <Overview data={data} lists={lists} />}
        {current === "courses" && <Courses search={search} onChange={load} />}
        {current === "reviews" && <Reviews />}
        {current === "treasure_quest" && data.role === "student" && <TreasureQuest />}
        {lists.includes(current) && <section className="card"><DataTable key={current} rows={data[current] as Row[]} search={search} /></section>}
      </main>
      {current === "overview" && side.length > 0 && (
        <aside className="border-l border-slate-200 bg-white p-4 xl:w-72 xl:shrink-0">{side.map((k) => <SideList key={k} title={label(k)} rows={data[k] as Row[]} />)}</aside>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
