(() => {
  "use strict";
  const packs = window.QUEST_PACKS;
  const LEVELS = [
    { name: "Lookout Lagoon", game: "Picture Quiz", icon: "🔭", instruction: "Study the illustrated clue and select the correct answer.", tip: "Look at the measurements on each picture before solving." },
    { name: "Rune Ruins", game: "Crossword Puzzle", icon: "🧩", instruction: "Use the clues to fill in the four intersecting words.", tip: "Tap a clue to highlight its cells; shared letters connect two words." },
    { name: "Twin Palm Jungle", game: "Matching Game", icon: "🌴", instruction: "Select a concept on the left, then its correct match on the right.", tip: "You can change any pair before you check your answers." },
    { name: "Mistake Volcano", game: "Find the Error", icon: "🌋", instruction: "Find the mistake in each explorer's working and choose the correct fix.", tip: "Work quickly but accurately: only successful attempts count toward your best time." },
    { name: "Crystal Cove", game: "Mystery Challenge", icon: "💎", instruction: "Solve four treasure-code clues to unlock the final chest.", tip: "Complete all the clues. Passing this island earns one unit key." }
  ];
  // Coordinates are percentages of the original map image, anchored on the island beaches.
  const POS = [[13,68],[28,35],[48,64],[70,33],[87,68]];
  const app = document.getElementById("app");
  const store = window.QuestProgressStore;
  const KEY = store.key;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let storageAvailable = true, storage;
  try { storage = store.load(); } catch { storage = null; }
  if (!storage || storage.version !== 2 || !Array.isArray(storage.explorers) || !storage.explorers.length) {
    storage = { version: 2, active: "explorer", explorers: [{ id:"explorer", name:"Explorer", units:{} }] };
  }
  let unitId = packs[0].id, screen = "map", attempt = null, result = null, dialog = null;
  const player = () => storage.explorers.find(x=>x.id===storage.active) || storage.explorers[0];
  const pack = () => packs.find(p=>p.id===unitId) || packs[0];
  function unit(x=player(), id=unitId) {
    if (!x.units || typeof x.units !== "object") x.units={};
    if (!x.units[id]) x.units[id]={levels:{}, revised:[]};
    const u=x.units[id];
    if (!u.levels) u.levels={}; if (!Array.isArray(u.revised)) u.revised=[];
    return u;
  }
  const passed = (i,u=unit()) => !!u.levels[i]?.passed;
  const unlocked = i => i===0 || passed(i-1);
  const clearedCount = (u=unit())=> LEVELS.filter((_,i)=>passed(i,u)).length;
  const earned = (u=unit())=> clearedCount(u)===LEVELS.length;
  const allCoins = ()=>packs.reduce((sum,p)=>sum+clearedCount(unit(player(),p.id))*100,0);
  const allKeys = ()=>packs.reduce((sum,p)=>sum+Number(earned(unit(player(),p.id))),0);
  const nextLevel = ()=>LEVELS.findIndex((_,i)=>!passed(i));
  function save() {
    // Island IDs are stable indices across packs (0–4, 5–9, ...).
    const done = packs.flatMap((p, packIndex) => LEVELS.flatMap((_, levelIndex) =>
      passed(levelIndex, unit(player(), p.id)) ? [packIndex * LEVELS.length + levelIndex] : []));
    try { store.save(storage, { done, keys: allKeys(), coins: allCoins() }); storageAvailable=true; }
    catch { storageAvailable=false; }
  }
  function fmt(ms) { const n=Math.max(0,Math.floor(ms/1000)); return `${Math.floor(n/60).toString().padStart(2,"0")}:${(n%60).toString().padStart(2,"0")}`; }
  function shuffle(arr) { const a=arr.slice(); for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }
  const now=()=>performance.now();
  const btn=(label, action, cls="", attrs="")=>`<button class="btn ${cls}" data-action="${action}" ${attrs}>${label}</button>`;
  const buttonLevel=(i,cls,body)=>`<button class="${cls}" data-action="play" data-level="${i}" ${unlocked(i)?"":"disabled"} aria-label="Level ${i+1}: ${esc(LEVELS[i].game)}, ${passed(i)?"cleared":unlocked(i)?"available":"locked"}">${body}</button>`;
  function header() {
    return `<header class="top"><div class="brand"><div class="brand-mark" aria-hidden="true">⚓</div><div><h1>Treasure Quest</h1><span>LearnSphere • Island expeditions</span></div></div>
    <div class="hud" aria-label="Practice rewards"><div class="hud-chip"><span class="coin-icon" aria-hidden="true">★</span><strong>${allCoins()}</strong> coins</div><div class="hud-chip"><span aria-hidden="true">🗝️</span><strong>${allKeys()}</strong> keys</div><button class="profile" data-action="profile">🧭 ${esc(player().name)} ▾</button></div></header>
    <nav class="nav" aria-label="Treasure Quest navigation">
      ${[["map","🗺️ Map"],["leaderboard","🏆 Speed rankings"],["revision","📜 Revision log"]].map(([s,t])=>`<button class="nav-btn ${screen===s?"active":""}" data-action="navigate" data-target="${s}" ${screen===s?'aria-current="page"':""}>${t}</button>`).join("")}
      <div class="spacer"></div><label class="select-wrap">Practice unit <select id="unit-select" aria-label="Practice unit">${packs.map(p=>`<option value="${esc(p.id)}" ${p.id===unitId?"selected":""}>${esc(p.title)}</option>`).join("")}</select></label>
    </nav>`;
  }
  function footer(){return `<footer class="foot"><span>Practice mode · ${storageAvailable?"Progress saved on this device.":"Progress cannot be saved in this browser."} Keys are not real exam lifelines.</span><button data-action="reset">Reset this unit</button></footer>`;}
  function guide({title="Ahoy, explorer!",text="Every island hides a learning challenge. Clear them in order to unlock your treasure.",tip="",button=""}={}) {
    return `<aside class="guide ${screen==="game"?"small":""}"><img class="guide-art" src="quest-art/parrot.png" alt="Captain Coral, a friendly pirate parrot"><div class="guide-copy"><span class="guide-top">Captain Coral</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${tip?`<div class="guide-tip">${esc(tip)}</div>`:""}</div>${button}</aside>`;
  }
  function routeMarkup() { return POS.slice(0,-1).map(([x,y],i)=>{
    const [nx,ny]=POS[i+1], dx=nx-x,dy=(ny-y)*(941/1672);
    return `<span class="route-line" aria-hidden="true" style="left:${x}%;top:${y}%;width:${Math.hypot(dx,dy)}%;transform:rotate(${Math.atan2(dy,dx)*180/Math.PI}deg)"></span>`;
  }).join(""); }
  function mapView() {
    const u=unit(), done=clearedCount(), next=nextLevel();
    return `<section class="intro"><div><h2>${esc(pack().title)}</h2><p>${esc(pack().subject)} · ${esc(pack().grade)}</p></div><div class="progress-badge">${done} / 5 islands cleared<div class="progress-rail" role="progressbar" aria-label="Islands cleared" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="5"><span style="width:${done*20}%"></span></div></div></section>
    <div class="map-layout">
      <section class="map-frame" aria-label="Adventure island map"><div class="map-scroll"><div class="map-stage"><img src="quest-art/map.png" alt="Illustrated ocean archipelago with five tropical adventure islands">${routeMarkup()}
        ${LEVELS.map((l,i)=>{let s=passed(i)?"done":unlocked(i)?"open":"locked";return `<button class="node ${s}" data-action="play" data-level="${i}" style="left:${POS[i][0]}%;top:${POS[i][1]}%" ${unlocked(i)?"":"disabled"} aria-label="${esc(l.name)}: ${esc(l.game)}, ${s}"><span class="node-circle ${i===next?"current":""}">${s==="done"?"✓":s==="locked"?"🔒":i+1}</span><span class="node-caption">${esc(l.name)}<span class="node-status">${s==="done"?"Cleared":s==="open"?"Play now":"Locked"}</span></span></button>`;}).join("")}
      </div></div></section>
      ${guide({title:next===-1?"Treasure claimed!":"Ready to set sail?",text:next===-1?"All five islands are cleared. Replay them to improve your time.":`Your next stop is ${LEVELS[next].name}. Score above 70% to open the next island.`,button:next===-1?btn("View speed rankings","rank","dark"):btn("Start next challenge","next")})}
    </div>
    <div class="section-head"><h3>Island challenges</h3><span>Unlimited retries · cleared levels stay open</span></div>
    <div class="level-grid">${LEVELS.map((l,i)=>{const s=passed(i)?"done":unlocked(i)?"open":"locked";return buttonLevel(i,`level-card ${s}`,`<span class="level-icon" aria-hidden="true">${l.icon}</span><span class="level-status">${s==="done"?"✓ Cleared":s==="locked"?"Locked":"Play"}</span><b>${i+1}. ${esc(l.game)}</b><small>${esc(l.name)}</small>`);}).join("")}</div>
    <div class="treasure-bar"><img src="quest-art/chest.png" alt=""><div><h3>${earned(u)?"Unit treasure unlocked!":"The unit treasure"}</h3><p>${earned(u)?"You earned one practice unit key. Keep exploring to improve your best times.":"Clear all five islands to earn one unique practice key. Each cleared island also earns 100 coins."}</p></div><div class="key-state">${earned(u)?"🗝️ 1 key":"🔒 Locked"}</div></div>`;
  }
  function start(i) {
    if(!unlocked(i)) return;
    if (attempt && screen==="game" && !confirm("Leave this attempt? Unsubmitted answers will be lost.")) return;
    const p=pack();
    attempt={level:i,start:now(),index:0,responses:[],selected:null,options:null,pairs:{},selectedLeft:null,grid:null,letters:{},clueIndex:0,code:["","","",""]};
    if(i===1) attempt.grid=makeCrossword(p.crossword);
    if(i===2) attempt.matchOrder=shuffle(p.matches.map((_,idx)=>idx));
    screen="game";result=null;render(true);
  }
  function makeCrossword(words) {
    // Deterministic recursive placement. A word may cross on matching letters,
    // never run adjacent to an existing word except at a proper intersection.
    const ordered=words.map((w,i)=>({...w,i})).sort((a,b)=>b.word.length-a.word.length);
    function fit(grid,w,r,c,dir){
      const dr=dir==="down"?1:0,dc=dir==="across"?1:0;
      if(grid.has(`${r-dr},${c-dc}`)||grid.has(`${r+dr*w.word.length},${c+dc*w.word.length}`))return null;
      let crosses=0;
      for(let j=0;j<w.word.length;j++){
        const a=r+j*dr,b=c+j*dc,k=`${a},${b}`,old=grid.get(k);
        if(old){if(old.letter!==w.word[j]||old.dirs.includes(dir))return null;crosses++}
        else if(grid.has(`${a-dc},${b-dr}`)||grid.has(`${a+dc},${b+dr}`))return null;
      }
      return crosses;
    }
    function place(grid,w,r,c,dir){const newGrid=new Map([...grid].map(([k,v])=>[k,{letter:v.letter,dirs:[...v.dirs]}]));const cells=[];for(let j=0;j<w.word.length;j++){const k=`${r+(dir==="down"?j:0)},${c+(dir==="across"?j:0)}`;cells.push(k);const v=newGrid.get(k);if(v)v.dirs.push(dir);else newGrid.set(k,{letter:w.word[j],dirs:[dir]});}return {grid:newGrid,entry:{...w,r,c,dir,cells}};}
    function recurse(grid,entries,remaining){
      if(!remaining.length)return {grid,entries};
      for(const w of remaining){
        const candidates=[];
        for(const [k,v] of grid){const [r,c]=k.split(",").map(Number);for(let j=0;j<w.word.length;j++)if(w.word[j]===v.letter){for(const dir of ["across","down"]){const rr=r-(dir==="down"?j:0),cc=c-(dir==="across"?j:0),cross=fit(grid,w,rr,cc,dir);if(cross)candidates.push({r:rr,c:cc,dir,cross});}}}
        candidates.sort((a,b)=>b.cross-a.cross);
        for(const q of candidates){const next=place(grid,w,q.r,q.c,q.dir);const found=recurse(next.grid,[...entries,next.entry],remaining.filter(v=>v.i!==w.i));if(found)return found;}
      }return null;
    }
    const first=place(new Map(),ordered[0],0,0,"across"), solved=recurse(first.grid,[first.entry],ordered.slice(1));
    if(!solved)throw new Error("The crossword words do not intersect. Revise the practice pack.");
    const pts=[...solved.grid.keys()].map(k=>k.split(",").map(Number));
    const minR=Math.min(...pts.map(p=>p[0])),maxR=Math.max(...pts.map(p=>p[0])),minC=Math.min(...pts.map(p=>p[1])),maxC=Math.max(...pts.map(p=>p[1]));
    const sorted=solved.entries.sort((a,b)=>a.r-b.r||a.c-b.c),numbers={};let n=0;
    sorted.forEach(w=>{const k=`${w.r},${w.c}`;if(!numbers[k])numbers[k]=++n;w.num=numbers[k];});
    return {grid:solved.grid,entries:sorted,minR,maxR,minC,maxC,numbers};
  }
  function gameView() {
    const a=attempt,l=LEVELS[a.level],p=pack();
    let content="";
    if(a.level===0||a.level===3) {
      const questions=a.level===0?p.picture:p.errors,q=questions[a.index];
      if(!a.options)a.options=shuffle(q.options.map((_,idx)=>idx));
      const answered=a.selected!==null,correct=answered&&a.selected===q.answer;
      content=`<div class="step-track" aria-label="Question ${a.index+1} of ${questions.length}">${questions.map((_,i)=>`<span class="${i<a.index?"past":i===a.index?"now":""}"></span>`).join("")}</div>
      ${q.diagram?`<div class="diagram-wrap"><canvas id="diagram" width="440" height="200" role="img" aria-label="${esc(q.prompt)}" data-diagram="${q.diagram}"></canvas></div>`:""}
      <p class="game-kicker">Question ${a.index+1} of ${questions.length}</p><h3 class="question">${esc(q.prompt)}</h3>
      <div class="options">${a.options.map((idx,i)=>`<button class="option ${answered&&idx===q.answer?"correct":answered&&idx===a.selected?"wrong":""}" data-action="answer" data-answer="${idx}" ${answered?"disabled":""}><span class="option-letter">${"ABCD"[i]}</span>${esc(q.options[idx])}</button>`).join("")}</div>
      ${answered?`<div class="feedback ${correct?"":"bad"}" role="status"><b>${correct?"Correct!":"Not quite."}</b> ${esc(q.why)}</div>`:""}
      <div class="game-actions"><span class="count">${a.responses.length}/${questions.length} answered</span>${btn(a.index===questions.length-1?"Finish challenge":"Next question →","advance","",answered?"":"disabled")}</div>`;
    } else if(a.level===1) {
      const g=a.grid,selected=g.entries[a.clueIndex];let cells="";
      for(let r=g.minR;r<=g.maxR;r++)for(let c=g.minC;c<=g.maxC;c++){
        const k=`${r},${c}`,v=g.grid.get(k);
        cells+=v?`<div class="cell open ${selected.cells.includes(k)?"active":""}">${g.numbers[k]?`<small>${g.numbers[k]}</small>`:""}<input aria-label="Crossword cell row ${r-g.minR+1}, column ${c-g.minC+1}" class="letter" data-cell="${k}" value="${esc(a.letters[k]||"")}" maxlength="1" autocomplete="off" spellcheck="false" inputmode="text"></div>`:'<div class="cell"></div>';
      }
      content=`<div class="clue-wrap"><div class="grid-scroller"><div class="cross-grid" style="grid-template-columns:repeat(${g.maxC-g.minC+1},auto)">${cells}</div></div><div class="clues">${g.entries.map((w,i)=>`<button class="clue ${a.clueIndex===i?"active":""}" data-action="clue" data-clue="${i}"><b>${w.num} ${w.dir.toUpperCase()} · ${w.word.length} letters</b>${esc(w.clue)}</button>`).join("")}</div></div>
      <div class="game-actions"><span class="count" id="cross-count">${filledCross()}/${g.grid.size} letters filled</span>${btn("Check crossword","check-cross","",filledCross()===g.grid.size?"":"disabled")}</div>`;
    } else if(a.level===2){
      const pairs=p.matches;
      content=`<div class="matches"><div class="match-column"><h4>Concepts</h4>${pairs.map((m,i)=>`<button class="match ${a.selectedLeft===i?"chosen":Object.hasOwn(a.pairs,i)?"paired":""}" data-action="select-left" data-index="${i}" aria-pressed="${a.selectedLeft===i}">${esc(m.left)}${Object.hasOwn(a.pairs,i)?`<small>Paired: ${esc(pairs[a.pairs[i]].right)}</small>`:""}</button>`).join("")}</div><div class="match-column"><h4>Match the answer</h4>${a.matchOrder.map(i=>`<button class="match ${Object.values(a.pairs).includes(i)?"paired":""}" data-action="select-right" data-index="${i}" ${a.selectedLeft===null?"disabled":""}>${esc(pairs[i].right)}${Object.values(a.pairs).includes(i)?'<small>Linked</small>':""}</button>`).join("")}</div></div><div class="game-actions"><span class="count">${Object.keys(a.pairs).length}/${pairs.length} pairs linked</span>${btn("Clear pairs","clear-pairs","ghost")}${btn("Check matches","check-match","",Object.keys(a.pairs).length===pairs.length?"":"disabled")}</div>`;
    } else {
      content=`<div class="code-grid">${p.code.map((q,i)=>`<label class="code-card"><span class="clue-n">CLUE ${i+1}</span>${esc(q.prompt)}<input class="code-input" data-index="${i}" value="${esc(a.code[i])}" inputmode="decimal" placeholder="Enter value" aria-label="Answer for clue ${i+1}" autocomplete="off"></label>`).join("")}</div><div class="game-actions"><span class="count" id="code-count">${a.code.filter(x=>x.trim()).length}/${p.code.length} clues solved</span>${btn("Unlock the chest","check-code","",a.code.every(x=>x.trim())?"":"disabled")}</div>`;
    }
    return `<div class="game-layout"><section class="paper"><div class="game-head"><div><div class="game-kicker">Island ${a.level+1} of 5 · ${esc(l.name)}</div><h2>${l.icon} ${esc(l.game)}</h2></div><div class="timer" id="timer" aria-label="Elapsed time">⏱ ${fmt(now()-a.start)}</div></div><p style="font-size:14px;color:#675b40;margin:0;line-height:1.5">${esc(l.instruction)}</p>${content}</section>${guide({title:"You've got this!",text:"Accuracy first. A score strictly above 70% opens the next challenge.",tip:l.tip,button:btn("← Back to map","map","secondary")})}</div>`;
  }
  function filledCross(){return Object.values(attempt.letters).filter(x=>/^[A-Z]$/.test(x)).length;}
  function finish(reviews) {
    const a=attempt,score=reviews.filter(x=>x.correct).length,total=reviews.length,time=Math.round(now()-a.start),pct=score*100/total,ok=100*score>70*total;
    const u=unit(), old=u.levels[a.level]||{passed:false,attempts:0,bestMs:null};
    const first=ok&&!old.passed, beforeKey=earned(u);
    u.levels[a.level]={passed:old.passed||ok,attempts:(old.attempts||0)+1,bestMs:ok?Math.min(old.bestMs??Infinity,time):old.bestMs??null,lastScore:pct};
    const newKey=!beforeKey&&earned(u);
    result={level:a.level,score,total,pct,ok,time,first,newKey,reviews};attempt=null;screen="result";save();render(true);
  }
  function resultView(){const r=result,l=LEVELS[r.level];return `<section class="paper result">${r.newKey?'<img src="quest-art/chest.png" alt="Treasure chest full of coins and a golden key">':`<div class="result-symbol ${r.ok?"":"retry"}" aria-hidden="true">${r.ok?"✓":"↻"}</div>`}
    <h2>${r.newKey?"Treasure unlocked!":r.ok?"Island conquered!":"Keep exploring!"}</h2><p>${esc(l.game)} · ${r.ok?(r.newKey?"All five islands cleared. You earned one practice unit key!":r.first?"Challenge passed! Earned 100 coins.":"Successful replay. Your best time has been updated if faster."):"You need a score strictly above 70%. Review the answers and try again; retries are unlimited."}</p>
    <div class="result-stats"><div class="result-stat"><strong>${r.pct}%</strong><small>Score (${r.score}/${r.total})</small></div><div class="result-stat"><strong>${fmt(r.time)}</strong><small>Time taken</small></div><div class="result-stat"><strong>${r.first?"+100":"0"}</strong><small>New coins</small></div><div class="result-stat"><strong>${r.newKey?"+1":"0"}</strong><small>New keys</small></div></div>
    <details class="review" open><summary>Answer review</summary><ul>${r.reviews.map((x,i)=>`<li><b class="${x.correct?"":"bad"}">${x.correct?"✓":"✕"} Clue ${i+1}</b> · ${esc(x.why)}</li>`).join("")}</ul></details>
    <div class="game-actions">${btn("← Map","map","ghost")}${btn("Play again","retry","secondary")}${r.ok&&r.level<4?btn("Next island →","result-next"):r.newKey?btn("Speed rankings","rank","dark"):""}</div></section>`;}
  function leaderboardView(){
    const ranked=storage.explorers.filter(x=>earned(unit(x))).map(x=>({name:x.name,id:x.id,total:Object.values(unit(x).levels).reduce((t,v)=>t+(v.passed?v.bestMs??0:0),0)})).sort((a,b)=>a.total-b.total||a.name.localeCompare(b.name));
    return `<section class="paper"><div class="game-head"><div><div class="game-kicker">This device · ${esc(pack().title)}</div><h2>🏆 Speed rankings</h2></div>${btn("New explorer","profile","secondary")}</div><p style="line-height:1.5;color:#695c43;font-size:14px">Clear all five islands to qualify. Ranking is by the sum of each explorer's fastest successful level times. Replay levels to beat your personal best.</p>
    <table class="leader-table"><thead><tr><th>Rank</th><th>Explorer</th><th>Best combined time</th></tr></thead><tbody>${ranked.length?ranked.map((r,i)=>`<tr class="${r.id===player().id?"me":""}"><td>${i<3?["🥇","🥈","🥉"][i]:i+1}</td><td>${esc(r.name)}${r.id===player().id?" (you)":""}</td><td>${fmt(r.total)}</td></tr>`).join(""):'<tr><td colspan="3" class="empty-state">No completed expeditions yet. Clear every island to join the rankings.</td></tr>'}</tbody></table>
    <h3 style="margin-top:24px">Your best times</h3><div class="log-list">${LEVELS.map((l,i)=>`<div class="log-item"><b>${l.icon} ${esc(l.game)}</b><span>${passed(i)?fmt(unit().levels[i].bestMs):"Not cleared"}</span></div>`).join("")}</div></section>`;
  }
  function revisionView(){return `<section class="paper"><div class="game-head"><div><div class="game-kicker">${esc(pack().subject)} · ${esc(pack().grade)}</div><h2>📜 Revision log</h2></div><strong>${unit().revised.length}/${pack().topics.length}</strong></div><p style="color:#695c43">Track the topics you have revised. This checklist does not count as marks or unlock islands.</p><div class="log-list">${pack().topics.map((t,i)=>`<label class="log-item"><span>${esc(t)}</span><input type="checkbox" class="revision-check" data-index="${i}" ${unit().revised.includes(i)?"checked":""}></label>`).join("")}</div></section>`;}
  function profileView(){return `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title"><div class="dialog-box"><h2 id="profile-title">Choose an explorer</h2><p>Local practice profiles are saved only on this device.</p><div class="log-list">${storage.explorers.map(x=>`<button class="log-item" data-action="switch-profile" data-id="${esc(x.id)}" style="text-align:left"><b>${esc(x.name)}</b><span>${x.id===player().id?"✓ Current":""}</span></button>`).join("")}</div><form id="profile-form" style="margin-top:15px"><label for="explorer-name">New explorer nickname</label><input id="explorer-name" maxlength="24" required placeholder="e.g. Captain Blue" autocomplete="off"><p class="error-note" id="profile-error" hidden></p><div class="game-actions">${btn("Close","close-profile","ghost","type=button")}<button type="submit" class="btn">Add explorer</button></div></form></div></div>`;}
  function render(top=false) {
    const html=screen==="map"?mapView():screen==="game"?gameView():screen==="result"?resultView():screen==="leaderboard"?leaderboardView():revisionView();
    app.innerHTML=`<main class="shell">${header()}${html}${footer()}</main>${dialog==="profile"?profileView():""}`;
    const canvas=document.getElementById("diagram");if(canvas)drawDiagram(canvas,canvas.dataset.diagram);
    if(top)window.scrollTo({top:0,behavior:"instant"});
  }
  function navigate(s){if(screen==="game"&&attempt&&!confirm("Leave this attempt? Unsubmitted answers will be lost."))return false;attempt=null;screen=s;result=null;render(true);return true;}
  function focusCell(k){app.querySelectorAll(".letter").forEach(el=>{if(el.dataset.cell===k)el.focus();});}
  function highlightClue(idx){attempt.clueIndex=idx;const w=attempt.grid.entries[idx];app.querySelectorAll(".clue").forEach((el,i)=>el.classList.toggle("active",idx===i));app.querySelectorAll(".letter").forEach(el=>el.parentElement.classList.toggle("active",w.cells.includes(el.dataset.cell)));}
  function updateCross(){document.getElementById("cross-count").textContent=`${filledCross()}/${attempt.grid.grid.size} letters filled`;app.querySelector('[data-action="check-cross"]').disabled=filledCross()!==attempt.grid.grid.size;}
  function updateCode(){const n=attempt.code.filter(x=>x.trim()).length;document.getElementById("code-count").textContent=`${n}/${attempt.code.length} clues solved`;app.querySelector('[data-action="check-code"]').disabled=n!==attempt.code.length;}
  app.addEventListener("click",e=>{
    const b=e.target.closest("button[data-action]");if(!b||b.disabled)return;
    const action=b.dataset.action,i=Number(b.dataset.level??b.dataset.index);
    if(action==="play")start(i);
    else if(action==="next"){const n=nextLevel();if(n!==-1)start(n);}
    else if(action==="navigate")navigate(b.dataset.target);
    else if(action==="map")navigate("map");
    else if(action==="rank")navigate("leaderboard");
    else if(action==="retry"&&result)start(result.level);
    else if(action==="result-next"&&result)start(result.level+1);
    else if(action==="answer"&&attempt&&attempt.selected===null){const a=attempt,questions=a.level===0?pack().picture:pack().errors,q=questions[a.index];a.selected=Number(b.dataset.answer);a.responses.push({correct:a.selected===q.answer,why:q.why});render();}
    else if(action==="advance"&&attempt&&attempt.selected!==null){const a=attempt,questions=a.level===0?pack().picture:pack().errors;if(a.index===questions.length-1)finish(a.responses);else{a.index++;a.options=null;a.selected=null;render();}}
    else if(action==="clue"&&attempt){highlightClue(Number(b.dataset.clue));focusCell(attempt.grid.entries[attempt.clueIndex].cells[0]);}
    else if(action==="check-cross"&&attempt){const a=attempt;if(filledCross()!==a.grid.grid.size)return;finish(a.grid.entries.map(w=>{const entered=w.cells.map(k=>a.letters[k]||"").join("");return {correct:entered===w.word,why:`${w.num} ${w.dir}: ${w.word} — ${w.clue}`};}));}
    else if(action==="select-left"&&attempt){attempt.selectedLeft=i;render();}
    else if(action==="select-right"&&attempt&&attempt.selectedLeft!==null){const a=attempt;for(const k of Object.keys(a.pairs))if(a.pairs[k]===i)delete a.pairs[k];a.pairs[a.selectedLeft]=i;a.selectedLeft=null;render();}
    else if(action==="clear-pairs"&&attempt){attempt.pairs={};attempt.selectedLeft=null;render();}
    else if(action==="check-match"&&attempt){if(Object.keys(attempt.pairs).length!==pack().matches.length)return;finish(pack().matches.map((m,j)=>({correct:attempt.pairs[j]===j,why:`${m.left} → ${m.right}`})));}
    else if(action==="check-code"&&attempt){if(!attempt.code.every(x=>x.trim()))return;finish(pack().code.map((q,j)=>{const v=attempt.code[j].trim();const correct=q.answers.some(ans=>v===ans||(v!==""&&Number.isFinite(Number(v))&&Number(v)===Number(ans)));return {correct,why:`${q.prompt}: ${q.answers[0]}. ${q.why}`};}));}
    else if(action==="profile"){if(screen==="game"&&attempt&&!confirm("End this attempt to switch explorer?"))return;attempt=null;screen=screen==="game"?"map":screen;dialog="profile";render();document.getElementById("explorer-name")?.focus();}
    else if(action==="close-profile"){dialog=null;render();}
    else if(action==="switch-profile"){storage.active=b.dataset.id;dialog=null;screen="map";attempt=null;result=null;save();render(true);}
    else if(action==="reset"){if(confirm("Reset this explorer’s progress, coins and key for the selected practice unit?")){delete player().units[unitId];attempt=null;result=null;screen="map";save();render(true);}}
  });
  app.addEventListener("focusin",e=>{if(e.target.classList.contains("letter")&&attempt?.grid){const k=e.target.dataset.cell,g=attempt.grid;if(!g.entries[attempt.clueIndex].cells.includes(k)){const found=g.entries.findIndex(x=>x.cells.includes(k));if(found>=0)highlightClue(found);}}});
  app.addEventListener("input",e=>{
    const el=e.target;
    if(el.classList.contains("letter")&&attempt?.grid){const v=el.value.toUpperCase().replace(/[^A-Z]/g,"").slice(0,1),k=el.dataset.cell;el.value=v;attempt.letters[k]=v;updateCross();if(v){const cells=attempt.grid.entries[attempt.clueIndex].cells,next=cells[cells.indexOf(k)+1];if(next)focusCell(next);}}
    else if(el.classList.contains("code-input")&&attempt){attempt.code[Number(el.dataset.index)]=el.value;updateCode();}
  });
  app.addEventListener("keydown",e=>{if(!e.target.classList.contains("letter")||!attempt?.grid)return;const k=e.target.dataset.cell,cells=attempt.grid.entries[attempt.clueIndex].cells;let next;if(e.key==="Backspace"&&!e.target.value)next=cells[cells.indexOf(k)-1];else if(e.key==="ArrowRight"||e.key==="ArrowDown"){const [r,c]=k.split(",").map(Number);next=`${r+(e.key==="ArrowDown"?1:0)},${c+(e.key==="ArrowRight"?1:0)}`;}else if(e.key==="ArrowLeft"||e.key==="ArrowUp"){const [r,c]=k.split(",").map(Number);next=`${r-(e.key==="ArrowUp"?1:0)},${c-(e.key==="ArrowLeft"?1:0)}`;}if(next&&attempt.grid.grid.has(next)){e.preventDefault();focusCell(next);}});
  app.addEventListener("change",e=>{const el=e.target;if(el.id==="unit-select"){const previous=unitId;if(screen==="game"&&attempt&&!confirm("Leave this attempt? Unsubmitted answers will be lost.")){el.value=previous;return;}unitId=el.value;attempt=null;result=null;screen="map";render(true);}else if(el.classList.contains("revision-check")){const idx=Number(el.dataset.index);unit().revised=el.checked?[...new Set([...unit().revised,idx])]:unit().revised.filter(i=>i!==idx);save();render();}});
  app.addEventListener("submit",e=>{if(e.target.id!=="profile-form")return;e.preventDefault();const name=document.getElementById("explorer-name").value.trim();if(!name)return;if(storage.explorers.some(x=>x.name.toLowerCase()===name.toLowerCase())){const er=document.getElementById("profile-error");er.hidden=false;er.textContent="Choose a different nickname or select the existing explorer.";return;}const id="explorer-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);storage.explorers.push({id,name,units:{}});storage.active=id;dialog=null;screen="map";attempt=null;result=null;save();render(true);});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&dialog){dialog=null;render();}});
  setInterval(()=>{if(attempt&&screen==="game"){const t=document.getElementById("timer");if(t)t.textContent="⏱ "+fmt(now()-attempt.start);}},250);

  function drawDiagram(canvas,type){
    const c=canvas.getContext("2d");if(!c)return;
    c.clearRect(0,0,440,200);
    function line(x,y,xx,yy,color="#205b66",width=3){c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.strokeStyle=color;c.lineWidth=width;c.lineCap="round";c.stroke();}
    function poly(points,fill){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();c.strokeStyle="#235b66";c.lineWidth=3;c.stroke();}
    function text(t,x,y,size=15,color="#204f59"){c.fillStyle=color;c.font="bold "+size+"px system-ui";c.textAlign="center";c.textBaseline="middle";c.fillText(t,x,y);}
    function arrow(x,y,xx,yy,color="#cf7944",width=4){line(x,y,xx,yy,color,width);const a=Math.atan2(yy-y,xx-x);line(xx,yy,xx-11*Math.cos(a-.55),yy-11*Math.sin(a-.55),color,width);line(xx,yy,xx-11*Math.cos(a+.55),yy-11*Math.sin(a+.55),color,width);}
    function box(x,y,w,h,color="#f9ce76"){c.fillStyle=color;c.fillRect(x,y,w,h);c.strokeStyle="#285964";c.lineWidth=3;c.strokeRect(x,y,w,h);}
    if(type==="triangle"){poly([[144,148],[144,43],[284,148]],"#91d1b6");line(144,133,159,133);line(159,133,159,148);text("3 m",117,96);text("4 m",214,174);text("?",224,83,23,"#b4742d");}
    else if(type==="rectangle"){box(117,52,208,88,"#96d1ac");text("8 m",221,165);text("3 m",93,96);text("Area = ?",221,96,19);}
    else if(type==="circle"){c.beginPath();c.arc(220,95,65,0,Math.PI*2);c.fillStyle="#99d8be";c.fill();c.strokeStyle="#255965";c.lineWidth=3;c.stroke();line(220,95,285,95,"#b57537",3);c.beginPath();c.arc(220,95,4,0,Math.PI*2);c.fillStyle="#22545e";c.fill();text("7 m",252,78);text("Circumference = ?",220,177,14);}
    else if(type==="parallelogram"){poly([[105,146],[151,52],[320,52],[274,146]],"#95d3af");c.setLineDash([6,5]);line(151,52,151,146,"#986a36",2);c.setLineDash([]);line(151,134,163,134);line(163,134,163,146);text("4 m",179,99);text("6 m",190,170);}
    else if(type==="force"){box(177,64,86,70);text("Crate",220,99);arrow(270,98,386,98);arrow(170,98,90,98,"#308b8e");text("12 N",328,75);text("5 N",129,75);text("Net force = ?",220,165,16);}
    else if(type==="mass"){box(170,68,100,70);text("4 kg",220,103,21);arrow(276,102,385,102);text("3 m/s²",334,78);text("F = ?",220,166,19);}
    else if(type==="speed"){line(82,145,358,145,"#43858e",4);box(104,85,75,40);[120,163].forEach(x=>{c.beginPath();c.arc(x,128,9,0,2*Math.PI);c.fillStyle="#204f59";c.fill()});arrow(190,104,345,104);text("120 m",267,78);text("20 s",220,174);text("Speed = ?",220,34,18);}
    else if(type==="acceleration"){box(70,80,70,55);box(300,80,70,55);text("2 m/s",105,65);text("10 m/s",335,65);arrow(150,107,290,107);text("4 s",220,82);text("Acceleration = ?",220,167,18);}
  }
  save();render();
})();
