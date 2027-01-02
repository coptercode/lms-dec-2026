import type { Dashboard, Role } from "./api";
import { TreasureQuestCard } from "./TreasureQuest";
import { Badge } from "./Badge";
import { DataTable, Empty, label } from "./ui";
import { groups, moduleKeys } from "./modules/catalog";
const priorities: Record<Role,string[]> = {
 STUDENT:["subjects","learning","examinations","assignments","attendance","video-learning","calendar","library"],
 TEACHER:["subjects","curriculum","learning","assignments","assessment","attendance","analytics","calendar"],
 PARENT:["guardian-links","dashboards","attendance","communication","calendar"],
 SCHOOL_ADMIN:["users","faculty","curriculum","attendance","invitations","analytics","exports"],
 COORDINATOR:["curriculum","faculty","assessment","learning","interventions","analytics","exports"],
 SUPER_ADMIN:["platform","users","curriculum","analytics","support","auth"],
 CONTENT_REVIEWER:["curriculum","learning","ai"], SUPPORT:["support","auth","data-requests"]
};
export function orderedModules(role:Role, roles:Role[]) {const keys=moduleKeys(roles).filter(k=>!["live","billing"].includes(k));if(role==="TEACHER"&&!keys.includes("subjects"))keys.push("subjects");return [...priorities[role].filter(k=>keys.includes(k)),...keys.filter(k=>!priorities[role].includes(k))];}
const headings:Record<Role,string>={STUDENT:"Your learning journey",TEACHER:"Teaching workspace",PARENT:"Your child's learning journey",SCHOOL_ADMIN:"School administration",COORDINATOR:"Academic coordination",SUPER_ADMIN:"Platform administration",CONTENT_REVIEWER:"Content review",SUPPORT:"Support workspace"};
const sections:Record<Role,string[]>={STUDENT:["subjects","assessments","assignments","attendance","lessons","results","live_classes"],TEACHER:["members"],PARENT:["learners","results","attendance","feedback","practicals"],SCHOOL_ADMIN:["classes","members"],COORDINATOR:["syllabi"],SUPER_ADMIN:["schools","members","classes"],CONTENT_REVIEWER:["syllabi"],SUPPORT:["tickets"]};
export function Overview({data,lists}:{data:Dashboard;lists:string[]}) {
 const keys=orderedModules(data.role,data.roles); const student=data.role==="STUDENT";
 const visible=[...sections[data.role].filter(k=>lists.includes(k)),...lists.filter(k=>!sections[data.role].includes(k))];
 return <div className="space-y-5"><section className="card"><h2 className="title text-2xl">{headings[data.role]}</h2><p className="mt-2">Welcome, {data.name}. {data.school??""}</p></section>
 {Object.keys(data.stats).length>0&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(data.stats).filter(([,v])=>v===null||typeof v!=="object").map(([k,v])=><div className="card" key={k}><p className="text-sm text-slate-600">{label(k)}</p><strong className="text-2xl">{v??"—"}{["videoCompletion","completionRate"].includes(k)&&v!=null?"%":""}</strong></div>)}</div>}
 <section><h2 className="font-bold mb-3">{student?"Continue learning":"Quick access"}</h2><div className="ws-hub-grid">{student&&<a className="ws-module" href="#courses"><Badge name="courses" className="ws-icon"/><h3>My courses</h3><p>Open chapters and track progression.</p></a>}{keys.slice(0,student?8:7).map(k=><a key={k} className="ws-module" href={`#module/${k}`}><Badge name={k} className="ws-icon"/><h3>{groups[k].title}</h3><p>{groups[k].description}</p></a>)}</div></section>
 {student&&<TreasureQuestCard studentId={data.userId}/>}
 {visible.map(k=><section key={k} className="card"><div className="flex justify-between items-center mb-3"><h2 className="font-bold">{label(k)}</h2><a className="ws-link" href={k==="lessons"?"#module/learning":k==="videos"?"#module/video-learning":`#${k}`}>View all →</a></div>{data.sections[k].length?<DataTable rows={data.sections[k].slice(0,4)} search=""/>:<Empty text={`No ${label(k).toLowerCase()} available yet.`}/>}</section>)}
 </div>;
}
