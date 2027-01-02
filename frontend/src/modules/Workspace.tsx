import { Badge } from "../Badge";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, request, requestFile, type Dashboard, type Role } from "../api";
import { available, groups, groupOf, moduleKeys, operationName, operations, pathFields, isFile, type Field, type Operation } from "./catalog";
import { LearnerExperience } from "./LearnerExperience";

const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, c=>c.toUpperCase());
export type Dict = Record<string, any>;
export function record(v: unknown): Dict { return v !== null && typeof v === "object" && !Array.isArray(v) ? v as Dict : {}; }
export function rows(v: unknown, ...keys: string[]): Dict[] {
  if (Array.isArray(v)) return v.filter(x=>x && typeof x==="object");
  const d=record(v); for (const k of keys.length ? keys : ["items","lectures","materials","courses","sessions","channels","messages","events","classes","learners","tasks"]) if (Array.isArray(d[k])) return d[k];
  return [];
}
export function safeLink(v: unknown): string | undefined {
  if (typeof v!=="string") return;
  try { const u=new URL(v); if (u.protocol==="https:" || u.protocol==="http:") return u.href; } catch { /* non-URL */ }
}
export function download(blob: Blob, name: string) { const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),5000); }
export function ErrorText({text}:{text:string}) { return text ? <div role="alert" className="ws-error">{text}</div> : null; }
const technical = (k:string) => /(^id$|^topicKey$|^tenantId$|^createdBy$|^updatedBy$|^deletedAt$|^__|^storage|^apiPath$)/i.test(k)||/Ids?$/.test(k);
const sensitive=/^(correctAnswer|correctAnswerJson|correctOptionIndex|answersJson|reviewFlagsJson|password|passwordHash|accessToken|refreshToken|challengeToken|tokenHash|secretHash|storageKey|uploadUrl|downloadUrl|qrCodeDataUrl)$/i;
function GradeRules({rules}:{rules:unknown[]}) {
 const [selected,setSelected]=useState(0); const list=rules.map(record); const current=list[Math.min(selected,list.length-1)]??{};
 const subjects=Array.isArray(current.subjects)?current.subjects:[];
 return <section className="space-y-3"><div className="flex flex-wrap gap-2" aria-label="Grade rules">{list.map((r,i)=><button key={i} type="button" className={i===selected?"btn":"ws-secondary"} onClick={()=>setSelected(i)}>{String(r.gradeName??r.gradeNumber??r.grade??r.className??`Rule ${i+1}`)}</button>)}</div><div className="card"><Value value={Object.fromEntries(Object.entries(current).filter(([k])=>k!=="subjects"))}/></div><div className="ws-record-grid">{subjects.map((item:unknown,i:number)=>{const r=record(item);return <article className="ws-record" key={i}><Badge name={String(r.subjectName??r.name??r.subjectCode??"")} className="ws-icon"/><h3 className="font-semibold">{String(r.subjectName??r.name??r.subjectCode??`Subject ${i+1}`)}</h3><Value value={r}/></article>})}</div></section>;
}
function Value({value,depth=0}:{value:unknown;depth?:number}) {
  if (value==null) return <span className="text-slate-400">—</span>;
  if (typeof value==="boolean") return <span>{value?"Yes":"No"}</span>;
  if (typeof value==="string" || typeof value==="number") return <span className="break-words whitespace-pre-wrap">{String(value)}</span>;
  if (depth>=7) return <span>Nested details available from the server record.</span>;
  if (Array.isArray(value)) return value.length ? <div className="ws-nested-grid">{value.map((v,i)=><div key={i} className="ws-value"><Value value={v} depth={depth+1}/></div>)}</div>:<span className="text-slate-500">No entries</span>;
  return <dl className="ws-details">{Object.entries(record(value)).filter(([k])=>!sensitive.test(k)&&!technical(k)).map(([k,v])=><div key={k} className={v!==null&&typeof v==="object"?"ws-complex":undefined}><dt>{words(k)}</dt><dd><Value value={v} depth={depth+1}/></dd></div>)}</dl>;
}
export function Records({value,onPick}:{value:unknown;onPick?:(row:Dict)=>void}) {
  const list=Array.isArray(value)?value:rows(value);
  const [filter,setFilter]=useState("");
  if (value===undefined) return null;
  if (!list.length) {const obj=record(value);if(Array.isArray(obj.rules)&&obj.rules.some((r:unknown)=>Array.isArray(record(r).subjects)))return <GradeRules rules={obj.rules}/>;const nested=Object.entries(obj).filter(([k,v])=>!sensitive.test(k)&&!technical(k)&&Array.isArray(v));if(nested.length)return <div className="space-y-3">{Object.entries(obj).filter(([k,v])=>!sensitive.test(k)&&!technical(k)&&!Array.isArray(v)).length>0&&<div className="card"><Value value={Object.fromEntries(Object.entries(obj).filter(([,v])=>!Array.isArray(v)))}/></div>}{nested.map(([k,v])=><section key={k}><h3 className="font-semibold mb-2">{words(k)}</h3>{(v as unknown[]).length?<div className="ws-record-grid">{(v as unknown[]).map((item,i)=><article className="ws-record" key={i}><Value value={item}/></article>)}</div>:<p className="card">No entries</p>}</section>)}</div>;return <div className="card"><Value value={value}/></div>;}
  const filtered=list.filter(x=>Object.values(record(x)).some(v=>typeof v==="string"&&v.toLowerCase().includes(filter.toLowerCase())));
  return <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><b>{filtered.length} records</b><input className="field max-w-xs" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter records" aria-label="Filter records"/></div>
    <div className="ws-record-grid">{filtered.map((r,i)=>{const d=record(r);const title=d.title??d.fullName??d.name??d.subjectName??d.questionText??d.body??`Record ${i+1}`;return <article key={d.id??i} className="ws-record">
      <div className="flex items-start justify-between gap-2"><h3 className="font-semibold break-words">{String(title)}</h3>{d.status&&<span className="ws-chip">{words(String(d.status))}</span>}</div>
      {d.description&&<p className="text-slate-600 line-clamp-3">{String(d.description)}</p>}

      {onPick&&d.id&&<button type="button" className="ws-secondary" onClick={()=>onPick(d)}>Use record</button>}
      <details><summary className="cursor-pointer text-sm text-slate-600">Record details</summary><Value value={d}/></details>
    </article>})}</div>
  </div>;
}
const lookupPaths:Record<string,string>={boardId:"/curriculum/boards",classId:"/curriculum/classes",subjectId:"/curriculum/subjects",sectionId:"/curriculum/sections",academicYearId:"/curriculum/academic-years",syllabusVersionId:"/curriculum/syllabi?pageSize=100",versionId:"/curriculum/syllabi?pageSize=100"};
function RecordPicker({name,value,set,required}:{name:string;value:string;set:(v:string)=>void;required:boolean}) {
 const [items,setItems]=useState<Dict[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[manual,setManual]=useState(false);
 useEffect(()=>{let active=true;request(lookupPaths[name]).then(v=>{if(active)setItems(rows(v))}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[name]);
 return <>{manual?<input className="field" value={value} onChange={e=>set(e.target.value)} required={required}/>:<select className="field" value={value} onChange={e=>set(e.target.value)} required={required} disabled={loading}><option value="">{loading?"Loading options…":error?"Options unavailable":items.length?"Choose…":"No records available"}</option>{value&&!items.some(r=>r.id===value)&&<option value={value}>Previously selected record</option>}{items.filter(r=>r.id).map(r=><option key={r.id} value={r.id}>{String(r.name??r.title??r.label??r.code??r.level??r.id)}</option>)}</select>}{(error||manual)&&<button type="button" className="ws-link text-xs" onClick={()=>setManual(v=>!v)}>{manual?"Choose from list":"Advanced entry"}</button>}</>;
}
function FieldInput({name,f,value,set}:{name:string;f:Field;value:string;set:(v:string)=>void}) {
  const required=!f.optional && f.default===undefined;
  const label=words(name.replace(/Id$/,"")) || "Record";
  return <label className="ws-field">{label}{required&&<span className="text-red-600"> *</span>}
    {lookupPaths[name] ? <RecordPicker name={name} value={value} set={set} required={required}/> : f.type==="enum"||f.type==="boolean" ? <select className="field" value={value} onChange={e=>set(e.target.value)} required={required}><option value="">{f.default!==undefined?`Default: ${String(f.default)}`:"Choose…"}</option>{(f.type==="boolean"?["true","false"]:f.options??[]).map(v=><option key={v} value={v}>{words(v)}</option>)}</select>
    : ["object","array","unknown"].includes(f.type)?<><textarea className="field ws-json" rows={4} placeholder={f.type==="array"?"[]":f.type==="object"?"{}":"JSON value"} value={value} onChange={e=>set(e.target.value)} required={required}/>{f.type==="array"&&f.item?.type==="object"&&<small>Each item: {Object.keys(f.item.fields??{}).join(", ")}</small>}{f.type==="object"&&<small>Fields: {Object.keys(f.fields??{}).join(", ")}</small>}</>
    : <input className="field" value={value} onChange={e=>set(e.target.value)} required={required} type={/password|recoveryCode|otp|secret/i.test(name)?"password":f.type==="number"?"number":f.type==="email"?"email":f.type==="date"?"date":f.type==="datetime"?"datetime-local":f.type==="url"?"url":"text"} min={f.type==="number"?f.min:undefined} max={f.type==="number"?f.max:undefined} step={f.type==="number"?(f.integer?"1":"any"):undefined} minLength={f.type==="string"?f.min:undefined} maxLength={f.type==="string"?f.max:undefined} placeholder={f.type==="uuid"?"Record ID":f.default!==undefined?String(f.default):undefined} autoComplete="off"/>}
  </label>;
}
export function parseFields(fields:Record<string,Field>, values:Record<string,string>) {
  const result:Dict={};
  for (const [k,f] of Object.entries(fields)) {
    const v=values[k]; if (v===undefined||v==="") { if (!f.optional && f.default===undefined) throw new Error(`${words(k)} is required`); continue; }
    if (f.type==="number") { const n=Number(v); if(!Number.isFinite(n)) throw new Error(`${words(k)} must be a number`); result[k]=n; }
    else if (f.type==="boolean") result[k]=v==="true";
    else if (["object","array","unknown"].includes(f.type)) { try { const x=JSON.parse(v); if(f.type==="array"&&!Array.isArray(x)||f.type==="object"&&(x===null||typeof x!=="object"||Array.isArray(x))) throw Error(); result[k]=x; } catch { throw new Error(`${words(k)} must contain valid JSON`); } }
    else if (f.type==="datetime") { const date=new Date(v); if(!Number.isFinite(date.getTime()))throw new Error("Invalid date"); result[k]=date.toISOString(); }
    else result[k]=v;
  }
  return result;
}
const emptyFields:Record<string,Field>={};
export function OperationForm({op,initial={},onResult,onRecord,publicMode=false,auto=false}:{op:Operation;initial?:Record<string,string>;onResult?:(value:unknown)=>void;onRecord?:(r:Dict)=>void;publicMode?:boolean;auto?:boolean}) {
  const [path,setPath]=useState(initial), [body,setBody]=useState<Record<string,string>>({}), [query,setQuery]=useState<Record<string,string>>({}), [result,setResult]=useState<unknown>(), [error,setError]=useState(""), [busy,setBusy]=useState(false),[file,setFile]=useState<File>(),[password,setPassword]=useState("");
  const [status,setStatus]=useState("");
  const bodyFields=op.body?.fields??emptyFields, qFields=op.query?.fields??emptyFields;
  const signedUpload=op.path.endsWith("/upload-url");
  const requiresReauth=op.stepUp||/recent reauth/i.test(op.allowed);
  const fields=Object.fromEntries(Object.entries(bodyFields).filter(([k])=>!(op.path.endsWith("/complete")&&k==="scorePercent")&&!(signedUpload&&["mimeType","sizeBytes"].includes(k))));
  const pathKeys=pathFields(op);
  async function run(e?:FormEvent) {
    e?.preventDefault(); if(busy)return;
    setError("");setStatus("");setResult(undefined); setBusy(true);
    try {
      let url=op.path.replace("/api/v1","").replace(/:(\w+)/g,(_,k)=>{ if(!path[k]?.trim()) throw new Error(`${words(k)} is required`); return encodeURIComponent(path[k].trim()); });
      const q=new URLSearchParams(); for(const [k,v] of Object.entries(parseFields(qFields,query)))q.set(k,typeof v==="object"?JSON.stringify(v):String(v)); if(q.size)url+="?"+q;
      if(op.method!=="GET"&&!publicMode&&!window.confirm(`Continue with: ${operationName(op)}?`))return;
      if(requiresReauth){if(!password)throw new Error("Enter your current password to re-authenticate."); await request("/auth/reauth","POST",{password});setPassword("");}
      let payload:unknown;
      if (op.body?.type==="object") payload=parseFields(fields,body);
      else if(op.body) { try {payload=JSON.parse(body.payload??"{}");}catch {throw new Error("Enter a valid JSON request");} }
      if(signedUpload){if(!file)throw new Error("Choose a file to upload");payload={...record(payload),mimeType:file.type||"application/octet-stream",sizeBytes:file.size};}
      if(op.raw||isFile(op)){if(op.raw&&!file)throw new Error("Choose a file");const blob=await requestFile(url,op.method,op.raw?file:undefined);if(op.raw){const json=await blob.text();try{payload=JSON.parse(json);}catch{payload={uploaded:true};}}else{download(blob,op.path.includes("/pdf")||op.path.includes("certificate")||op.path.includes("notes-pdf")?"learnsphere-document.pdf":"learnsphere-file");payload={downloaded:true};}}
      else payload=await request(url,op.method,op.method==="GET"?undefined:payload, !publicMode);
      const data=record(payload);
      if(signedUpload&&file){const signed=String(data.uploadUrl??"");if(!/^\/api\/v1\/(learning\/uploads|assignments\/submissions\/uploads|portfolios\/uploads)\/[^/?#]+$/.test(signed))throw new Error("The backend did not return a supported upload URL.");const blob=await requestFile(signed.replace("/api/v1",""),"PUT",file);let upload:unknown;try{upload=JSON.parse(await blob.text());}catch{upload={uploaded:true};}payload={upload,result: "File sent to the server for validation"};}
      if(op.path.includes("/examinations/sessions")||op.path.endsWith("/examinations/exams/:id/start")) {const p=record(payload); if(p.session) {const s=record(p.session); payload={session:{id:s.id,status:s.status,deadlineAt:s.deadlineAt},exam:p.exam,questions:p.questions};}}
      setResult(payload);onResult?.(payload);setStatus(op.method==="GET"?"Loaded":"Completed");
      setBody(v=>Object.fromEntries(Object.entries(v).filter(([k])=>!/password|code|secret|token/i.test(k))));setFile(undefined);
    } catch(e){setError(e instanceof ApiError && e.status===403 ? "You do not have permission to perform this activity." : (e as Error).message);} finally{setBusy(false);setPassword("");}
  }
  // Automatic loads are read-only, unparameterized, and never trigger writes.
  useEffect(()=>{if(auto&&op.method==="GET"&&pathKeys.every(k=>Boolean(initial[k]))&&!Object.values(qFields).some(f=>!f.optional&&f.default===undefined)&&!isFile(op))void run();},[op.path,op.method]);
  const response=record(result), signedDownload=typeof response.downloadUrl==="string"&&/^\/api\/v1\/(learning|exports)\/downloads\/[^/?#]+$/.test(response.downloadUrl)?response.downloadUrl:undefined;
  return <div className="space-y-4"><form onSubmit={run} className="card space-y-4">
    <div><div className="flex flex-wrap items-center gap-2"><h3 className="font-display text-lg font-semibold">{operationName(op)}</h3></div></div>
    <div className="ws-form-grid">{pathKeys.filter(k=>!(k==="studentUserId"&&initial[k])).map(k=><FieldInput key={k} name={k} f={{type:"string"}} value={path[k]??""} set={v=>setPath(p=>({...p,[k]:v}))}/>)}{Object.entries(qFields).map(([k,f])=><FieldInput key={"q"+k} name={k} f={f} value={query[k]??""} set={v=>setQuery(p=>({...p,[k]:v}))}/>)}{Object.entries(fields).map(([k,f])=><FieldInput key={"b"+k} name={k} f={f} value={body[k]??""} set={v=>setBody(p=>({...p,[k]:v}))}/>)}{op.body&&op.body.type!=="object"&&<FieldInput name="payload" f={{type:"unknown"}} value={body.payload??""} set={v=>setBody({payload:v})}/>}</div>
    {(signedUpload||op.raw)&&<label className="ws-field">File<input className="field py-2" type="file" required onChange={e=>setFile(e.target.files?.[0])}/></label>}
    {requiresReauth&&<label className="ws-field">Current password (recent reauthentication)<input className="field" type="password" required value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label>}
    <ErrorText text={error}/><div className="flex items-center gap-3"><button className="btn" disabled={busy}>{busy?"Working…":op.method==="GET"?(isFile(op)?"Download":"Refresh"):"Continue"}</button><span role="status" className="text-teal-800">{status}</span></div>
  </form>
  {signedDownload&&<button className="btn" onClick={async()=>{try{download(await requestFile(signedDownload.replace("/api/v1","")),"learnsphere-download");}catch(e){setError(e instanceof ApiError && e.status===403 ? "You do not have permission to perform this activity." : (e as Error).message);}}}>Download authorized file</button>}
  {response.external===true&&safeLink(response.url)&&<a className="ws-secondary" href={safeLink(response.url)} target="_blank" rel="noreferrer">Open resource</a>}
  {result!==undefined&&<Records value={result} onPick={r=>{onRecord?.(r);if(pathKeys.length===1)setPath(p=>({...p,[pathKeys[0]]:String(r.id)}));}}/>}
  </div>;
}
export function WorkspaceHub({roles,role}:{roles:Role[];role:Role}) {
  const keys=moduleKeys(roles);
  return <div className="space-y-5">{role==="STUDENT"&&<a href="#treasure_quest" className="ws-module quest-entry"><Badge name="treasure_quest" className="ws-icon"/><div><h3>Treasure Quest</h3><p>Explore five challenges per unit in practice mode.</p></div><span className="ws-link">Open →</span></a>}{[...new Set(keys.map(k=>groups[k].section))].map(section=><section key={section}><h2 className="font-display text-xl font-semibold mb-3">{section}</h2><div className="ws-hub-grid">{keys.filter(k=>groups[k].section===section).map(k=><a key={k} href={"#module/"+k} className="ws-module"><Badge name={k} className="ws-icon"/><h3>{groups[k].title}</h3><p>{groups[k].description}</p><span className="ws-link">Open →</span></a>)}</div></section>)}</div>;
}
const defaults:Record<string,string>={subjects:"/student/assigned",learning:"/lessons", "video-learning":"/lectures",library:"/materials","course-completion":"/my-courses",assessment:"/student/summary",examinations:"/exams",assignments:"",calendar:"/events",communication:"/channels",notifications:"",curriculum:"/syllabi",faculty:"",invitations:"",users:"/me",platform:"/schools","data-requests":"",support:"/tickets",auth:"/sessions","guardian-links":"/learners",dashboards:"/teacher",portfolios:"/students/:studentUserId",attendance:"/students/:studentUserId"};
export function ModulePage({module,data}:{module:string;data:Dashboard}) {
  const ops=available(data.roles).filter(o=>groupOf(o)===module);
  const first=ops.find(o=>o.method==="GET"&&o.path===`/api/v1/${module}${defaults[module]??""}`)??ops.find(o=>o.method==="GET"&&!pathFields(o).length)??ops[0];
  const [selected,setSelected]=useState(first?ops.indexOf(first):0),[mode,setMode]=useState("overview"),[initial,setInitial]=useState<Record<string,string>>({}),[lastRecord,setLastRecord]=useState<Dict>({});
  if (["live","billing"].includes(module)) return <section className="card"><h2 className="font-display text-xl">Provider configuration required</h2><p className="mt-3">{groups[module].description} These routes are not mounted by the backend's normal server startup. {module==="live"&&<a className="ws-link" href="#module/calendar">View scheduled classes</a>}</p></section>;
  const op=ops[selected];
  const primary=(data.role==="TEACHER"&&module==="subjects")||data.role==="STUDENT"||module==="calendar"||module==="communication"||(module==="guardian-links"&&data.roles.includes("PARENT"));
  const hasDedicated=primary&&["subjects","learning","video-learning","library","course-completion","examinations","calendar","communication","ai","assignments","guardian-links"].includes(module);
  function select(i:number){const chosen=ops[i];setSelected(i);setMode("actions");const p:Record<string,string>={};for(const f of pathFields(chosen)){if(f==="studentUserId"&&data.role==="STUDENT")p[f]=data.userId;else if(lastRecord[f]!=null)p[f]=String(lastRecord[f]);else if(pathFields(chosen).length===1&&lastRecord.id)p[f]=String(lastRecord.id);}setInitial(p);}
  function result(v:unknown){const list=rows(v); if(list.length===1)setLastRecord(list[0]);else {const d=record(v);if(d.id)setLastRecord(d);else {for(const val of Object.values(d))if(record(val).id){setLastRecord(record(val));break;}}}}
  return <div className="space-y-4"><a href="#workspace" className="ws-link">← All modules</a><p className="text-slate-600">{groups[module].description}</p>
    {hasDedicated&&!(data.role==="TEACHER"&&module==="subjects")&&<div className="flex gap-2 flex-wrap"><button className={mode==="overview"?"btn":"ws-secondary"} onClick={()=>setMode("overview")}>Overview</button><button className={mode==="actions"?"btn":"ws-secondary"} onClick={()=>setMode("actions")}>Manage</button></div>}
    {hasDedicated&&mode==="overview"?<LearnerExperience module={module} data={data}/>:op?<div className="ws-operation-layout">{ops.length>1&&<div className="ws-action-tabs" aria-label="Available activities">{ops.map((o,i)=><button type="button" key={o.method+o.path} className={selected===i?"btn":"ws-secondary"} onClick={()=>select(i)}>{operationName(o)}</button>)}</div>}<div className="min-w-0"><OperationForm key={op.method+op.path} op={op} initial={{...(data.role==="STUDENT"&&pathFields(op).includes("studentUserId")?{studentUserId:data.userId}:{}),...initial}} onResult={result} onRecord={setLastRecord} auto/></div></div>:<p className="card">No available actions for your role.</p>}
  </div>;
}
export function PublicAccount({back}:{back:()=>void}) {
  const choices=operations.filter(o=>/\/auth\/(signup-options|register|accept-invite|password-reset\/request|password-reset\/confirm|otp\/request|otp\/verify)$|\/invitations\/(verify|accept|reject)$/.test(o.path));
  const [selected,setSelected]=useState(0);
  return <div className="space-y-4"><button onClick={back} className="ws-link">← Back to sign in</button><h2 className="font-display text-xl">Account access</h2><select className="field" value={selected} onChange={e=>setSelected(Number(e.target.value))}>{choices.map((o,i)=><option key={o.path} value={i}>{operationName(o)}</option>)}</select><OperationForm key={choices[selected].path} op={choices[selected]} publicMode/></div>;
}
