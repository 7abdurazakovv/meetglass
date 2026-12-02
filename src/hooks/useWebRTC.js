import { useEffect, useRef, useState, useCallback } from 'react';
import {
  getFirebaseServices,
  collection,
  doc,
  setDoc,
  addDoc,
  onSnapshot,
  deleteDoc,
  serverTimestamp
} from '../firebase.js';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

export function useWebRTC({ roomId, localUser, localStream, screenStream, onChatMessage }) {
  const [remotePeers, setRemotePeers] = useState({});
  const peersRef = useRef({});
  const localStreamRef = useRef(localStream);
  const screenStreamRef = useRef(screenStream);
  const localUserRef = useRef(localUser);
  const onChatMessageRef = useRef(onChatMessage);
  const sendSignalRef = useRef(null);

  localStreamRef.current = localStream;
  screenStreamRef.current = screenStream;
  localUserRef.current = localUser;
  onChatMessageRef.current = onChatMessage;

  const clientIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `peer-${Math.random().toString(36).slice(2, 10)}`
  );

  const getActiveOutgoingVideoTrack = useCallback(() => {
    const scrTrack = screenStreamRef.current?.getVideoTracks?.()?.[0];
    if (scrTrack && scrTrack.readyState === 'live') return scrTrack;
    const camTrack = localStreamRef.current?.getVideoTracks?.()?.[0];
    if (camTrack && camTrack.readyState === 'live') return camTrack;
    return null;
  }, []);

  // Sync changed audio/video/screen tracks to existing peers without tearing down connections
  useEffect(() => {
    const activeVideoTrack = getActiveOutgoingVideoTrack();
    const activeAudioTrack = localStream?.getAudioTracks?.()?.[0] || null;
    const videoStream = screenStream || localStream || new MediaStream();

    Object.entries(peersRef.current).forEach(async ([remoteId, entry]) => {
      const { pc } = entry;
      if (!pc || pc.connectionState === 'closed') return;

      let needsRenegotiation = false;
      const senders = pc.getSenders();
      const videoSender = entry.videoSender || senders.find((s) => s.track?.kind === 'video');
      const audioSender = entry.audioSender || senders.find((s) => s.track?.kind === 'audio');

      if (videoSender) {
        entry.videoSender = videoSender;
        if (videoSender.track !== activeVideoTrack) {
          videoSender.replaceTrack(activeVideoTrack).catch(() => {});
        }
      } else if (activeVideoTrack) {
        try {
          entry.videoSender = pc.addTrack(activeVideoTrack, videoStream);
          needsRenegotiation = true;
        } catch {}
      }

      if (audioSender) {
        entry.audioSender = audioSender;
        if (audioSender.track !== activeAudioTrack) {
          audioSender.replaceTrack(activeAudioTrack).catch(() => {});
        }
      } else if (activeAudioTrack && localStream) {
        try {
          entry.audioSender = pc.addTrack(activeAudioTrack, localStream);
          needsRenegotiation = true;
        } catch {}
      }

      if (needsRenegotiation && pc.signalingState === 'stable' && sendSignalRef.current) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignalRef.current(remoteId, {
            type: 'offer',
            sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
          });
        } catch {}
      }
    });
  }, [screenStream, localStream, getActiveOutgoingVideoTrack]);

  useEffect(() => {
    if (!roomId || !localUserRef.current) return;
    const selfId = clientIdRef.current;
    const sessionStartMs = Date.now();
    const { db, isConfigured } = getFirebaseServices();
    const channel = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`meet-liquid-room-${roomId}`)
      : null;

    const sendSignal = async (targetId, payload) => {
      const msg = {
        from: selfId,
        to: targetId,
        user: localUserRef.current,
        ts: Date.now(),
        ...payload
      };
      if (channel) {
        try {
          channel.postMessage(msg);
        } catch {}
      }
      if (isConfigured && db) {
        try {
          await addDoc(collection(db, 'rooms', roomId, 'signals'), {
            ...msg,
            createdAt: serverTimestamp()
          });
        } catch {}
      }
    };
    sendSignalRef.current = sendSignal;

    const flushCandidates = async (entry) => {
      if (!entry?.pc?.remoteDescription || !entry.pendingCandidates.length) return;
      const queued = entry.pendingCandidates.splice(0, entry.pendingCandidates.length);
      for (const candidate of queued) {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {}
      }
    };

    const createPeer = (remoteId, remoteUserInfo) => {
      if (peersRef.current[remoteId]?.pc) {
        return peersRef.current[remoteId].pc;
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      const remoteStream = new MediaStream();
      const entry = {
        pc,
        stream: remoteStream,
        pendingCandidates: [],
        audioSender: null,
        videoSender: null
      };

      const audioTrack = localStreamRef.current?.getAudioTracks?.()?.[0];
      const videoTrack = getActiveOutgoingVideoTrack();
      const baseStream = localStreamRef.current || screenStreamRef.current || new MediaStream();

      if (audioTrack) {
        entry.audioSender = pc.addTrack(audioTrack, baseStream);
      }
      if (videoTrack) {
        entry.videoSender = pc.addTrack(videoTrack, screenStreamRef.current || baseStream);
      }

      pc.ontrack = (event) => {
        const tracks = event.streams?.[0]?.getTracks() || (event.track ? [event.track] : []);
        tracks.forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
        setRemotePeers((prev) => ({
          ...prev,
          [remoteId]: {
            id: remoteId,
            user: remoteUserInfo || prev[remoteId]?.user || { name: 'Participant' },
            stream: remoteStream,
            handRaised: prev[remoteId]?.handRaised || false,
            isScreenSharing: prev[remoteId]?.isScreenSharing || false
          }
        }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(remoteId, { type: 'ice', candidate: event.candidate.toJSON() });
        }
      };

      pc.onconnectionstatechange = () => {
        if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
          delete peersRef.current[remoteId];
          setRemotePeers((prev) => {
            const copy = { ...prev };
            delete copy[remoteId];
            return copy;
          });
        }
      };

      peersRef.current[remoteId] = entry;
      setRemotePeers((prev) => ({
        ...prev,
        [remoteId]: {
          id: remoteId,
          user: remoteUserInfo || { name: 'Participant' },
          stream: remoteStream,
          handRaised: false,
          isScreenSharing: false
        }
      }));

      return pc;
    };

    const handleSignal = async (msg) => {
      if (!msg || msg.from === selfId) return;
      if (msg.to && msg.to !== selfId && msg.to !== 'all') return;
      if (msg.ts && msg.ts < sessionStartMs - 5000) return;

      try {
        if (msg.type === 'join') {
          const pc = createPeer(msg.from, msg.user);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignal(msg.from, {
            type: 'offer',
            sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
          });
        } else if (msg.type === 'offer') {
          const pc = createPeer(msg.from, msg.user);
          const entry = peersRef.current[msg.from];
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          await flushCandidates(entry);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendSignal(msg.from, {
            type: 'answer',
            sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
          });
        } else if (msg.type === 'answer') {
          const entry = peersRef.current[msg.from];
          const pc = entry?.pc;
          if (pc && pc.signalingState !== 'stable') {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await flushCandidates(entry);
          }
        } else if (msg.type === 'ice' && msg.candidate) {
          const entry = peersRef.current[msg.from];
          if (entry?.pc) {
            if (entry.pc.remoteDescription) {
              await entry.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } else {
              entry.pendingCandidates.push(msg.candidate);
            }
          }
        } else if (msg.type === 'state') {
          setRemotePeers((prev) => {
            if (!prev[msg.from]) return prev;
            return {
              ...prev,
              [msg.from]: {
                ...prev[msg.from],
                handRaised: msg.handRaised ?? prev[msg.from].handRaised,
                isScreenSharing: msg.isScreenSharing ?? prev[msg.from].isScreenSharing
              }
            };
          });
        } else if (msg.type === 'chat' && msg.text) {
          onChatMessageRef.current?.({
            sender: msg.user?.name || 'Ishtirokchi',
            text: msg.text
          });
        } else if (msg.type === 'leave') {
          const entry = peersRef.current[msg.from];
          if (entry?.pc) entry.pc.close();
          delete peersRef.current[msg.from];
          setRemotePeers((prev) => {
            const copy = { ...prev };
            delete copy[msg.from];
            return copy;
          });
        }
      } catch {}
    };

    if (channel) {
      channel.onmessage = (e) => handleSignal(e.data);
    }

    let unsubSignals = null;
    if (isConfigured && db) {
      setDoc(doc(db, 'rooms', roomId, 'participants', selfId), {
        user: localUserRef.current,
        joinedAt: serverTimestamp()
      }).catch(() => {});

      const seen = new Set();
      unsubSignals = onSnapshot(
        collection(db, 'rooms', roomId, 'signals'),
        (snap) => {
          snap.docChanges().forEach((change) => {
            if (change.type === 'added' && !seen.has(change.doc.id)) {
              seen.add(change.doc.id);
              handleSignal(change.doc.data());
            }
          });
        },
        () => {}
      );
    }

    sendSignal('all', { type: 'join' });

    return () => {
      sendSignal('all', { type: 'leave' });
      sendSignalRef.current = null;
      if (channel) channel.close();
      if (unsubSignals) unsubSignals();
      if (isConfigured && db) {
        deleteDoc(doc(db, 'rooms', roomId, 'participants', selfId)).catch(() => {});
      }
      Object.values(peersRef.current).forEach(({ pc }) => pc?.close());
      peersRef.current = {};
      setRemotePeers({});
    };
  }, [roomId, getActiveOutgoingVideoTrack]);

  const broadcastState = useCallback(
    (statePayload) => {
      if (!roomId || !sendSignalRef.current) return;
      sendSignalRef.current('all', { type: 'state', ...statePayload });
    },
    [roomId]
  );

  const sendChatMessage = useCallback(
    (text) => {
      if (!roomId || !sendSignalRef.current || !text.trim()) return;
      sendSignalRef.current('all', { type: 'chat', text: text.trim() });
    },
    [roomId]
  );

  return { remotePeers, broadcastState, sendChatMessage, clientId: clientIdRef.current };
}
