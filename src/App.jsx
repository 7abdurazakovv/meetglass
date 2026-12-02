import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Video,
  Keyboard,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Sun,
  Moon,
  Settings,
  UserCheck,
  Copy,
  Check,
  Clock,
  Send,
  Plus,
  Users,
  MessageSquare,
  Bot
} from 'lucide-react';
import ControlBar from './components/ControlBar.jsx';
import AuthModal from './components/AuthModal.jsx';
import { useWebRTC } from './hooks/useWebRTC.js';
import {
  getFirebaseServices,
  getSavedFirebaseConfig,
  saveFirebaseConfig,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from './firebase.js';

function generateRoomCode() {
  const part = () => Math.random().toString(36).substring(2, 6);
  return `${part()}-${part()}-${part()}`;
}

function formatLocalIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekDays(offsetWeeks = 0) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day === 0 ? -6 : 1 - day) + offsetWeeks * 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMon);
  const labels = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  return labels.map((label, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    return {
      label,
      dateNum: d.getDate(),
      iso: formatLocalIso(d),
      fullLabel: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })
    };
  });
}

function RemoteVideoTile({ peer }) {
  const videoRef = useRef(null);
  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div className="relative overflow-hidden rounded-3xl bg-slate-900 border border-white/15 shadow-xl flex items-center justify-center min-h-[220px]">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className="w-full h-full object-cover"
      />
      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/55 backdrop-blur-md px-3 py-1 text-xs text-white">
        <span>{peer.user?.name || 'Ishtirokchi'}</span>
        {peer.handRaised && <span>✋</span>}
      </div>
    </div>
  );
}

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [user, setUser] = useState({
    uid: 'guest-local',
    name: 'Host User',
    provider: 'guest'
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [firebaseModalOpen, setFirebaseModalOpen] = useState(false);
  const [fbConfigVersion, setFbConfigVersion] = useState(0);
  const [fbConfigText, setFbConfigText] = useState(() =>
    JSON.stringify(
      getSavedFirebaseConfig() || {
        apiKey: '',
        authDomain: '',
        projectId: '',
        storageBucket: '',
        messagingSenderId: '',
        appId: ''
      },
      null,
      2
    )
  );

  // Lobby & Calendar state
  const [roomInput, setRoomInput] = useState('');
  const [activeRoom, setActiveRoom] = useState(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const weekDays = getWeekDays(weekOffset);
  const todayIso = formatLocalIso(new Date());
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);

  const [meetings, setMeetings] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('meet_liquid_history') || '[]');
    } catch {
      return [];
    }
  });
  const [newMeetingTitle, setNewMeetingTitle] = useState('');
  const [newMeetingTime, setNewMeetingTime] = useState('18:00');

  // Media streams & devices
  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [audioDevices, setAudioDevices] = useState([]);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [mediaNotice, setMediaNotice] = useState('');

  // In-call UI states
  const [reactions, setReactions] = useState([]);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [captionText, setCaptionText] = useState('');
  const [handRaised, setHandRaised] = useState(false);
  const [sidePanel, setSidePanel] = useState(null); // 'chat' | 'ai' | 'people' | null
  const [copiedCode, setCopiedCode] = useState(false);

  // Chat & AI
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiResponse, setAiResponse] = useState(
    'Salom! Men uchrashuv AI yordamchisiman. Uchrashuv xulosasini tuzish yoki savollarga javob berish uchun yozing.'
  );

  const localVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const callStartTimeRef = useRef(null);
  const whiteboardIntervalRef = useRef(null);

  const handleIncomingChat = useCallback((msg) => {
    setChatMessages((prev) => [...prev, msg]);
  }, []);

  const { remotePeers, broadcastState, sendChatMessage } = useWebRTC({
    roomId: activeRoom,
    localUser: user,
    localStream,
    screenStream,
    onChatMessage: handleIncomingChat
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('meet_liquid_history', JSON.stringify(meetings));
  }, [meetings]);

  // Load Firestore meetings if configured
  useEffect(() => {
    const { db, isConfigured } = getFirebaseServices();
    if (!isConfigured || !db) return;
    const q = query(collection(db, 'meetings'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        if (list.length) setMeetings(list);
      },
      () => {}
    );
    return () => unsub();
  }, [fbConfigVersion]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const devs = await navigator.mediaDevices.enumerateDevices();
    setAudioDevices(devs.filter((d) => d.kind === 'audioinput'));
    setVideoDevices(devs.filter((d) => d.kind === 'videoinput'));
  }, []);

  const startLocalMedia = useCallback(
    async (audioId = selectedAudioId, videoId = selectedVideoId) => {
      setMediaNotice('');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioId ? { deviceId: { exact: audioId } } : true,
          video: videoId
            ? { deviceId: { exact: videoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
        });
        setLocalStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return stream;
        });
        setMicOn(true);
        setCamOn(true);
        await refreshDevices();
      } catch (err) {
        setMediaNotice(
          `Kamera yoki mikrofon ruxsati olinmadi (${err.message}). Brauzer sozlamalaridan ruxsat bering.`
        );
      }
    },
    [selectedAudioId, selectedVideoId, refreshDevices]
  );

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeRoom]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream]);

  // Speech recognition for live captions
  useEffect(() => {
    if (!captionsOn || !activeRoom) {
      setCaptionText('');
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setCaptionText('Brauzeringizda jonli ovozli subtitr (SpeechRecognition) qo‘llab-quvvatlanmaydi.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'uz-UZ';
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(' ');
      setCaptionText(transcript);
    };
    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setCaptionText('Subtitrlar uchun mikrofon ruxsati kerak.');
      }
    };
    try {
      recognition.start();
    } catch {}
    return () => {
      try {
        recognition.stop();
      } catch {}
    };
  }, [captionsOn, activeRoom]);

  const stopScreenAndWhiteboard = useCallback(() => {
    if (whiteboardIntervalRef.current) {
      clearInterval(whiteboardIntervalRef.current);
      whiteboardIntervalRef.current = null;
    }
    setScreenStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
  }, []);

  const enterRoom = async (code, title = 'Tezkor uchrashuv') => {
    const cleanCode = code
      .trim()
      .replace(/^https?:\/\/[^/]+\//, '')
      .replace(/[/?#]+/g, '-');
    if (!cleanCode) return;
    callStartTimeRef.current = Date.now();
    setActiveRoom(cleanCode);
    await startLocalMedia();

    const record = {
      id: `${Date.now()}`,
      code: cleanCode,
      title,
      date: todayIso,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'completed',
      host: user.name
    };
    setMeetings((prev) => [record, ...prev]);

    const { db, isConfigured } = getFirebaseServices();
    if (isConfigured && db) {
      addDoc(collection(db, 'meetings'), {
        ...record,
        createdAt: serverTimestamp()
      }).catch(() => {});
    }
  };

  const leaveRoom = () => {
    localStream?.getTracks().forEach((t) => t.stop());
    stopScreenAndWhiteboard();
    setLocalStream(null);
    setActiveRoom(null);
    setSidePanel(null);
    setHandRaised(false);
    setChatMessages([]);
  };

  const handleToggleMic = () => {
    if (!localStream) return;
    const next = !micOn;
    localStream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicOn(next);
  };

  const handleToggleCam = () => {
    if (!localStream) return;
    const next = !camOn;
    localStream.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamOn(next);
  };

  const handleStartWhiteboardShare = () => {
    stopScreenAndWhiteboard();
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    let frame = 0;

    const draw = () => {
      if (!ctx) return;
      frame += 1;
      const grad = ctx.createLinearGradient(0, 0, 1280, 720);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 720);

      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText('Meet Liquid — Live Presentation Screen', 70, 110);

      ctx.font = '26px sans-serif';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(`Room: ${activeRoom}  |  Presenter: ${user.name}`, 70, 165);
      ctx.fillText(`Live Stream Frame #${frame} — ${new Date().toLocaleTimeString()}`, 70, 215);
    };

    draw();
    const interval = setInterval(draw, 500);
    whiteboardIntervalRef.current = interval;
    const stream = canvas.captureStream(15);
    stream.getVideoTracks()[0].onended = () => {
      if (whiteboardIntervalRef.current === interval) {
        clearInterval(interval);
        whiteboardIntervalRef.current = null;
      }
    };
    setScreenStream(stream);
    broadcastState({ isScreenSharing: true });
    setMediaNotice('Interaktiv taqdimot ekrani WebRTC orqali ulashildi.');
  };

  const handleToggleScreenShare = async () => {
    if (screenStream) {
      stopScreenAndWhiteboard();
      broadcastState({ isScreenSharing: false });
      return;
    }
    setMediaNotice('');
    try {
      let displayStream;
      try {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: 'always' },
          audio: true
        });
      } catch {
        displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      }
      displayStream.getVideoTracks()[0].onended = () => {
        setScreenStream(null);
        broadcastState({ isScreenSharing: false });
      };
      setScreenStream(displayStream);
      broadcastState({ isScreenSharing: true });
    } catch (err) {
      setMediaNotice(
        `Brauzer tizim ekranini ulashishni chekladi (${err.message}). Taqdimot doskasi avtomatik yoqildi.`
      );
      handleStartWhiteboardShare();
    }
  };

  const handleSendReaction = (emoji) => {
    const id = `${Date.now()}-${Math.random()}`;
    setReactions((prev) => [...prev, { id, emoji, left: 20 + Math.random() * 60 }]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2500);
  };

  const handleScheduleMeeting = (e) => {
    e.preventDefault();
    if (!newMeetingTitle.trim()) return;
    const code = generateRoomCode();
    const item = {
      id: `${Date.now()}`,
      code,
      title: newMeetingTitle.trim(),
      date: selectedDateIso,
      time: newMeetingTime,
      status: 'scheduled',
      host: user.name
    };
    setMeetings((prev) => [item, ...prev]);
    setNewMeetingTitle('');

    const { db, isConfigured } = getFirebaseServices();
    if (isConfigured && db) {
      addDoc(collection(db, 'meetings'), {
        ...item,
        createdAt: serverTimestamp()
      }).catch(() => {});
    }
  };

  const handleAskAI = () => {
    const q = aiPrompt.trim() || 'Uchrashuv xulosasini tuzib ber';
    const summary = `AI Xulosa (${activeRoom || 'Lobby'}): Ishtirokchilar soni ${
      Object.keys(remotePeers).length + 1
    } nafar. So'rov: "${q}". Asosiy tavsiya: barcha vazifalar va keyingi uchrashuv vaqti kalendarda belgilandi.`;
    setAiResponse(summary);
    setAiPrompt('');
  };

  const filteredMeetings = meetings.filter((m) => m.date === selectedDateIso);
  const remoteList = Object.values(remotePeers);

  // ==================== IN-CALL STAGE ====================
  if (activeRoom) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-slate-950 text-white flex flex-col justify-between relative">
        {/* Top Call Info Pill */}
        <div className="flex items-center justify-between px-4 pt-3 z-30">
          <div className="ios26-dock flex items-center gap-2.5 rounded-full px-4 py-2 text-xs">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-semibold tracking-wide">{activeRoom}</span>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(activeRoom).catch(() => {});
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="p-1 rounded-full hover:bg-white/15"
              title="Kodni nusxalash"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidePanel(sidePanel === 'ai' ? null : 'ai')}
              className="ios26-dock flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-white/10"
            >
              <Sparkles className="w-4 h-4" /> AI
            </button>
            <button
              onClick={() => setSidePanel(sidePanel === 'chat' ? null : 'chat')}
              className="ios26-dock flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium hover:bg-white/10"
            >
              <MessageSquare className="w-4 h-4" /> Chat
            </button>
          </div>
        </div>

        {mediaNotice && (
          <div className="mx-auto mt-2 z-30 max-w-xl rounded-2xl bg-amber-500/20 border border-amber-400/40 px-4 py-2 text-xs text-amber-200 text-center">
            {mediaNotice}
          </div>
        )}

        {/* Main Video Grid + Optional Side Panel */}
        <div className="flex-1 flex gap-3 p-3 sm:p-4 overflow-hidden">
          <div
            className={`flex-1 grid gap-3 overflow-y-auto ${
              screenStream || remoteList.length > 0
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 max-w-4xl mx-auto w-full'
            }`}
          >
            {/* Shared Screen Tile */}
            {screenStream && (
              <div className="relative overflow-hidden rounded-3xl bg-slate-900 border-2 border-sky-400/60 shadow-2xl flex items-center justify-center min-h-[240px]">
                <video
                  ref={screenVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain"
                />
                <div className="absolute top-3 left-3 rounded-full bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950">
                  Siz ekran ulashyapsiz
                </div>
              </div>
            )}

            {/* Local Camera Tile */}
            <div className="relative overflow-hidden rounded-3xl bg-slate-900 border border-white/15 shadow-xl flex items-center justify-center min-h-[240px]">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover mirror-video ${!camOn ? 'hidden' : ''}`}
              />
              {!camOn && (
                <div className="flex flex-col items-center gap-3">
                  <div className="h-20 w-20 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-500 flex items-center justify-center text-2xl font-bold">
                    {user.name?.[0]?.toUpperCase() || 'U'}
                  </div>
                  <span className="text-sm text-white/70">Kamera o‘chirilgan</span>
                </div>
              )}
              <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/55 backdrop-blur-md px-3 py-1 text-xs">
                <span>{user.name} (Siz)</span>
                {!micOn && <span className="text-rose-400">• Mute</span>}
                {handRaised && <span>✋</span>}
              </div>
            </div>

            {/* Remote WebRTC Peers */}
            {remoteList.map((peer) => (
              <RemoteVideoTile key={peer.id} peer={peer} />
            ))}
          </div>

          {/* Side Panel (Chat / AI / People) */}
          {sidePanel && (
            <div className="ios26-dock w-80 sm:w-96 rounded-3xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="font-semibold text-sm">
                  {sidePanel === 'chat' && 'Uchrashuv chati'}
                  {sidePanel === 'ai' && 'AI Yordamchi'}
                  {sidePanel === 'people' && `Ishtirokchilar (${remoteList.length + 1})`}
                </span>
                <button
                  onClick={() => setSidePanel(null)}
                  className="text-xs text-white/60 hover:text-white"
                >
                  Yopish
                </button>
              </div>

              {sidePanel === 'chat' && (
                <>
                  <div className="flex-1 overflow-y-auto space-y-2 py-3 text-xs">
                    {chatMessages.length === 0 && (
                      <div className="text-white/50 text-center mt-8">Hozircha xabarlar yo‘q</div>
                    )}
                    {chatMessages.map((m, idx) => (
                      <div key={idx} className="rounded-2xl bg-white/10 p-2.5">
                        <div className="font-semibold text-sky-300">{m.sender}</div>
                        <div className="mt-0.5">{m.text}</div>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      const text = chatInput.trim();
                      setChatMessages((prev) => [...prev, { sender: user.name, text }]);
                      sendChatMessage(text);
                      setChatInput('');
                    }}
                    className="flex gap-2 pt-2"
                  >
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Xabar yozing..."
                      className="flex-1 rounded-full bg-white/10 px-3.5 py-2 text-xs outline-none"
                    />
                    <button type="submit" className="p-2 rounded-full bg-sky-500 text-slate-950">
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </>
              )}

              {sidePanel === 'ai' && (
                <div className="flex-1 flex flex-col justify-between py-3 text-xs">
                  <div className="rounded-2xl bg-sky-500/15 border border-sky-400/30 p-3 leading-relaxed text-sky-100">
                    {aiResponse}
                  </div>
                  <div className="flex gap-2 mt-3">
                    <input
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="AI ga savol bering..."
                      className="flex-1 rounded-full bg-white/10 px-3.5 py-2 outline-none"
                    />
                    <button
                      onClick={handleAskAI}
                      className="px-3.5 py-2 rounded-full bg-sky-400 text-slate-950 font-semibold"
                    >
                      So‘rash
                    </button>
                  </div>
                </div>
              )}

              {sidePanel === 'people' && (
                <div className="flex-1 overflow-y-auto py-3 space-y-2 text-xs">
                  <div className="rounded-2xl bg-white/10 p-3 flex items-center justify-between">
                    <span>{user.name} (Siz)</span>
                    <span className="text-emerald-400">Online</span>
                  </div>
                  {remoteList.map((p) => (
                    <div key={p.id} className="rounded-2xl bg-white/10 p-3 flex items-center justify-between">
                      <span>{p.user?.name || 'Ishtirokchi'}</span>
                      <span className="text-emerald-400">Online</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Floating Emoji Reactions */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-40">
          {reactions.map((r) => (
            <div
              key={r.id}
              style={{ left: `${r.left}%`, bottom: '96px' }}
              className="absolute text-4xl animate-reaction"
            >
              {r.emoji}
            </div>
          ))}
        </div>

        {/* Live Captions Banner */}
        {captionsOn && captionText && (
          <div className="mx-auto mb-1 max-w-2xl rounded-2xl bg-black/75 px-4 py-2 text-center text-xs sm:text-sm text-white">
            {captionText}
          </div>
        )}

        {/* Bottom Control Bar */}
        <ControlBar
          micOn={micOn}
          onToggleMic={handleToggleMic}
          audioDevices={audioDevices}
          selectedAudioId={selectedAudioId}
          onSelectAudioDevice={(id) => {
            setSelectedAudioId(id);
            startLocalMedia(id, selectedVideoId);
          }}
          camOn={camOn}
          onToggleCam={handleToggleCam}
          videoDevices={videoDevices}
          selectedVideoId={selectedVideoId}
          onSelectVideoDevice={(id) => {
            setSelectedVideoId(id);
            startLocalMedia(selectedAudioId, id);
          }}
          screenSharing={Boolean(screenStream)}
          onToggleScreenShare={handleToggleScreenShare}
          onStartWhiteboardShare={handleStartWhiteboardShare}
          onSendReaction={handleSendReaction}
          captionsOn={captionsOn}
          onToggleCaptions={() => setCaptionsOn((v) => !v)}
          handRaised={handRaised}
          onToggleHand={() => {
            const next = !handRaised;
            setHandRaised(next);
            broadcastState({ handRaised: next });
          }}
          moreMenuOpen={Boolean(sidePanel)}
          onToggleMoreMenu={() => setSidePanel((prev) => (prev ? null : 'people'))}
          onLeaveCall={leaveRoom}
        />
      </div>
    );
  }

  // ==================== HOME / LOBBY SCREEN (IMAGE 1 + iOS 26) ====================
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-sky-50 to-indigo-100 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 text-slate-900 dark:text-white transition-colors">
      {/* Top Navbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-4">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-sky-500 to-emerald-400 flex items-center justify-center text-white shadow-lg">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight">Meet Liquid</span>
            <span className="ml-2 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
              iOS 26
            </span>
          </div>
        </div>

        {/* Center Join & New Bar (Matches Image 1) */}
        <div className="ios26-glass flex items-center gap-2 rounded-full p-1.5 w-full md:w-auto order-3 md:order-2">
          <div className="flex items-center gap-2 pl-3 flex-1">
            <Keyboard className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="Enter a code or link"
              className="bg-transparent text-sm outline-none w-full md:w-56"
            />
          </div>
          <button
            onClick={() => enterRoom(roomInput, 'Kod orqali uchrashuv')}
            disabled={!roomInput.trim()}
            className="rounded-full px-4 py-1.5 text-sm font-semibold text-sky-600 dark:text-sky-300 disabled:opacity-40 hover:bg-sky-500/10 transition"
          >
            Join
          </button>
          <button
            onClick={() => enterRoom(generateRoomCode(), 'Yangi tezkor uchrashuv')}
            className="flex items-center gap-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-1.5 text-sm font-semibold shadow transition"
          >
            <Video className="w-4 h-4" /> New
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 order-2 md:order-3">
          <button
            onClick={() => setFirebaseModalOpen(true)}
            className="ios26-glass rounded-full p-2.5 hover:scale-105 transition"
            title="Firebase sozlamalari"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            onClick={() => setDarkMode((v) => !v)}
            className="ios26-glass rounded-full p-2.5 hover:scale-105 transition"
            title="Mavzuni almashtirish"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setAuthModalOpen(true)}
            className="ios26-glass flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold hover:scale-105 transition"
          >
            <UserCheck className="w-4 h-4 text-sky-500" />
            <span className="max-w-[110px] truncate">{user.name}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto max-w-5xl px-4 sm:px-8 py-6 space-y-6">
        {/* Weekly Calendar Strip (Matches Image 1) */}
        <div className="ios26-glass rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold">
                {weekDays.find((d) => d.iso === selectedDateIso)?.fullLabel || 'Today'}
              </h1>
              <CalendarIcon className="w-5 h-5 text-sky-500" />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setWeekOffset((w) => w - 1)}
                className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
                {weekDays.map((d) => {
                  const active = d.iso === selectedDateIso;
                  return (
                    <button
                      key={d.iso}
                      onClick={() => setSelectedDateIso(d.iso)}
                      className={`flex flex-col items-center justify-center w-11 h-14 rounded-2xl text-xs transition ${
                        active
                          ? 'bg-sky-500 text-white font-bold shadow-lg shadow-sky-500/30'
                          : 'hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      <span className="text-[10px] opacity-75">{d.label}</span>
                      <span className="text-sm mt-0.5">{d.dateNum}</span>
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setWeekOffset((w) => w + 1)}
                className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Schedule Form */}
          <form onSubmit={handleScheduleMeeting} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newMeetingTitle}
              onChange={(e) => setNewMeetingTitle(e.target.value)}
              placeholder="Yangi uchrashuv mavzusi (masalan: Jamoa yig'ilishi)"
              className="flex-1 min-w-[200px] rounded-2xl px-4 py-2.5 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/10 text-sm outline-none"
            />
            <input
              type="time"
              value={newMeetingTime}
              onChange={(e) => setNewMeetingTime(e.target.value)}
              className="rounded-2xl px-3 py-2.5 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/10 text-sm outline-none"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white px-4 py-2.5 text-sm font-semibold transition"
            >
              <Plus className="w-4 h-4" /> Rejalashtirish
            </button>
          </form>
        </div>

        {/* Meetings List / Empty State */}
        <div className="ios26-glass rounded-3xl p-6">
          {filteredMeetings.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="mx-auto h-16 w-16 rounded-3xl bg-sky-500/15 flex items-center justify-center text-sky-500">
                <Video className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-bold">No meetings scheduled for this day</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Yangi uchrashuv boshlang yoki yuqoridagi kalendardan rejalashtiring
              </p>
              <button
                onClick={() => enterRoom(generateRoomCode(), 'Tezkor uchrashuv')}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2.5 text-sm font-semibold shadow-lg transition"
              >
                <Video className="w-4 h-4" /> New Meeting
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Tanlangan kundagi uchrashuvlar ({filteredMeetings.length})
              </h3>
              {filteredMeetings.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/60 dark:bg-white/5 p-4 border border-black/5 dark:border-white/10"
                >
                  <div>
                    <div className="font-semibold text-base">{m.title}</div>
                    <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {m.time}
                      </span>
                      <span>Kod: {m.code}</span>
                      <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-sky-600 dark:text-sky-300">
                        {m.status === 'completed' ? 'Bo‘lib o‘tgan' : 'Rejalashtirilgan'}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => enterRoom(m.code, m.title)}
                    className="rounded-full bg-sky-500 hover:bg-sky-600 text-white px-4 py-2 text-xs font-semibold transition"
                  >
                    Qo‘shilish
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Quick Assistant Card */}
        <div className="ios26-glass rounded-3xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-500">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <div className="font-semibold text-sm">AI Meeting Assistant</div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{aiResponse}</p>
            </div>
          </div>
          <button
            onClick={handleAskAI}
            className="shrink-0 rounded-full bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-2 text-xs font-semibold transition"
          >
            AI Xulosa olish
          </button>
        </div>
      </main>

      {/* Auth Modal */}
      {authModalOpen && (
        <AuthModal
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={(u) => setUser(u)}
        />
      )}

      {/* Firebase Config Modal */}
      {firebaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-4">
          <div className="ios26-glass w-full max-w-lg rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Firebase Config JSON</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Firebase Console &rarr; Project Settings &rarr; Web App config obyektini joylang:
            </p>
            <textarea
              rows={8}
              value={fbConfigText}
              onChange={(e) => setFbConfigText(e.target.value)}
              className="w-full rounded-2xl bg-black/10 dark:bg-black/40 p-3 font-mono text-xs outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setFirebaseModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-semibold hover:bg-white/10"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => {
                  try {
                    const parsed = JSON.parse(fbConfigText);
                    saveFirebaseConfig(parsed);
                    setFbConfigVersion((v) => v + 1);
                    setFirebaseModalOpen(false);
                  } catch {
                    alert("Noto'g'ri JSON format!");
                  }
                }}
                className="px-5 py-2 rounded-full bg-sky-500 text-white text-xs font-semibold"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
