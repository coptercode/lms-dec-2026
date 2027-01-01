import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { Logo } from "./Art";
import { ClassGroup, Person, looks, roleLabels } from "./People";
import { Overview } from "./Overview";
import { SideList } from "./Kuest";
import { api, ApiError, AUTH_EXPIRED, hasSession, type Dashboard } from "./api";
import { DataTable, Loading, Notice, label } from "./ui";
import { Courses, Reviews } from "./Features";
import { TreasureQuest } from "./TreasureQuest";
import { WorkspaceHub, ModulePage, PublicAccount } from "./modules/Workspace";
import { groups, moduleKeys } from "./modules/catalog";

const icons: Record<string, string> = { overview: "🏠", courses: "📚", treasure_quest: "🗺️", reviews: "🔓", results: "🏆", attendance: "📅", rewards: "🎁", classes: "🏫", members: "👥", lessons: "📝", schools: "🎓" };
const tips: Record<string, string> = { courses: "One chapter at a time. You've got this!", treasure_quest: "Explore the islands and collect your keys.", reviews: "Help a student take the next step.", results: "See how the learning is going.", attendance: "Showing up counts.", rewards: "Treasures earned so far." };

function App() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(location.hash.slice(1) || "overview");
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [accountAccess, setAccountAccess] = useState(false);

  async function load() {
    try { if (!hasSession()) { setData(null); return; } const dashboard = await api.dashboard(); if (hasSession()) { setData(dashboard); setError(""); } }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) { setData(null); setError("Session expired. Please sign in again."); }
      else setError((e as Error).message + ". Check that the backend is running.");
    } finally { setLoading(false); }
  }
  useEffect(() => {
    void load();
    const expired = () => { setData(null); setLoading(false); };
    addEventListener(AUTH_EXPIRED, expired);
    const go = () => { setPage(location.hash.slice(1) || "overview"); setSearch(""); setMenu(false); };
    addEventListener("hashchange", go);
    return () => { removeEventListener("hashchange", go); removeEventListener(AUTH_EXPIRED, expired); };
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signingIn) return;
    const form = new FormData(event.currentTarget);
    setSigningIn(true); setError("");
    try {
      if (challenge) { await api.verifyMfa(challenge, String(form.get("code"))); setChallenge(null); }
      else {
        const result = await api.login({ email: String(form.get("email")), password: String(form.get("password")) });
        if ("mfaRequired" in result) { setChallenge(result.challengeToken); return; }
      }
      location.hash = ""; await load();
    } catch (e) { setError((e as Error).message); }
    finally { setSigningIn(false); }
  }

  if (loading) return <main className="p-8"><Loading /></main>;
  if (!data && accountAccess) return <main className="mx-auto max-w-3xl p-5"><PublicAccount back={()=>setAccountAccess(false)}/></main>;
  if (!data) return (
    <main className="mx-auto grid min-h-screen max-w-5xl place-items-center p-4">
      <div className="stars" />
      <div className="panel w-full">
        <form onSubmit={login} className="space-y-4 p-8">
          <h1 className="title text-5xl">LearnSphere<span>Learn every day</span></h1>
          <p>Classes 9 to 12. Sign in to continue.</p>
          <Notice text={error} />
          {challenge ? <><label className="block">Authenticator code<input className="field" name="code" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required /></label><button type="button" className="underline" onClick={() => {setChallenge(null);setError("");}}>Back to sign in</button></> : <>
          <label className="block">Email<input className="field" name="email" type="email" autoComplete="username" required /></label>
          <label className="block">Password<input className="field" name="password" type="password" autoComplete="current-password" required /></label></>}
          <button className="btn w-full" disabled={signingIn}>{signingIn ? "Please wait…" : challenge ? "Verify code" : "Sign in"}</button>
        {!challenge && <button type="button" className="ws-link" onClick={()=>setAccountAccess(true)}>Create an account, accept invitation or reset password</button>}
        </form>
        <div className="art"><ClassGroup /></div>
      </div>
    </main>
  );

  const lists = Object.keys(data.sections);
  const extra = data.role === "STUDENT" ? ["courses", "treasure_quest"] : ["TEACHER", "COORDINATOR", "SCHOOL_ADMIN"].includes(data.role) || (data.role === "SUPER_ADMIN" && data.school) ? ["reviews"] : [];
  const keys = moduleKeys(data.roles);
  const pages = ["overview", ...extra, "workspace", ...lists];
  const activeModule = page.startsWith("module/") && keys.includes(page.slice(7)) ? page.slice(7) : null;
  const current = activeModule ? "workspace" : pages.includes(page) ? page : "overview";
  const title = activeModule ? groups[activeModule].title : current==="workspace" ? "All modules" : label(current);
  const side = lists.filter((k) => k !== "results").slice(0, 2); // any list the API returns shows up automatically

  return (
    <div className="min-h-screen md:flex md:flex-wrap xl:flex-nowrap">
      <div className="stars" />
      <aside className="border-r border-slate-200 bg-white p-4 md:w-60 md:shrink-0">
        <div className="flex items-center justify-between"><span className="flex items-center gap-2 font-display text-2xl"><Logo className="h-9 w-9" />LearnSphere</span>
          <button className="min-h-11 md:hidden" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button></div>
        <nav className={`${menu ? "block" : "hidden"} mt-4 space-y-1 md:block`}>
          {pages.map((p) => <a key={p} href={`#${p}`} aria-current={p === current ? "page" : undefined} className={`block rounded-full px-4 py-2 transition hover:bg-cyan ${p === current ? "bg-violet font-semibold text-white" : ""}`}><span aria-hidden="true" className="mr-2">{icons[p] ?? "✨"}</span>{p==="workspace"?"All modules":label(p)}</a>)}
        <div className="ws-side-modules"><p className="ws-nav-label">Learning & workspaces</p>{keys.filter(k=>!["live","billing"].includes(k)).map(k=><a key={k} href={"#module/"+k} aria-current={activeModule===k?"page":undefined} className={activeModule===k?"ws-nav active":"ws-nav"}><span>{groups[k].icon}</span>{groups[k].title}</a>)}</div>
        </nav>
        <div className="mt-8 hidden rounded-2xl bg-cyan p-4 text-center md:block"><img src="/art/rocket.png" alt="" className="mx-auto h-20 w-20" /><b>Keep going!</b><p className="text-xs">Small steps every day.</p></div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <header className="mb-6 flex flex-wrap items-center gap-3">
          <div className="mr-auto"><p className="text-sm">{roleLabels[data.role]} / {title}</p><h1 className="font-display text-3xl">{title}</h1></div>
          {current !== "overview" && current !== "reviews" && current !== "treasure_quest" && current !== "workspace" && <input className="field max-w-xs" type="search" aria-label="Search this page" placeholder="Search this page" value={search} onChange={(e) => setSearch(e.target.value)} />}
          <details className="relative"><summary className="btn flex cursor-pointer list-none items-center">{data.name ?? roleLabels[data.role]}</summary>
            <div className="card absolute right-0 z-10 mt-2 w-56"><p>{data.school}</p><button className="btn mt-3" onClick={() => api.logout().catch((e) => setError(e.message)).finally(() => { location.hash = ""; setData(null); })}>Sign out</button></div></details>
        </header>
        <Notice text={error} />
        {data.warnings.length > 0 && <Notice text={data.warnings.join(" · ")} />}
        {current !== "overview" && current !== "treasure_quest" && current !== "workspace" && (
          <div className="card mb-4 flex items-center gap-4 overflow-hidden py-0">
            <Person {...looks[pages.indexOf(current) % looks.length]} width={96} className="mt-3 shrink-0" />
            <p className="py-4 font-semibold">{icons[current] ?? "✨"} {tips[current] ?? "Everything in one place."}</p>
          </div>
        )}
        {current === "overview" && <><a href="#workspace" className="ws-dashboard-link">Explore all learning and management modules <span>→</span></a><Overview data={data} lists={lists} /></>}
        {current === "workspace" && (activeModule ? <ModulePage key={activeModule} module={activeModule} data={data}/> : <WorkspaceHub roles={data.roles}/>)}
        {current === "courses" && <Courses search={search} onChange={load} />}
        {current === "reviews" && <Reviews role={data.role} />}
        {current === "treasure_quest" && data.role === "STUDENT" && <TreasureQuest studentId={data.userId} />}
        {lists.includes(current) && <section className="card"><DataTable key={current} rows={data.sections[current]} search={search} /></section>}
      </main>
      {current === "overview" && side.length > 0 && (
        <aside className="border-l border-slate-200 bg-white p-4 xl:w-72 xl:shrink-0">{side.map((k) => <SideList key={k} title={label(k)} rows={data.sections[k]} />)}</aside>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
