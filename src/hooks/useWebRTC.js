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

export function useWebRTC({ roomId, localUser, localStream, screenStream }) {
  const [remotePeers, setRemotePeers] = useState({});
  const peersRef = useRef({});
  const clientIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `peer-${Math.random().toString(36).slice(2, 10)}`
  );

  const getActiveOutgoingVideoTrack = useCallback(() => {
    const scrTrack = screenStream?.getVideoTracks?.()?.[0];
    if (scrTrack && scrTrack.readyState === 'live') return scrTrack;
    const camTrack = localStream?.getVideoTracks?.()?.[0];
    if (camTrack && camTrack.readyState === 'live') return camTrack;
    return null;
  }, [localStream, screenStream]);

  const replaceOutgoingVideoTrack = useCallback((newVideoTrack) => {
    Object.values(peersRef.current).forEach(({ pc }) => {
      if (!pc || pc.connectionState === 'closed') return;
      const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (videoSender && newVideoTrack) {
        videoSender.replaceTrack(newVideoTrack).catch(() => {});
      } else if (newVideoTrack && localStream) {
        try {
          pc.addTrack(newVideoTrack, localStream);
        } catch {}
      }
    });
  }, [localStream]);

  useEffect(() => {
    const activeTrack = getActiveOutgoingVideoTrack();
    if (activeTrack) {
      replaceOutgoingVideoTrack(activeTrack);
    }
  }, [screenStream, localStream, getActiveOutgoingVideoTrack, replaceOutgoingVideoTrack]);

  useEffect(() => {
    if (!roomId || !localUser) return;
    const selfId = clientIdRef.current;
    const { db, isConfigured } = getFirebaseServices();
    const channel = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`meet-liquid-room-${roomId}`)
      : null;

    const sendSignal = async (targetId, payload) => {
      if (channel) {
        channel.postMessage({ from: selfId, to: targetId, user: localUser, ...payload });
      }
      if (isConfigured && db) {
        try {
          await addDoc(collection(db, 'rooms', roomId, 'signals'), {
            from: selfId,
            to: targetId,
            user: localUser,
            ...payload,
            createdAt: serverTimestamp()
          });
        } catch {}
      }
    };

    const createPeer = (remoteId, remoteUserInfo) => {
      if (peersRef.current[remoteId]?.pc) {
        return peersRef.current[remoteId].pc;
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      const remoteStream = new MediaStream();

      const audioTrack = localStream?.getAudioTracks?.()?.[0];
      const videoTrack = getActiveOutgoingVideoTrack();
      const baseStream = localStream || new MediaStream();

      if (audioTrack) pc.addTrack(audioTrack, baseStream);
      if (videoTrack) pc.addTrack(videoTrack, baseStream);

      pc.ontrack = (event) => {
        event.streams?.[0]?.getTracks().forEach((track) => remoteStream.addTrack(track));
        if (event.track) remoteStream.addTrack(event.track);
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

      peersRef.current[remoteId] = { pc, stream: remoteStream };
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

      if (msg.type === 'join') {
        const pc = createPeer(msg.from, msg.user);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(msg.from, { type: 'offer', sdp: offer });
      } else if (msg.type === 'offer') {
        const pc = createPeer(msg.from, msg.user);
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal(msg.from, { type: 'answer', sdp: answer });
      } else if (msg.type === 'answer') {
        const pc = peersRef.current[msg.from]?.pc;
        if (pc && pc.signalingState !== 'stable') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        }
      } else if (msg.type === 'ice' && msg.candidate) {
        const pc = peersRef.current[msg.from]?.pc;
        if (pc) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {}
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
    };

    if (channel) {
      channel.onmessage = (e) => handleSignal(e.data);
    }

    let unsubSignals = null;
    if (isConfigured && db) {
      setDoc(doc(db, 'rooms', roomId, 'participants', selfId), {
        user: localUser,
        joinedAt: serverTimestamp()
      }).catch(() => {});

      const seen = new Set();
      unsubSignals = onSnapshot(collection(db, 'rooms', roomId, 'signals'), (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type === 'added' && !seen.has(change.doc.id)) {
            seen.add(change.doc.id);
            handleSignal(change.doc.data());
          }
        });
      });
    }

    sendSignal('all', { type: 'join' });

    return () => {
      sendSignal('all', { type: 'leave' });
      if (channel) channel.close();
      if (unsubSignals) unsubSignals();
      if (isConfigured && db) {
        deleteDoc(doc(db, 'rooms', roomId, 'participants', selfId)).catch(() => {});
      }
      Object.values(peersRef.current).forEach(({ pc }) => pc?.close());
      peersRef.current = {};
      setRemotePeers({});
    };
  }, [roomId, localUser, localStream, getActiveOutgoingVideoTrack]);

  const broadcastState = useCallback(
    (statePayload) => {
      if (!roomId) return;
      const selfId = clientIdRef.current;
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(`meet-liquid-room-${roomId}`);
        ch.postMessage({ from: selfId, to: 'all', type: 'state', ...statePayload });
        ch.close();
      }
    },
    [roomId]
  );

  return { remotePeers, broadcastState, clientId: clientIdRef.current };
}
