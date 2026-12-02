import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  Smile,
  Subtitles,
  Hand,
  MoreVertical,
  PhoneOff,
  ChevronUp,
  MoreHorizontal,
  Presentation
} from 'lucide-react';

const REACTIONS = ['👍', '❤️', '😂', '👏', '🎉', '🔥'];

export default function ControlBar({
  micOn,
  onToggleMic,
  audioDevices,
  selectedAudioId,
  onSelectAudioDevice,
  camOn,
  onToggleCam,
  videoDevices,
  selectedVideoId,
  onSelectVideoDevice,
  screenSharing,
  onToggleScreenShare,
  onStartWhiteboardShare,
  onSendReaction,
  captionsOn,
  onToggleCaptions,
  handRaised,
  onToggleHand,
  onToggleMoreMenu,
  moreMenuOpen,
  onLeaveCall
}) {
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [videoMenuOpen, setVideoMenuOpen] = useState(false);
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);

  return (
    <div className="relative z-40 flex flex-col items-center px-3 pb-4 pt-2 select-none">
      {/* Audio Devices Popover */}
      {audioMenuOpen && (
        <div className="ios26-dock mb-3 w-72 rounded-2xl p-3 text-xs text-white shadow-2xl">
          <div className="mb-2 font-semibold text-white/70 uppercase tracking-wider">Mikrofon tanlash</div>
          {audioDevices.length === 0 && (
            <div className="text-white/60 py-1">Standart tizim mikrofoni</div>
          )}
          {audioDevices.map((dev, i) => (
            <button
              key={dev.deviceId || i}
              onClick={() => {
                onSelectAudioDevice(dev.deviceId);
                setAudioMenuOpen(false);
              }}
              className={`w-full text-left px-2.5 py-2 rounded-xl transition flex items-center justify-between ${
                selectedAudioId === dev.deviceId ? 'bg-sky-500/30 text-sky-300' : 'hover:bg-white/10'
              }`}
            >
              <span className="truncate">{dev.label || `Mikrofon ${i + 1}`}</span>
            </button>
          ))}
        </div>
      )}

      {/* Video Devices Popover */}
      {videoMenuOpen && (
        <div className="ios26-dock mb-3 w-72 rounded-2xl p-3 text-xs text-white shadow-2xl">
          <div className="mb-2 font-semibold text-white/70 uppercase tracking-wider">Kamera tanlash</div>
          {videoDevices.length === 0 && (
            <div className="text-white/60 py-1">Standart kamera</div>
          )}
          {videoDevices.map((dev, i) => (
            <button
              key={dev.deviceId || i}
              onClick={() => {
                onSelectVideoDevice(dev.deviceId);
                setVideoMenuOpen(false);
              }}
              className={`w-full text-left px-2.5 py-2 rounded-xl transition flex items-center justify-between ${
                selectedVideoId === dev.deviceId ? 'bg-sky-500/30 text-sky-300' : 'hover:bg-white/10'
              }`}
            >
              <span className="truncate">{dev.label || `Kamera ${i + 1}`}</span>
            </button>
          ))}
        </div>
      )}

      {/* Emoji Reactions Bar */}
      {reactionPickerOpen && (
        <div className="ios26-dock mb-3 flex items-center gap-1.5 rounded-full px-3 py-2 shadow-2xl">
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                onSendReaction(emoji);
                setReactionPickerOpen(false);
              }}
              className="text-xl hover:scale-125 active:scale-95 transition-transform px-1.5"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Main Image-2 Style Floating Pill Dock */}
      <div className="ios26-dock flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 rounded-full px-3 py-2.5 max-w-full">
        {/* 1. Split Microphone Pill (... + Mic) */}
        <div
          className={`flex items-center rounded-full p-0.5 transition ${
            micOn ? 'bg-white/10' : 'bg-rose-500/25 ring-1 ring-rose-400/50'
          }`}
        >
          <button
            onClick={() => {
              setAudioMenuOpen((v) => !v);
              setVideoMenuOpen(false);
            }}
            title="Audio sozlamalari"
            className="flex h-10 w-8 items-center justify-center rounded-l-full text-sky-300 hover:bg-white/10 transition"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleMic}
            title={micOn ? "Mikrofonni o'chirish" : 'Mikrofonni yoqish'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
              micOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-rose-500 text-white'
            }`}
          >
            {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>
        </div>

        {/* 2. Split Camera Pill (^ + Cam) */}
        <div
          className={`flex items-center rounded-full p-0.5 transition ${
            camOn ? 'bg-white/10' : 'bg-rose-500/25 ring-1 ring-rose-400/50'
          }`}
        >
          <button
            onClick={() => {
              setVideoMenuOpen((v) => !v);
              setAudioMenuOpen(false);
            }}
            title="Kamera tanlash"
            className="flex h-10 w-8 items-center justify-center rounded-l-full text-white/80 hover:bg-white/10 transition"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleCam}
            title={camOn ? "Kamerani o'chirish" : 'Kamerani yoqish'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
              camOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-rose-500 text-white'
            }`}
          >
            {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>
        </div>

        {/* 3. Screen Share Button */}
        <button
          onClick={onToggleScreenShare}
          title={screenSharing ? "Ekran ulashishni to'xtatish" : 'Ekran ulashish'}
          className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
            screenSharing
              ? 'bg-sky-400 text-slate-950 shadow-lg shadow-sky-400/30'
              : 'bg-white/[0.12] text-white hover:bg-white/20'
          }`}
        >
          <MonitorUp className="w-5 h-5" />
        </button>

        {/* Optional Whiteboard/Canvas Share fallback button */}
        <button
          onClick={onStartWhiteboardShare}
          title="Taqdimot doskasini ulashish"
          className="hidden sm:flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.12] text-white hover:bg-white/20 transition"
        >
          <Presentation className="w-5 h-5" />
        </button>

        {/* 4. Emoji / Reactions Button */}
        <button
          onClick={() => setReactionPickerOpen((v) => !v)}
          title="Reaksiya yuborish"
          className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
            reactionPickerOpen ? 'bg-amber-400 text-slate-950' : 'bg-white/[0.12] text-white hover:bg-white/20'
          }`}
        >
          <Smile className="w-5 h-5" />
        </button>

        {/* 5. Captions / Live Translation Button */}
        <button
          onClick={onToggleCaptions}
          title="Jonli subtitrlar"
          className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
            captionsOn ? 'bg-sky-400 text-slate-950' : 'bg-white/[0.12] text-white hover:bg-white/20'
          }`}
        >
          <Subtitles className="w-5 h-5" />
        </button>

        {/* 6. Raise Hand Button */}
        <button
          onClick={onToggleHand}
          title="Qo'l ko'tarish"
          className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
            handRaised ? 'bg-amber-400 text-slate-950' : 'bg-white/[0.12] text-white hover:bg-white/20'
          }`}
        >
          <Hand className="w-5 h-5" />
        </button>

        {/* 7. More Options Vertical Dots */}
        <button
          onClick={onToggleMoreMenu}
          title="Qo'shimcha (Chat, AI, Kalendar, Ishtirokchilar)"
          className={`flex h-11 w-9 items-center justify-center rounded-full transition ${
            moreMenuOpen ? 'bg-white/25 text-white' : 'bg-white/[0.12] text-white hover:bg-white/20'
          }`}
        >
          <MoreVertical className="w-5 h-5" />
        </button>

        {/* 8. Red End Call Pill */}
        <button
          onClick={onLeaveCall}
          title="Qo'ng'iroqni yakunlash"
          className="flex h-11 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/35 hover:bg-rose-500 active:scale-95 transition"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
