import { useEffect, useRef, useState, type FormEvent } from "react";
import { allPages, request, requestFile, type Dashboard } from "../api";
import { ErrorText, Records, download, record, rows, safeLink, type Dict } from "./Workspace";

function useLoad(path:string) {
  const [value,setValue]=useState<unknown>(),[error,setError]=useState(""),[loading,setLoading]=useState(true),[version,setVersion]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);setError("");setValue(undefined);request(path).then(v=>{if(active)setValue(v)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[path,version]);
  return {value,error,loading,reload:()=>setVersion(v=>v+1)};
}
function List({items,select,empty="No records available yet."}:{items:Dict[];select:(row:Dict)=>void;empty?:string}) {
  return items.length?<div className="ws-record-grid">{items.map((r,i)=><button key={r.id??i} className="ws-record ws-card-button" onClick={()=>select(r)}><h3 className="font-display font-semibold text-lg">{r.title??r.name??r.fullName??r.examination?.title??r.subjectName??"Record"}</h3><p className="text-sm text-slate-600">{r.subjectName??r.subject?.name??r.category??r.description??r.subtitle??""}</p>{r.status&&<span className="ws-chip">{String(r.status).replaceAll("_"," ")}</span>}<span className="ws-link">Open →</span></button>)}</div>:<p className="card text-slate-600">{empty}</p>
}
function TextAction({title,placeholder,submit}:{title:string;placeholder:string;submit:(text:string)=>Promise<unknown>}) {
  const [v,setV]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
  return <form className="card space-y-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError("");setSaved(false);try{await submit(v);setV("");setSaved(true)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}><label className="font-semibold">{title}<textarea className="field py-2" rows={3} required placeholder={placeholder} value={v} onChange={e=>setV(e.target.value)}/></label><ErrorText text={error}/><button className="btn" disabled={busy}>{busy?"Saving…":"Save"}</button>{saved&&<p role="status" className="text-teal-800">Saved.</p>}</form>
}
function BrowserList({path,detail}:{path:string;detail:(row:Dict)=>React.ReactNode}) {
  const {value,error,loading,reload}=useLoad(path);const [chosen,setChosen]=useState<Dict>();
  return <div className="space-y-3"><ErrorText text={error}/>{chosen?<><button className="ws-link" onClick={()=>{setChosen(undefined);reload()}}>← Back to list</button>{detail(chosen)}</>:loading?<p className="card">Loading…</p>:<List items={rows(value)} select={setChosen}/>}</div>;
}
function Subjects() {return <TopicExplorer/>;}
function Videos(){return <BrowserList path="/video-learning/lectures" detail={r=><VideoDetail id={r.id}/>}/>;}
function VideoDetail({id}:{id:string}) {
  const path="/video-learning/lectures/"+encodeURIComponent(id), l=useLoad(path), detail=record(l.value), lecture=record(detail.lecture);
  const [src,setSrc]=useState(""),[error,setError]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
  const video=useRef<HTMLVideoElement>(null), watched=useRef(0), last=useRef(0);
  useEffect(()=>{let active=true,url="";setSrc("");if(lecture.hasUploadedVideo){requestFile("/video-learning/stream/"+encodeURIComponent(id)).then(b=>{url=URL.createObjectURL(b);if(active)setSrc(url);else URL.revokeObjectURL(url);}).catch(e=>{if(active)setError(e.message)})}else setSrc(safeLink(lecture.streamUrl)??"");return()=>{active=false;if(url)URL.revokeObjectURL(url)}},[id,lecture.hasUploadedVideo,lecture.streamUrl]);
  const time=()=>Math.floor(video.current?.currentTime??0);
  async function saveProgress(){if(!video.current||!Number.isFinite(video.current.duration))return;setBusy(true);try{await request(path+"/progress","PUT",{lastPositionSeconds:time(),watchedSeconds:Math.floor(watched.current),totalDurationSeconds:Math.floor(video.current.duration)});setStatus("Progress saved.")}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <section className="space-y-4"><ErrorText text={l.error||error}/><div className="card space-y-3"><h2 className="font-display text-xl font-semibold">{lecture.title??"Loading lecture…"}</h2><p>{lecture.description}</p>{src?<video ref={video} src={src} controls playsInline className="ws-video" onLoadedMetadata={()=>{const p=record(detail.progress);watched.current=Number(p.watchedSeconds??0);const x=Number(p.lastPositionSeconds??0);if(video.current&&x<video.current.duration)video.current.currentTime=x;last.current=x;}} onTimeUpdate={()=>{const t=video.current?.currentTime??0;if(t>=last.current&&t-last.current<2)watched.current+=t-last.current;last.current=t;}} onEnded={()=>void saveProgress()}/>:!l.loading&&<p>No playable video file is available. {safeLink(lecture.videoUrl)&&<a className="ws-link" href={safeLink(lecture.videoUrl)} target="_blank" rel="noreferrer">Open video link</a>}</p>}
  <button className="btn" onClick={()=>void saveProgress()} disabled={!src||busy}>Save playback progress</button><span className="text-teal-800 ml-2">{status}</span></div>
  {rows(lecture,"questions").map(q=><article key={q.id} className="card space-y-2"><b>{q.questionText}</b><p>At {q.timestampSeconds}s</p>{q.answered?<p>Answer recorded. {q.answered.correct?"Correct":"Try reviewing the explanation."} {q.explanation??""}</p>:(q.options??[]).map((s:string,i:number)=><button key={i} type="button" className="ws-secondary mr-2" onClick={async()=>{try{await request(path+"/questions/"+encodeURIComponent(q.id)+"/answer","POST",{selectedIndex:i});l.reload()}catch(e){setError((e as Error).message)}}}>{s}</button>)}</article>)}
  <div className="ws-record-grid"><TextAction title="Bookmark this moment" placeholder="Bookmark label" submit={async label=>{await request(path+"/bookmarks","POST",{timestampSeconds:time(),label});l.reload()}}/><TextAction title="Lecture note" placeholder="Write your note" submit={async content=>{await request(path+"/notes","POST",{timestampSeconds:time(),content});l.reload()}}/><TextAction title="Ask a doubt" placeholder="Write your question" submit={async question=>{await request(path+"/doubts","POST",{timestampSeconds:time(),question});l.reload()}}/></div>
  <details className="card"><summary>My bookmarks, notes and doubts</summary><Records value={{bookmarks:detail.bookmarks,notes:detail.notes,doubts:detail.doubts}}/></details></section>
}
function Library(){return <BrowserList path="/library/materials" detail={r=><MaterialDetail id={r.id}/>}/>;}
function MaterialDetail({id}:{id:string}) {
  const path="/library/materials/"+encodeURIComponent(id),l=useLoad(path),d=record(l.value),m=record(d.material),p=record(d.progress);
  const [error,setError]=useState(""),[page,setPage]=useState("1"),[total,setTotal]=useState(""),[url,setUrl]=useState(""),[status,setStatus]=useState(""),[heading,setHeading]=useState("");const started=useRef(Date.now()), fileUrl=useRef("");
  useEffect(()=>{setPage(String(p.lastPage??1));setTotal(String(p.totalPages??m.totalPages??""));},[p.lastPage,p.totalPages,m.totalPages]);
  useEffect(()=>()=>{if(fileUrl.current)URL.revokeObjectURL(fileUrl.current)},[]);
  async function openFile(){try{setError("");if(m.hasUploadedFile){const b=await requestFile(path+"/file");if(fileUrl.current)URL.revokeObjectURL(fileUrl.current);fileUrl.current=URL.createObjectURL(b);if(b.type==="application/pdf")setUrl(fileUrl.current);else download(b,m.title??"material");}else{const href=safeLink(m.accessUrl);if(href)window.open(href,"_blank","noopener,noreferrer");else throw Error("No file is attached.")}}catch(e){setError((e as Error).message)}}
  return <div className="space-y-3"><ErrorText text={error||l.error}/><div className="card space-y-3"><h2 className="font-display text-xl">{m.title??"Study material"}</h2><p>{m.description}</p><button className="btn" onClick={()=>void openFile()}>Read / download material</button>{url&&<iframe title="Study PDF" src={url} className="ws-pdf"/>}
  <form className="space-y-2" onSubmit={async e=>{e.preventDefault();try{if(Number(page)>Number(total))throw Error("Page cannot exceed total pages.");await request(path+"/progress","PUT",{lastPage:Number(page),totalPages:Number(total),readingSeconds:Math.round((Date.now()-started.current)/1000)});started.current=Date.now();setStatus("Reading progress saved.");l.reload()}catch(e){setError((e as Error).message)}}}><div className="ws-form-grid"><label>Current page<input type="number" min="1" required className="field" value={page} onChange={e=>setPage(e.target.value)}/></label><label>Total pages<input type="number" min="1" required className="field" value={total} onChange={e=>setTotal(e.target.value)}/></label></div><button className="btn">Save reading progress</button><span className="ml-2">{status}</span></form></div>
  <TextAction title="Add page bookmark" placeholder="Bookmark label" submit={async label=>{await request(path+"/bookmarks","POST",{pageNumber:Number(page),label});l.reload()}}/>
  <label className="card block">Note heading<input className="field" value={heading} onChange={e=>setHeading(e.target.value)}/></label><TextAction title="Personal study note" placeholder="Write your note" submit={async content=>{if(!heading.trim())throw Error("Add a note heading first.");await request("/library/notes","POST",{materialId:id,heading,content});setHeading("");l.reload()}}/>
  <details className="card"><summary>Bookmarks and notes</summary><Records value={{bookmarks:d.bookmarks,notes:d.notes}}/></details></div>
}
function CourseTasks(){return <BrowserList path="/course-completion/my-courses" detail={r=><TaskDetail id={r.id??r.courseId??r.course?.id}/>}/>;}
function TaskDetail({id}:{id:string}) {
  const path="/course-completion/courses/"+encodeURIComponent(id),l=useLoad(path),d=record(l.value),complete=record(d.completion),[error,setError]=useState("");
  return <div className="space-y-3"><ErrorText text={error||l.error}/><div className="card"><h2 className="font-display text-lg">Course progress: {complete.weightedPercent??0}%</h2><progress max={100} value={Number(complete.weightedPercent??0)} className="w-full"/><p>{complete.completedTasks??0} of {complete.totalTasks??0} tasks completed</p><div className="flex flex-wrap gap-2 mt-3">{["notes-pdf",...(complete.isCompleted?["certificate"]:[])].map(f=><button className="btn" key={f} onClick={async()=>{try{download(await requestFile(path+"/"+f),f+".pdf")}catch(e){setError((e as Error).message)}}}>{f==="certificate"?"Download certificate":"Course notes PDF"}</button>)}</div></div>{rows(d,"items").map(t=><article key={t.id} className="card space-y-3"><h3 className="font-semibold">{t.title}</h3><p>{t.description??""}</p><span className="ws-chip">{t.displayStatus??t.status}</span>{!t.isLocked&&t.displayStatus!=="COMPLETED"&&t.displayStatus!=="SUBMITTED"&&<>{t.taskType==="ASSIGNMENT"?<TextAction title="Submit task" placeholder="Your work" submit={async text=>{await request("/course-completion/tasks/"+encodeURIComponent(t.id)+"/submit","POST",{submissionText:text});l.reload()}}/>:((t.taskType==="CHAPTER_QUIZ"||t.taskType==="PRACTICE_EXERCISE")&&t.passingPercent!=null)?<p>Complete the linked assessment with a verified score. Ask your teacher if no assessment is linked.</p>:<button className="ws-secondary" onClick={async()=>{try{await request("/course-completion/tasks/"+encodeURIComponent(t.id)+"/complete","POST",{});l.reload()}catch(e){setError((e as Error).message)}}}>Mark task complete</button>}</>}{safeLink(t.resourceUrl)&&<a className="ws-link" href={safeLink(t.resourceUrl)} target="_blank" rel="noreferrer">Open resource</a>}</article>)}</div>
}
function Assignments(){return <BrowserList path="/assignments" detail={r=><AssignmentDetail assignment={r}/>}/>;}
function AssignmentDetail({assignment:a}:{assignment:Dict}) {
  const [submission,setSubmission]=useState<Dict>(),[group,setGroup]=useState(""),[file,setFile]=useState<File>(),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  return <div className="space-y-3"><div className="card"><h2 className="font-display text-xl">{a.title}</h2><p>{a.description??a.instructions}</p><Records value={a}/></div><label className="card block">Group ID (only for group projects)<input className="field" value={group} onChange={e=>setGroup(e.target.value)}/></label>
  {!submission&&<TextAction title="Submit assignment" placeholder="Write your response" submit={async text=>{if(!confirm("Submit this assignment?"))throw Error("Submission cancelled.");const v=record(await request("/assignments/"+encodeURIComponent(a.id)+"/submissions","POST",{textContent:text,...(group?{groupId:group}:{})}));setSubmission(record(v.submission??v));}}/>}
  {submission&&<section className="card space-y-2"><b>Submission</b><Records value={submission}/>{(submission.id??submission.submissionId)&&<><input type="file" className="field py-2" onChange={e=>setFile(e.target.files?.[0])}/><button className="btn" disabled={!file||busy} onClick={async()=>{if(!file)return;setBusy(true);try{const id=submission.id??submission.submissionId;const d=record(await request("/assignments/submissions/"+encodeURIComponent(id)+"/upload-url","POST",{mimeType:file.type||"application/octet-stream",sizeBytes:file.size}));if(!/^\/api\/v1\/assignments\/submissions\/uploads\/[^/?#]+$/.test(d.uploadUrl))throw Error("Invalid upload URL");await requestFile(d.uploadUrl.replace("/api/v1",""),"PUT",file);setSubmission(record(await request("/assignments/submissions/"+encodeURIComponent(id))));setFile(undefined)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>Upload attachment</button></>}</section>}<ErrorText text={error}/></div>
}
function Calendar(){const l=useLoad("/calendar/events");return <div className="space-y-3"><ErrorText text={l.error}/>{l.loading?<p>Loading calendar…</p>:!rows(l.value,"events").length?<p className="card">No scheduled events.</p>:rows(l.value,"events").map(e=><div key={e.id} className="card flex flex-wrap items-center gap-4"><div className="ws-date"><b>{new Date(e.startAt).toLocaleDateString(undefined,{day:"numeric"})}</b><span>{new Date(e.startAt).toLocaleDateString(undefined,{month:"short"})}</span></div><div className="flex-1"><h3 className="font-semibold">{e.title}</h3><p>{e.subtitle}</p><p className="text-sm text-slate-500">{new Date(e.startAt).toLocaleString()}</p></div><span className="ws-chip">{String(e.type).replaceAll("_"," ")}</span>{e.type==="LIVE_CLASS"&&safeLink(e.meetingUrl)&&<a className="btn" href={safeLink(e.meetingUrl)} target="_blank" rel="noreferrer">Open meeting</a>}</div>)}</div>}
function Messages(){return <BrowserList path="/communication/channels" detail={r=><Channel channel={r}/>}/>;}
function Channel({channel}:{channel:Dict}){const path="/communication/channels/"+encodeURIComponent(channel.id)+"/messages",l=useLoad(path);return <div className="space-y-3"><div className="card"><h2 className="font-display text-xl">{channel.title??channel.name??channel.type}</h2><p>Messages are moderated by the school before they become visible to others.</p></div><ErrorText text={l.error}/><button className="ws-secondary" onClick={l.reload}>Refresh messages</button>{rows(l.value,"messages").map(m=><article key={m.id} className="card"><b>{m.sender?.fullName??m.author?.fullName??"Channel message"}</b><p className="whitespace-pre-wrap">{m.body}</p><span className="ws-chip">{m.status??m.moderationStatus}</span></article>)}<TextAction title="Send a message" placeholder="Write to this channel" submit={async body=>{await request(path,"POST",{body});l.reload()}}/></div>}
function TutorAnswer({value}:{value:unknown}) {
  const outer = record(value);
  const message = record(outer.message ?? outer);
  const answer = typeof message.reply === "string"
    ? message.reply
    : "No explanation was returned. Please try again.";

  const citations = rows(message.citationsJson);

  return (
    <div className="space-y-4">
      <div className="whitespace-pre-wrap break-words leading-relaxed text-slate-700">
        {answer.split(/(\*\*[^*\n]+\*\*)/g).map((part,i)=>
          part.startsWith("**") && part.endsWith("**")
            ? <strong key={i}>{part.slice(2,-2)}</strong>
            : <span key={i}>{part}</span>
        )}
      </div>

      {message.blockedReason && (
        <div role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          This request could not be answered safely.
          Please ask your teacher for assistance.
        </div>
      )}

      {message.uncertain && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          The tutor is uncertain about this explanation.
          Please verify it with your lesson or teacher.
        </div>
      )}

      {citations.length > 0 && (
        <div className="border-t border-slate-200 pt-3 space-y-2">
          <h4 className="text-sm font-semibold text-slate-600">
            Learning sources
          </h4>
          {citations.map((source,i)=>(
            <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="font-medium text-sm">
                {String(source.title ?? "Curriculum material")}
              </p>
              <p className="text-xs text-slate-500">
                {source.sourceType === "LESSON" ? "Lesson" : "Learning resource"}
              </p>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500">
        AI-generated explanation. Verify important information with your teacher.
      </p>
    </div>
  );
}

function Tutor() {
  const [topic,setTopic] = useState("");
  const [topicTitle,setTopicTitle] = useState("");
  const [question,setQuestion] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [choosing,setChoosing] = useState(false);
  const [version,setVersion] = useState("");
  const [conversation,setConversation] = useState<
    {question:string;response:unknown}[]
  >([]);
  const [pending,setPending] = useState("");

  const plan = useLoad("/ai/assistant/study-plan");
  const syllabi = useLoad("/curriculum/syllabi?page=1&pageSize=100");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(()=>{
    bottom.current?.scrollIntoView({block:"nearest"});
  },[conversation,pending]);

  async function ask(e:FormEvent) {
    e.preventDefault();
    const text = question.trim();
    if(busy || !topic || text.length < 2) return;

    setBusy(true);
    setError("");
    setPending(text);

    try {
      const response = await request("/ai/tutor/ask","POST",{
        topicKey:topic,
        question:text
      });

      setConversation(previous=>[
        ...previous,
        {question:text,response}
      ]);

      setQuestion("");
    } catch(e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setPending("");
    }
  }

  return (
    <div className="space-y-5">
      <section className="card space-y-4">
        <div className="rounded-2xl bg-teal-900 p-5 text-white">
          <p className="text-xs uppercase tracking-widest text-teal-200">
            LearnSphere AI
          </p>
          <h2 className="font-display text-2xl font-semibold mt-1">
            Your personal learning tutor
          </h2>
          <p className="mt-2 text-sm text-teal-100">
            Explore concepts, clarify doubts and learn at your own pace.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">
              Current learning topic
            </p>
            <p className="font-semibold text-teal-900">
              {topicTitle || "No topic selected"}
            </p>
          </div>
          <button
            type="button"
            className="ws-secondary"
            disabled={busy}
            onClick={()=>setChoosing(v=>!v)}
          >
            {topic ? "Change topic" : "Choose topic"}
          </button>
        </div>

        {choosing && (
          <div className="space-y-3">
            <ErrorText text={syllabi.error}/>
            <select
              className="field"
              value={version}
              disabled={busy}
              onChange={e=>setVersion(e.target.value)}
            >
              <option value="">Choose subject</option>
              {rows(syllabi.value).map(r=>(
                <option key={r.id} value={r.id}>
                  {r.title ?? r.subjectName ?? "Subject"}
                </option>
              ))}
            </select>

            {version && (
              <SyllabusTopics id={version} onSelect={t=>{
                if(busy) return;
                if(topic !== t.topicKey) {
                  setConversation([]);
                  setQuestion("");
                  setError("");
                }
                setTopic(t.topicKey);
                setTopicTitle(String(t.title ?? "Selected topic"));
                setChoosing(false);
              }}/>
            )}
          </div>
        )}

        <div className="min-h-48 max-h-[560px] overflow-y-auto space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          {!conversation.length && !pending && (
            <div className="py-8 text-center space-y-2">
              <h3 className="font-display text-xl text-teal-900">
                What would you like to learn today?
              </h3>
              <p className="text-sm text-slate-500">
                Choose an unlocked topic and ask your first question.
              </p>
            </div>
          )}

          {conversation.map((turn,i)=>(
            <div key={i} className="space-y-3">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-teal-800 px-4 py-3 text-white whitespace-pre-wrap break-words">
                  {turn.question}
                </div>
              </div>

              <article className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white p-4">
                <h3 className="mb-3 text-sm font-semibold text-teal-800">
                  LearnSphere Tutor
                </h3>
                <TutorAnswer value={turn.response}/>
              </article>
            </div>
          ))}

          {pending && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl bg-teal-800 px-4 py-3 text-white break-words whitespace-pre-wrap">
                  {pending}
                </div>
              </div>
              <div role="status" className="rounded-xl bg-white p-4 text-sm text-teal-800">
                Preparing your explanation...
              </div>
            </div>
          )}

          <div ref={bottom}/>
        </div>

        <form className="space-y-3" onSubmit={ask}>
          <label className="block text-sm font-semibold">
            Ask your tutor
            <textarea
              className="field mt-2 py-3"
              rows={3}
              required
              minLength={2}
              maxLength={2000}
              disabled={busy || !topic}
              placeholder="Explain a concept, give an example or clarify a doubt..."
              value={question}
              onChange={e=>setQuestion(e.target.value)}
            />
          </label>

          <ErrorText text={error}/>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {question.length}/2000 characters
            </span>
            <button
              className="btn"
              disabled={busy || !topic || question.trim().length < 2}
            >
              {busy ? "Thinking..." : "Ask tutor"}
            </button>
          </div>
        </form>
      </section>

      <section className="card space-y-3">
        <h2 className="font-display text-xl">Your study plan</h2>
        <ErrorText text={plan.error}/>
        {plan.loading
          ? <p>Loading study plan...</p>
          : <Records value={plan.value}/>
        }
      </section>
    </div>
  );
}
function Guardian(){const l=useLoad("/guardian-links/learners");const [id,setId]=useState("");const [summary,setSummary]=useState<unknown>(),[error,setError]=useState("");return <div className="space-y-3"><ErrorText text={l.error||error}/><List items={rows(l.value,"learners","items").map(r=>({...r,id:r.student?.id??r.studentUserId,name:r.student?.fullName??r.fullName}))} select={r=>{setId(r.id);setSummary(undefined)}}/>{id&&<div className="card flex gap-2 flex-wrap">{[["Overview","/dashboards/parent/"],["Video","/video-learning/parent/","/summary"],["Library","/library/parent/","/summary"],["Exams","/examinations/parent/","/summary"],["Course progress","/course-completion/parent/","/overview"],["Attendance","/attendance/students/"]].map(([name,path,suffix])=><button className="ws-secondary" key={name} onClick={async()=>{try{setError("");setSummary(await request(path+encodeURIComponent(id)+(suffix??"")))}catch(e){setError((e as Error).message)}}}>{name}</button>)}</div>}<Records value={summary}/></div>}

function Exams(){const l=useLoad("/examinations/exams"),mine=useLoad("/examinations/sessions/mine");const [session,setSession]=useState<Dict>(),[error,setError]=useState(""),[busy,setBusy]=useState(false);
async function open(r:Dict,resume:boolean){if(busy||!resume&&!confirm("Start this timed exam? Its timer runs on the server."))return;setBusy(true);setError("");try{setSession(record(await request(resume?"/examinations/sessions/"+encodeURIComponent(r.id):"/examinations/exams/"+encodeURIComponent(r.id)+"/start",resume?"GET":"POST",resume?undefined:{})))}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
return <div className="space-y-4"><ErrorText text={error||l.error||mine.error}/>{session?<><button className="ws-link" onClick={()=>{if(record(session.session).status!=="IN_PROGRESS"||confirm("Leave this session? The server timer will continue.")){setSession(undefined);mine.reload()}}}>← Back to exams</button><ExamSession key={record(session.session).id} payload={session} onChange={setSession}/></>:<><h2 className="font-display text-xl">Available exams</h2>{busy&&<p>Opening session…</p>}<List items={rows(l.value)} select={r=>void open(r,false)}/><h2 className="font-display text-xl">My exam sessions</h2><List items={rows(mine.value)} select={r=>void open(r,true)}/></>}</div>}
function ExamSession({payload,onChange}:{payload:Dict;onChange:(v:Dict)=>void}){
  const s=record(payload.session),exam=record(payload.exam),questions=rows(payload,"questions"),path="/examinations/sessions/"+encodeURIComponent(s.id??"");
  const [answers,setAnswers]=useState<Dict>(record(s.answersJson)),[flags,setFlags]=useState<Dict>(record(s.reviewFlagsJson)),[now,setNow]=useState(Date.now()),[error,setError]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
  const switches=useRef(0), saving=useRef(false),active=s.status==="IN_PROGRESS",remaining=Math.max(0,Math.ceil((new Date(s.deadlineAt).getTime()-now)/1000));
  useEffect(()=>{if(!active)return;const timer=setInterval(()=>setNow(Date.now()),1000);const visible=()=>{if(document.hidden)switches.current++};document.addEventListener("visibilitychange",visible);return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",visible)}},[active]);
  async function save(){if(saving.current||!active)return false;saving.current=true;setError("");try{const n=Math.min(switches.current,10);const v=record(await request(path+"/answers","PUT",{answers,reviewFlags:flags,...(n?{tabSwitchIncrement:n}:{})}));switches.current-=n;if(v.session){onChange(v);return false}setStatus("Answers saved.");return true;}catch(e){setError((e as Error).message);return false}finally{saving.current=false}}
  useEffect(()=>{if(!active||remaining===0)return;const timer=setInterval(()=>void save(),2500);return()=>clearInterval(timer)},[answers,flags,active,remaining===0]);
  async function submit(expired=false){if(saving.current||busy||!active)return;if(!expired&&!confirm("Submit your exam? You cannot edit answers afterward."))return;setBusy(true);try{if(!expired&&!await save())return;onChange(record(await request(path+"/submit","POST",{})));}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  useEffect(()=>{if(active&&remaining===0){const timer=setInterval(()=>void submit(true),1200);void submit(true);return()=>clearInterval(timer)}},[active,remaining,busy]);
  if(!s.id)return <p className="card">No session returned.</p>;
  const revealed=!active&&questions.some(q=>q.correctAnswer!==undefined);
  return <div className="space-y-3"><div className="card sticky top-0 z-10"><h2 className="font-display text-xl">{exam.title??"Exam session"}</h2>{active?<div className="flex flex-wrap justify-between items-center"><b className="text-lg tabular-nums">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,"0")} remaining</b><span>{Object.keys(answers).length}/{questions.length} answered · {status}</span><button className="btn" disabled={busy||remaining===0} onClick={()=>void submit()}>Submit exam</button></div>:<p>{s.status} {revealed&&s.percentage!==null&&s.percentage!==undefined?`· ${s.percentage}%`:"· Results are shown when released by the server."}</p>}<ErrorText text={error}/></div>
  {exam.instructions&&<p className="card">{exam.instructions}</p>}{questions.map((q,i)=><article className="card space-y-3" key={q.id}><div className="flex justify-between gap-2"><h3 className="font-semibold">{i+1}. {q.questionText}</h3><span>{q.marks} marks</span></div>{safeLink(q.imageUrl)&&<img src={safeLink(q.imageUrl)} alt="Question illustration" className="max-h-48"/>}{active?<>{(q.options??[]).length?(q.options as string[]).map((option,j)=><label className="ws-answer" key={j}><input type={q.questionType==="MULTIPLE_MCQ"?"checkbox":"radio"} name={q.id} checked={q.questionType==="MULTIPLE_MCQ"?(Array.isArray(answers[q.id])&&answers[q.id].includes(option)):answers[q.id]===option} onChange={e=>setAnswers(a=>({...a,[q.id]:q.questionType==="MULTIPLE_MCQ"?(e.target.checked?[...(Array.isArray(a[q.id])?a[q.id]:[]),option]:(Array.isArray(a[q.id])?a[q.id]:[]).filter((x:string)=>x!==option)):option}))}/>{option}</label>):<textarea className="field py-2" value={String(answers[q.id]??"")} onChange={e=>setAnswers(a=>({...a,[q.id]:e.target.value}))} placeholder="Your answer" rows={3}/>}<label className="flex gap-2"><input type="checkbox" checked={Boolean(flags[q.id])} onChange={e=>setFlags(f=>({...f,[q.id]:e.target.checked}))}/>Flag for review</label></>:<><p>Your answer: {Array.isArray(answers[q.id])?answers[q.id].join(", "):String(answers[q.id]??"Not answered")}</p>{revealed&&q.correctAnswer!==undefined&&<p className="text-teal-800">Answer: {JSON.stringify(q.correctAnswer)} {q.explanation}</p>}</>}</article>)}{active&&<button className="ws-secondary" onClick={()=>void save()}>Save answers now</button>}</div>
}
export function LearnerExperience({module,data}:{module:string;data:Dashboard}){
  switch(module){case "subjects":return data.role==="TEACHER"?<TeacherSubjects/>:<Subjects/>;case "learning":return <TopicExplorer/>;case "video-learning":return <Videos/>;case "library":return <Library/>;case "course-completion":return <CourseTasks/>;case "assignments":return <Assignments/>;case "calendar":return <Calendar/>;case "communication":return <Messages/>;case "ai":return <Tutor/>;case "examinations":return <Exams/>;case "guardian-links":return <ParentChildren/>;default:return <p className="card">Select an action to continue. {data.name}</p>}
}

function TopicExplorer(){
  const syllabus=useLoad("/curriculum/syllabi?page=1&pageSize=100");
  const [version,setVersion]=useState(""),[topic,setTopic]=useState<Dict>();
  return <div className="space-y-3"><ErrorText text={syllabus.error}/>{topic?<><button className="ws-link" onClick={()=>setTopic(undefined)}>← Back to topics</button><TopicPackage key={topic.topicKey} topic={topic}/></>:version?<><button className="ws-link" onClick={()=>setVersion("")}>← Back to syllabi</button><SyllabusTopics id={version} onSelect={setTopic}/></>:syllabus.loading?<p role="status" className="card animate-pulse">Loading published subjects…</p>:syllabus.error?<button className="btn" onClick={syllabus.reload}>Retry</button>:<List items={rows(syllabus.value)} select={r=>setVersion(r.id)} empty="No published curriculum is available for your enrolment yet."/>}</div>
}
export function ChapterLearning({id,chapterId,onBack}:{id:string;chapterId:string;onBack:()=>void}){
 const [topic,setTopic]=useState<Dict>();
 return <div className="space-y-3"><button className="ws-link" onClick={()=>topic?setTopic(undefined):onBack()}>← Back</button>{topic?<TopicPackage key={topic.topicKey} topic={topic}/>:<SyllabusTopics id={id} chapterId={chapterId} onSelect={setTopic}/>}</div>;
}
function SyllabusTopics({id,onSelect,chapterId}:{id:string;onSelect:(t:Dict)=>void;chapterId?:string}){
 const l=useLoad("/curriculum/syllabi/"+encodeURIComponent(id));const d=record(record(l.value).syllabus);
 const p=useLoad("/assessment/progression/chapters?syllabusVersionId="+encodeURIComponent(id));
 const states=new Map(rows(p.value,"chapters").map(c=>[c.chapterId,c.state]));
 if(l.loading||p.loading)return <p role="status" className="card">Loading chapters…</p>;
 if(l.error||p.error)return <div className="card"><ErrorText text={l.error||p.error}/><button className="btn" onClick={()=>{l.reload();p.reload()}}>Retry</button></div>;
 return <div className="space-y-3"><h2 className="font-display text-xl">{d.title??"Syllabus"}</h2>{!rows(d,"units").length&&<p className="card">No published units yet.</p>}{rows(d,"units").map(u=><section className="card space-y-3" key={u.id}><h3 className="font-semibold">{u.title}</h3>{rows(u,"chapters").filter(ch=>!chapterId||ch.id===chapterId).map(ch=>{const unlocked=states.get(ch.id)==="UNLOCKED";return <div key={ch.id} className="border-t border-slate-100 pt-3"><h4 className="font-semibold mb-2">{ch.title} · {unlocked?"Unlocked":"Locked"}</h4>{unlocked?<div className="flex flex-wrap gap-2">{rows(ch,"topics").map(t=><button type="button" className="ws-secondary" key={t.topicKey} onClick={()=>onSelect(t)}>{t.title}</button>)}{!rows(ch,"topics").length&&<p>No published topics yet.</p>}</div>:<p>Complete the required progression steps to access this chapter.</p>}</div>})}</section>)}</div>;
}
function TopicPackage({topic}:{topic:Dict}){
  const key=encodeURIComponent(topic.topicKey),l=useLoad("/learning/topics/"+key+"/package"),d=record(l.value),p=record(d.progress),[error,setError]=useState(""),[status,setStatus]=useState("");
  async function open(id:string){try{const v=record(await request("/learning/resources/"+encodeURIComponent(id)+"/download-url"));if(v.external&&safeLink(v.url))window.open(v.url,"_blank","noopener,noreferrer");else if(/^\/api\/v1\/learning\/downloads\/[^/?#]+$/.test(v.downloadUrl))download(await requestFile(v.downloadUrl.replace("/api/v1","")),"learning-resource");else throw Error("No authorized download URL returned.")}catch(e){setError((e as Error).message)}}
  return <div className="space-y-3"><ErrorText text={l.error||error}/><div className="card"><h2 className="font-display text-xl">{topic.title}</h2><p>{topic.objectives}</p></div>{!l.loading&&!l.error&&<><h3 className="font-semibold">Lessons</h3>{rows(d,"lessons").map(v=><article key={v.id} className="card"><h3 className="font-semibold">{v.title}</h3><Records value={v}/></article>)}<h3 className="font-semibold">Resources</h3>{rows(d,"resources").map(r=><div key={r.id} className="card flex flex-wrap items-center gap-3"><b className="flex-1">{r.title}</b><button className="btn" onClick={()=>void open(r.id)}>Open resource</button></div>)}<div className="card"><button className="btn" onClick={async()=>{try{await request("/learning/progress/"+key,"PUT",{notesViewed:true,videoPositionSeconds:Number(p.videoPositionSeconds??0),...(p.videoDurationSeconds?{videoDurationSeconds:Number(p.videoDurationSeconds)}:{}),videoCompleted:Boolean(p.videoCompleted)});setStatus("Notes marked viewed.");l.reload()}catch(e){setError((e as Error).message)}}}>Mark notes viewed</button><span className="ml-2">{status}</span></div><TextAction title="Bookmark topic" placeholder="Bookmark name" submit={async label=>{await request("/learning/bookmarks","POST",{topicKey:topic.topicKey,label});l.reload()}}/><TextAction title="Topic notes" placeholder="Write your own study note" submit={async content=>{await request("/learning/notes","POST",{topicKey:topic.topicKey,content});l.reload()}}/><details className="card"><summary>Saved topic notes and bookmarks</summary><Records value={{notes:d.notes,bookmarks:d.bookmarks}}/></details></>}</div>
}

function TeacherSubjects(){
 const l=useLoad("/curriculum/teacher-allocations?status=ACTIVE&limit=100");
 const [selected,setSelected]=useState<Dict>();
 return <div className="space-y-3"><ErrorText text={l.error}/>{l.loading?<p role="status" className="card">Loading allocated subjects…</p>:l.error?<button className="btn" onClick={l.reload}>Retry</button>:selected?<><button className="ws-link" onClick={()=>setSelected(undefined)}>← My subjects</button><TeacherCurriculum allocation={selected}/></>:<List items={rows(l.value).map(a=>({...a,title:a.subject?.name??"Allocated subject",description:a.section?.name??"Allocated section"}))} select={setSelected} empty="No active teaching allocations."/>}</div>;
}
function TeacherCurriculum({allocation:a}:{allocation:Dict}){
 const l=useLoad("/curriculum/syllabi?status=PUBLISHED&pageSize=100&subjectId="+encodeURIComponent(a.subjectId));
 const [selected,setSelected]=useState<Dict>();
 return <div className="space-y-3"><h2 className="font-display text-xl">{a.subject?.name} · {a.section?.name}</h2><p>Choose the syllabus matching your allocated class and board.</p><ErrorText text={l.error}/>{l.loading?<p role="status">Loading syllabi…</p>:l.error?<button className="btn" onClick={l.reload}>Retry</button>:selected?<><button className="ws-link" onClick={()=>setSelected(undefined)}>← Syllabi</button><TeacherTopics id={selected.id}/></>:<List items={rows(l.value).map(v=>({...v,description:[v.class?.name,v.board?.name,v.academicYearLabel].filter(Boolean).join(" · ")}))} select={setSelected}/>}</div>;
}
function TeacherTopics({id}:{id:string}){
 const l=useLoad("/curriculum/syllabi/"+encodeURIComponent(id));const d=record(record(l.value).syllabus);
 return <div className="space-y-3"><ErrorText text={l.error}/>{l.loading?<p role="status">Loading chapters…</p>:l.error?<button className="btn" onClick={l.reload}>Retry</button>:rows(d,"units").map(u=><section className="card space-y-3" key={u.id}><h3 className="font-semibold">{u.title}</h3>{rows(u,"chapters").map(c=><div key={c.id}><h4 className="font-semibold">{c.title}</h4><ul className="list-disc pl-5">{rows(c,"topics").map(t=><li key={t.topicKey}>{t.title}</li>)}</ul></div>)}</section>)}</div>;
}
function ParentChildren(){
 const l=useLoad("/guardian-links/learners"),[id,setId]=useState("");const children=rows(l.value,"items","learners");const selected=children.find(c=>c.student?.id===id)??children[0];
 return <div className="space-y-3"><ErrorText text={l.error}/>{l.loading?<p role="status">Loading linked children…</p>:l.error?<button className="btn" onClick={l.reload}>Retry</button>:!selected?<p className="card">No linked learners available.</p>:<><label className="ws-field">Child<select className="field" value={selected.student?.id} onChange={e=>setId(e.target.value)}>{children.map(c=><option key={c.student?.id} value={c.student?.id}>{c.student?.fullName}</option>)}</select></label><ParentRecords key={selected.student?.id} id={selected.student?.id}/></>}</div>;
}
function ParentRecords({id}:{id:string}){
 const l=useLoad("/dashboards/parent/"+encodeURIComponent(id));const d=record(l.value);const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{let active=true;allPages<Dict>("/curriculum/syllabi").then(async versions=>{const result:Record<string,string>={};for(const v of versions){const detail=record(record(await request("/curriculum/syllabi/"+encodeURIComponent(v.id))).syllabus);for(const u of rows(detail,"units"))for(const c of rows(u,"chapters"))result[c.id]=c.title;}if(active)setNames(result)}).catch(()=>{});return()=>{active=false}},[id]);
 if(l.loading)return <p role="status" className="card">Loading academic records…</p>;if(l.error)return <div className="card"><ErrorText text={l.error}/><button className="btn" onClick={l.reload}>Retry</button></div>;
 return <div className="space-y-3"><section className="card"><h3 className="font-semibold">Released assessment results</h3>{rows(d,"publishedAssessmentResults").length?rows(d,"publishedAssessmentResults").map((r,i)=><div className="border-t py-3" key={i}><b>{r.title}</b><p>{r.earnedMarks} / {r.maxMarks} marks · {r.percentage}% · Attempt {r.attemptNumber}</p></div>):<p>No released assessment results available.</p>}</section><section className="card"><h3 className="font-semibold">Attendance</h3><Records value={d.attendanceSummary}/></section><section className="card"><h3 className="font-semibold">Chapter progress</h3>{rows(d,"chapterUnlocks").map((c,i)=><p key={i}>{names[c.chapterId]??"Chapter name unavailable"} · {String(c.state).replaceAll("_"," ")}</p>)}</section><section className="card"><h3 className="font-semibold">Published teacher feedback</h3>{rows(d,"publishedAssignmentFeedback").length?rows(d,"publishedAssignmentFeedback").map((f,i)=><div key={i} className="border-t py-2"><p>{f.feedback??"No written feedback"}</p><p>Marks: {f.earnedMarks??"Not available"}</p></div>):<p>No published feedback yet.</p>}</section></div>;
}
