import React, { useRef, useState } from 'react';
import {
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  Send,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { Badge, Button, Card, InlineAlert, SectionHeader, Tabs } from '../ui/Primitives';

export const LiveClassPage: React.FC = () => {
  const { role, user, pushToast } = useLMS();
  const isTeacher = role === 'teacher';

  const [micOn, setMicOn] = useState(isTeacher);
  const [camOn, setCamOn] = useState(isTeacher);
  const [sharing, setSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [recording, setRecording] = useState(true);
  const [sideTab, setSideTab] = useState('chat');
  const [stageMode, setStageMode] = useState<'video' | 'whiteboard' | 'breakout'>('video');

  const [chatMsg, setChatMsg] = useState('');
  const [messages, setMessages] = useState([
    { sender: 'Dr. Aravind Narayanan', text: 'Welcome everyone! Keep your Wheatstone Bridge notes ready.' },
    { sender: 'Kavya S.', text: 'Good morning sir, ready!' },
  ]);
  const [pollVote, setPollVote] = useState<string | null>(null);

  // Interactive whiteboard canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const startDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    drawingRef.current = true;
  };
  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };
  const endDraw = () => { drawingRef.current = false; };
  const clearBoard = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Live Class — Kirchhoff's Rules & Wheatstone Bridge"
        subtitle={`Room Phy-Live-12A · ${isTeacher ? 'Teacher Host Controls Active' : 'Student Participant Controls'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {recording && <Badge tone="red"><Radio className="h-3 w-3" /> Recording (Consent Recorded)</Badge>}
            <Badge tone="blue"><Users className="h-3 w-3" /> 32 Participants</Badge>
          </div>
        }
      />

      {recording && (
        <InlineAlert tone="info">
          This session is being recorded with institutional consent for revision transcripts and low-bandwidth playback.
        </InlineAlert>
      )}

      <div className="grid xl:grid-cols-4 gap-4">
        {/* Main Stage */}
        <div className="xl:col-span-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={stageMode === 'video' ? 'primary' : 'outline'} onClick={() => setStageMode('video')}>Video &amp; Screen</Button>
            <Button size="sm" variant={stageMode === 'whiteboard' ? 'primary' : 'outline'} onClick={() => setStageMode('whiteboard')}>Whiteboard</Button>
            <Button size="sm" variant={stageMode === 'breakout' ? 'primary' : 'outline'} onClick={() => setStageMode('breakout')}>Breakout Groups</Button>
          </div>

          <Card className="overflow-hidden">
            {stageMode === 'video' && (
              <div className="bg-slate-900 text-white p-6 min-h-[340px] flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>{sharing ? 'Presenting: Wheatstone_Bridge_Slides.pptx' : 'Instructor Video Stream'}</span>
                  <span className="tabular-nums">LIVE · 00:18:42</span>
                </div>
                <div className="my-8 text-center">
                  <div className="h-20 w-20 rounded-full bg-blue-700 mx-auto flex items-center justify-center text-2xl font-semibold">AN</div>
                  <p className="mt-3 text-base font-semibold">Dr. Aravind Narayanan</p>
                  <p className="text-xs text-slate-400">Physics · Class 12-A (TN State Board)</p>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {['Kavya S.', 'Arjun K.', 'Nandhini R.', 'Siddharth M.'].map((name) => (
                    <div key={name} className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-[11px] text-center">
                      {name}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stageMode === 'whiteboard' && (
              <div className="p-4 bg-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">Interactive Whiteboard — drag mouse/touch to sketch circuits</span>
                  <Button size="sm" variant="outline" onClick={clearBoard}>Clear Board</Button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={760}
                  height={320}
                  onMouseDown={startDraw}
                  onMouseMove={draw}
                  onMouseUp={endDraw}
                  onMouseLeave={endDraw}
                  className="w-full h-72 border border-slate-300 rounded-lg bg-slate-50 cursor-crosshair"
                />
              </div>
            )}

            {stageMode === 'breakout' && (
              <div className="p-5 grid sm:grid-cols-3 gap-3 bg-slate-50 min-h-[300px]">
                {['Group 1: KCR Practice', 'Group 2: KVR Loop Signs', 'Group 3: Meter Bridge Lab'].map((g, i) => (
                  <div key={g} className="p-4 bg-white rounded-xl border border-slate-200 flex flex-col justify-between">
                    <div>
                      <Badge tone="blue">Room {i + 1}</Badge>
                      <h3 className="text-sm font-semibold text-slate-900 mt-2">{g}</h3>
                      <p className="text-xs text-slate-500 mt-1">{[10, 11, 11][i]} learners active</p>
                    </div>
                    <Button size="sm" variant="outline" className="mt-4" onClick={() => pushToast(`Joined ${g}`, 'info')}>Join Room</Button>
                  </div>
                ))}
              </div>
            )}

            {/* Separate Teacher vs Student Controls */}
            <div className="p-3.5 bg-slate-950 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={micOn ? 'secondary' : 'danger'} onClick={() => setMicOn(!micOn)}>
                  {micOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />} {micOn ? 'Mute' : 'Unmute'}
                </Button>
                <Button size="sm" variant={camOn ? 'secondary' : 'danger'} onClick={() => setCamOn(!camOn)}>
                  {camOn ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />} {camOn ? 'Stop Video' : 'Start Video'}
                </Button>
                <Button size="sm" variant={handRaised ? 'primary' : 'secondary'} onClick={() => { setHandRaised(!handRaised); pushToast(!handRaised ? 'Hand raised' : 'Hand lowered', 'info'); }}>
                  <Hand className="h-3.5 w-3.5" /> {handRaised ? 'Lower Hand' : 'Raise Hand'}
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {isTeacher ? (
                  <>
                    <Button size="sm" variant={sharing ? 'primary' : 'secondary'} onClick={() => setSharing(!sharing)}>
                      <MonitorUp className="h-3.5 w-3.5" /> {sharing ? 'Stop Share' : 'Share Screen'}
                    </Button>
                    <Button size="sm" variant={recording ? 'danger' : 'secondary'} onClick={() => setRecording(!recording)}>
                      {recording ? 'Stop Recording' : 'Record (Consent)'}
                    </Button>
                    <Button size="sm" variant="outline" className="text-white border-slate-600 bg-transparent hover:bg-slate-800" onClick={() => pushToast('Attendance snapshot exported (32/34 present)', 'success')}>
                      Take Attendance
                    </Button>
                  </>
                ) : (
                  <Badge tone="slate" className="bg-slate-800 text-slate-200 border-slate-700">Student View Only</Badge>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* Side Collaboration Panel */}
        <Card className="p-3.5 flex flex-col max-h-[500px]">
          <Tabs
            tabs={[
              { id: 'chat', label: 'Chat' },
              { id: 'polls', label: 'Polls' },
              { id: 'qa', label: 'Q&A' },
              { id: 'notes', label: 'Notes' },
            ]}
            active={sideTab}
            onChange={setSideTab}
          />
          {sideTab === 'chat' && (
            <div className="flex-1 flex flex-col justify-between pt-3 min-h-[260px]">
              <div className="space-y-2 overflow-y-auto max-h-64">
                {messages.map((m, i) => (
                  <div key={i} className="p-2 rounded bg-slate-50 text-xs">
                    <p className="font-semibold text-slate-900">{m.sender}</p>
                    <p className="text-slate-700">{m.text}</p>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatMsg.trim()) return;
                  setMessages((p) => [...p, { sender: user.name.split(' ')[0], text: chatMsg }]);
                  setChatMsg('');
                }}
                className="flex gap-1.5 pt-2 border-t border-slate-100 mt-2"
              >
                <input value={chatMsg} onChange={(e) => setChatMsg(e.target.value)} placeholder="Type message..." className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <Button type="submit" size="sm"><Send className="h-3.5 w-3.5" /></Button>
              </form>
            </div>
          )}
          {sideTab === 'polls' && (
            <div className="pt-3 space-y-2 text-xs">
              <p className="font-semibold text-slate-900">Quick Poll: When is a Wheatstone bridge balanced?</p>
              {['P/Q = R/S (Ig = 0)', 'P + Q = R + S', 'All resistors equal'].map((opt) => (
                <button
                  key={opt}
                  onClick={() => { setPollVote(opt); pushToast('Poll vote recorded', 'success'); }}
                  className={`w-full p-2.5 rounded-lg border text-left ${pollVote === opt ? 'bg-blue-50 border-blue-600 text-blue-900 font-medium' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
          {sideTab === 'qa' && (
            <div className="pt-3 space-y-2 text-xs text-slate-700">
              <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                <p className="font-semibold">Q: Does cell EMF affect balance ratio?</p>
                <p className="text-emerald-700 mt-1">A: No — ratio depends solely on resistances.</p>
              </div>
            </div>
          )}
          {sideTab === 'notes' && (
            <div className="pt-3 space-y-2 text-xs text-slate-600">
              <p className="font-semibold text-slate-900">Auto-Transcript &amp; Shared Resources</p>
              <p>08:10 — KCR applied at node B.</p>
              <p>14:25 — Shared: Meter Bridge Lab Sheet.pdf</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
