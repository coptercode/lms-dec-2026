import type { Row } from "./api";
import { Person, looks } from "./People";

const img = (n: string, x: number, y: number, size: number) => <image href={`/art/${n}.png`} x={x} y={y} width={size} height={size} />;
export const HeroArt = () => (
  <svg viewBox="0 0 420 220" className="h-full w-full" aria-hidden="true">
    <path d="M60 40C130-20 250 40 330 20s100 80 60 140-140 70-240 45S10 90 60 40Z" fill="#dcecfa" />
    {img("s1", 90, 50, 130)}{img("s0", 195, 55, 130)}{img("game", 150, 120, 100)}{img("trophy", 300, 75, 95)}{img("rocket", 295, 0, 75)}{img("gem", 40, 120, 60)}{img("star", 55, 25, 55)}{img("gift", 345, 160, 55)}
  </svg>
);
export const Medal = ({ color, size = 90 }: { color: string; size?: number }) => (
  <img src={color === "#f4a62a" ? "/art/gold.png" : "/art/medal.png"} width={size} height={size} alt="" className="mx-auto" />
);
const art = ["puzzle", "volcano", "ruler", "trophy"];
export function Tile({ i, title, note, href }: { i: number; title: string; note: string; href: string }) {
  return (
    <a href={href} className={`t${i % 4} relative block min-h-36 overflow-hidden rounded-2xl p-4 text-white transition hover:-translate-y-1`}>
      <b className="block max-w-[75%] capitalize">{title}</b><span className="text-xs">{note}</span>
      <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 text-xs font-bold text-ink">🎮 Open</span>
      <img src={`/art/${art[i % 4]}.png`} alt="" className="absolute right-1 bottom-1 h-20 w-20 drop-shadow-lg" />
    </a>
  );
}
export function SideList({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section className="mb-5"><h2 className="mb-2 font-bold capitalize">{title}</h2>
      {!rows.length && <p className="text-slate-500">Nothing yet.</p>}
      {rows.slice(0, 8).map((r, i) => {
        const primary = ["name", "title", "assessment", "learner", "student"].find(k => r[k] != null);
        const main = String(primary ? r[primary] : Object.values(r)[0] ?? "Record");
        const rest = Object.entries(r).filter(([k,v]) => k !== primary && v != null).map(([,v]) => String(v));
        return (
          <div key={i} className="mb-2 flex items-center gap-2">
            <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-cyan"><Person {...looks[i % 4]} width={36} /></span>
            <span className="min-w-0"><b className="block truncate">{main}</b><span className="block truncate text-xs text-slate-500">{rest.join(" · ")}</span></span>
          </div>);
      })}
    </section>
  );
}
