import { Badge } from "./Badge";
import { useState } from "react";
import type { Row } from "./api";
export const label = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
export const Empty = ({ text }: { text: string }) => <div className="py-6 text-center"><Badge name="folder" className="empty-badge"/><p>{text}</p></div>;
export const Loading = () => <div role="status" className="card space-y-3"><p>Loading your workspace…</p>{[1,2,3].map(n=><div key={n} className="h-4 rounded bg-slate-200 animate-pulse" style={{width:`${90-n*15}%`}}/>)}</div>;
export const Notice = ({ text }: { text: string }) => (text ? <p role="status" className="mb-4 rounded-2xl bg-cyan p-3 font-bold">{text}</p> : null);

export function DataTable({ rows, search }: { rows: Row[]; search: string }) {
  const [sort, setSort] = useState("");
  const columns = Object.keys(rows[0] ?? {}).filter((c) => c !== "grade_number");
  const shown = rows.filter((r) => Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase()));
  if (sort) shown.sort((a, b) => String(a[sort]).localeCompare(String(b[sort]), undefined, { numeric: true }));
  if (!shown.length) return <Empty text={search ? "No matches for your search." : "Nothing here yet."} />;
  return (
    <div className="overflow-x-auto"><table className="w-full text-left">
      <thead><tr>{columns.map((c) => <th key={c} className="border-b-2 border-violet p-2"><button className="cursor-pointer font-bold" onClick={() => setSort(c)}>{label(c)}</button></th>)}</tr></thead>
      <tbody>{shown.map((r, i) => <tr key={i} className="hover:bg-violet/10">{columns.map((c) => <td key={c} className="border-b border-violet/20 p-2">{typeof r[c]==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(String(r[c]))&&!Number.isNaN(Date.parse(String(r[c])))?new Date(String(r[c])).toLocaleString():String(r[c] ?? "—")}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export function Bars({ rows }: { rows: Row[] }) {
  return <div className="space-y-3">{rows.map((r, i) => (
    <div key={i}><div className="flex justify-between gap-3 text-sm"><span>{r.student}: {r.assessment}</span><b>{r.percentage}%</b></div>
      <progress className="h-3 w-full accent-violet" max={100} value={Number(r.percentage)} aria-label={`${r.student} ${r.assessment}`} /></div>))}</div>;
}
