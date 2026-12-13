import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

const ICE = [
  { urls: "stun:stun.l.google.com:19302" },
  ...(import.meta.env.VITE_TURN_URL ? [{
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USERNAME,
    credential: import.meta.env.VITE_TURN_CREDENTIAL,
  }] : []),
];

const CallOverlay = forwardRef(function CallOverlay({ socket, users = [] }, ref) {
  const [call, setCall] = useState(null);
  const [remote, setRemote] = useState(null);
  const [conferenceStreams, setConferenceStreams] = useState({});
  const [participants, setParticipants] = useState([]);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [picker, setPicker] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [conferenceVideo, setConferenceVideo] = useState(true);
  const callRef = useRef(null);
  const peerRef = useRef(null);
  const conferencePeersRef = useRef(new Map());
  const localRef = useRef(null);
  const remoteRef = useRef(null);
  const iceRef = useRef([]);
  const earlyIceRef = useRef(new Map());
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const remoteAudio = useRef(null);
  const displayTrackRef = useRef(null);
  const cameraTrackRef = useRef(null);

  useEffect(() => { callRef.current = call; }, [call]);
  useEffect(() => {
    if (localVideo.current && localRef.current) {
      const videoTrack = displayTrackRef.current || cameraTrackRef.current;
      const tracks = [...localRef.current.getAudioTracks(), ...(videoTrack ? [videoTrack] : [])];
      localVideo.current.srcObject = new MediaStream(tracks);
      localVideo.current.play().catch(() => {});
    }
    if (remoteVideo.current && remote) { remoteVideo.current.srcObject = remote; remoteVideo.current.play().catch(() => {}); }
    if (remoteAudio.current && remote) { remoteAudio.current.srcObject = remote; remoteAudio.current.play().catch(() => {}); }
  }, [call, remote, screenSharing]);

  function cleanup() {
    peerRef.current?.close(); peerRef.current = null;
    conferencePeersRef.current.forEach((entry) => entry.peer.close());
    conferencePeersRef.current.clear();
    displayTrackRef.current?.stop(); displayTrackRef.current = null;
    localRef.current?.getTracks().forEach((track) => track.stop()); localRef.current = null;
    cameraTrackRef.current = null;
    remoteRef.current = null; iceRef.current = []; earlyIceRef.current.clear();
    setRemote(null); setConferenceStreams({}); setParticipants([]); setCall(null);
    setMuted(false); setCameraOff(false); setScreenSharing(false); setElapsed(0);
  }

  const send = useCallback((event, payload) => {
    return new Promise((resolve, reject) => {
      if (!socket?.connected) return reject(new Error("Call service is reconnecting. Try again."));
      socket.emit(event, payload, (result) => result?.ok ? resolve(result) : reject(new Error(result?.error || "Call could not be connected.")));
    });
  }, [socket]);

  async function media(video) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Calls require a browser with microphone and camera support.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
      localRef.current = stream;
      cameraTrackRef.current = stream.getVideoTracks()[0] || null;
      return stream;
    } catch (cause) {
      const message = cause.name === "NotAllowedError" ? (video ? "Allow microphone and camera access to place this call." : "Allow microphone access to place this call.") : cause.name === "NotFoundError" ? (video ? "No microphone or camera was found." : "No microphone was found.") : cause.message || "Could not access your microphone or camera.";
      throw new Error(message, { cause });
    }
  }

  function makePeer(details) {
    const peer = new RTCPeerConnection({ iceServers: ICE }); peerRef.current = peer;
    const stream = new MediaStream(); remoteRef.current = stream;
    peer.ontrack = (event) => { (event.streams[0]?.getTracks() || [event.track]).forEach((track) => { if (!stream.getTracks().some((item) => item.id === track.id)) stream.addTrack(track); }); setRemote(new MediaStream(stream.getTracks())); };
    peer.onicecandidate = ({ candidate }) => candidate && socket.emit("call:signal", { to: details.peerId, callId: details.id, candidate: candidate.toJSON() });
    peer.onconnectionstatechange = () => { if (peer.connectionState === "failed") { setError("Call connection failed. Check your network and try again."); cleanup(); } };
    localRef.current?.getTracks().forEach((track) => peer.addTrack(track, localRef.current));
    if (!details.video) peer.addTransceiver("video", { direction: "sendrecv" });
    return peer;
  }

  const makeConferencePeer = useCallback((peerId, name = "Contact") => {
    const existing = conferencePeersRef.current.get(peerId);
    if (existing) return existing.peer;
    const current = callRef.current;
    if (!current?.conference || !localRef.current) return null;
    const peer = new RTCPeerConnection({ iceServers: ICE });
    const stream = new MediaStream();
    const entry = { peer, stream, queuedCandidates: [], name };
    conferencePeersRef.current.set(peerId, entry);
    const outboundStream = new MediaStream(localRef.current.getAudioTracks());
    const outboundVideo = displayTrackRef.current || cameraTrackRef.current;
    if (outboundVideo) outboundStream.addTrack(outboundVideo);
    outboundStream.getTracks().forEach((track) => peer.addTrack(track, outboundStream));
    if (!current.video) peer.addTransceiver("video", { direction: "sendrecv" });
    peer.ontrack = (event) => {
      (event.streams[0]?.getTracks() || [event.track]).forEach((track) => {
        if (!stream.getTracks().some((item) => item.id === track.id)) stream.addTrack(track);
      });
      setConferenceStreams((currentStreams) => ({ ...currentStreams, [peerId]: new MediaStream(stream.getTracks()) }));
    };
    peer.onicecandidate = ({ candidate }) => {
      const activeCall = callRef.current;
      if (candidate && activeCall?.id === current.id) socket.emit("call:conference:signal", { to: peerId, conferenceId: current.id, candidate: candidate.toJSON() });
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "failed") removeConferencePeer(peerId);
    };
    setParticipants((currentParticipants) => currentParticipants.some((item) => item.id === peerId) ? currentParticipants : [...currentParticipants, { id: peerId, name }]);
    return peer;
  }, [socket]);

  function removeConferencePeer(peerId) {
    const entry = conferencePeersRef.current.get(peerId);
    entry?.peer.close(); conferencePeersRef.current.delete(peerId);
    setConferenceStreams((currentStreams) => { const next = { ...currentStreams }; delete next[peerId]; return next; });
    setParticipants((currentParticipants) => currentParticipants.filter((item) => item.id !== peerId));
  }

  const offerConferencePeer = useCallback(async (peerId, name) => {
    const peer = makeConferencePeer(peerId, name);
    if (!peer || peer.signalingState !== "stable") return;
    try {
      const offer = await peer.createOffer(); await peer.setLocalDescription(offer);
      await send("call:conference:signal", { to: peerId, conferenceId: callRef.current.id, description: peer.localDescription.toJSON() });
    } catch (cause) { setError(cause.message || "Could not connect a conference participant."); }
  }, [makeConferencePeer, send]);

  async function startCall(user, video) {
    if (callRef.current) return; setError("");
    try {
      if (!socket?.connected) throw new Error("Call service is reconnecting. Try again.");
      await media(video);
      const next = { id: crypto.randomUUID(), peerId: user.id, peerName: user.name, video, status: "calling", direction: "outgoing" };
      iceRef.current = earlyIceRef.current.get(next.id) || []; earlyIceRef.current.delete(next.id);
      callRef.current = next; setCall(next);
      const peer = makePeer(next); const offer = await peer.createOffer(); await peer.setLocalDescription(offer);
      await send("call:invite", { to: user.id, callId: next.id, video, offer: peer.localDescription.toJSON() });
    } catch (cause) { setError(cause.message); cleanup(); }
  }

  async function startConference(targets, video) {
    const invitees = targets.filter((target) => target?.id && target.id !== callRef.current?.peerId);
    if (callRef.current || invitees.length === 0) return;
    setError(""); setPicker(null);
    try {
      if (!socket?.connected) throw new Error("Call service is reconnecting. Try again.");
      await media(video);
      const next = { id: crypto.randomUUID(), peerName: "Conference call", video, status: "calling", direction: "outgoing", conference: true };
      callRef.current = next; setCall(next); setParticipants([]);
      await send("call:conference:create", { conferenceId: next.id, to: invitees.map((target) => target.id), video });
    } catch (cause) { setError(cause.message); cleanup(); }
  }

  async function answer() {
    const incoming = callRef.current; if (!incoming) return; setError("");
    try {
      await media(incoming.video);
      if (incoming.conference) {
        const result = await send("call:conference:join", { conferenceId: incoming.id });
        const next = { ...incoming, status: "connected", connectedAt: Date.now() };
        callRef.current = next; setCall(next);
        setParticipants((result.participants || []).map((participant) => typeof participant === "string" ? { id: participant, name: participant === incoming.peerId ? incoming.peerName : "Participant" } : participant));
        return;
      }
      const peer = makePeer(incoming); await peer.setRemoteDescription(incoming.offer);
      for (const candidate of iceRef.current) await peer.addIceCandidate(candidate); iceRef.current = [];
      const response = await peer.createAnswer(); await peer.setLocalDescription(response);
      await send("call:accept", { to: incoming.peerId, callId: incoming.id, answer: peer.localDescription.toJSON() });
      const next = { ...incoming, status: "connected", connectedAt: Date.now() }; callRef.current = next; setCall(next);
    } catch (cause) {
      setError(cause.message);
      try {
        if (incoming.conference) socket?.emit("call:conference:leave", { conferenceId: incoming.id });
        else await send("call:reject", { to: incoming.peerId, callId: incoming.id });
      } catch { /* The caller may already have disconnected. */ }
      cleanup();
    }
  }

  function end(reject = false) {
    const current = callRef.current;
    if (current?.conference) {
      if (reject) socket?.emit("call:conference:decline", { conferenceId: current.id });
      else if (current.direction === "outgoing") socket?.emit("call:conference:end", { conferenceId: current.id });
      else socket?.emit("call:conference:leave", { conferenceId: current.id });
    } else if (current) {
      socket?.emit(reject ? "call:reject" : "call:end", { to: current.peerId, callId: current.id });
    }
    cleanup();
  }

  function openConferencePicker(initialUser = null) {
    setSelectedIds(initialUser?.id && initialUser.isOnline ? [initialUser.id] : []);
    setConferenceVideo(true);
    setPicker(callRef.current?.conference ? "invite" : "start");
    setError("");
  }

  async function submitConferencePicker() {
    const targets = users.filter((user) => selectedIds.includes(user.id));
    if (picker === "invite") {
      try {
        for (const target of targets) await send("call:conference:invite-member", { conferenceId: callRef.current.id, to: target.id });
        setPicker(null); setSelectedIds([]);
      } catch (cause) { setError(cause.message); }
      return;
    }
    await startConference(targets, conferenceVideo);
  }

  async function startScreenShare() {
    if (!navigator.mediaDevices?.getDisplayMedia) { setError("Screen sharing is not supported by this browser."); return; }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = display.getVideoTracks()[0];
      if (!track) throw new Error("No screen or window was selected.");
      displayTrackRef.current = track;
      cameraTrackRef.current && (cameraTrackRef.current.enabled = false);
      const peers = [peerRef.current, ...[...conferencePeersRef.current.values()].map((entry) => entry.peer)].filter(Boolean);
      await Promise.all(peers.map((peer) => {
        const sender = peer.getSenders().find((item) => item.track?.kind === "video") || peer.getTransceivers().find((item) => item.receiver.track.kind === "video")?.sender;
        return sender ? sender.replaceTrack(track) : Promise.resolve();
      }));
      setScreenSharing(true);
      track.onended = () => stopScreenShare();
    } catch (cause) {
      if (cause.name !== "NotAllowedError") setError(cause.message || "Could not share your screen.");
    }
  }

  async function stopScreenShare() {
    const displayTrack = displayTrackRef.current;
    if (!displayTrack) return;
    displayTrackRef.current = null;
    const cameraTrack = cameraTrackRef.current;
    if (cameraTrack) cameraTrack.enabled = !cameraOff;
    const peers = [peerRef.current, ...[...conferencePeersRef.current.values()].map((entry) => entry.peer)].filter(Boolean);
    await Promise.all(peers.map((peer) => {
      const sender = peer.getSenders().find((item) => item.track?.kind === "video") || peer.getTransceivers().find((item) => item.receiver.track.kind === "video")?.sender;
      return sender ? sender.replaceTrack(cameraTrack || null) : Promise.resolve();
    }));
    displayTrack.stop(); setScreenSharing(false);
  }

  useImperativeHandle(ref, () => ({ startCall, startConference, openConferencePicker }));

  useEffect(() => {
    if (!socket) return undefined;
    const invite = (data) => {
      if (callRef.current) { socket.emit("call:reject", { to: data.from, callId: data.callId }); return; }
      const next = { id: data.callId, peerId: data.from, peerName: data.fromName || "Contact", video: !!data.video, status: "incoming", direction: "incoming", offer: data.offer };
      iceRef.current = earlyIceRef.current.get(data.callId) || []; earlyIceRef.current.delete(data.callId);
      callRef.current = next; setError(""); setCall(next);
    };
    const conferenceInvite = (data) => {
      if (callRef.current) { socket.emit("call:conference:decline", { conferenceId: data.conferenceId }); return; }
      const next = { id: data.conferenceId, peerId: data.from, peerName: data.fromName || "Contact", video: !!data.video, status: "incoming", direction: "incoming", conference: true };
      callRef.current = next; setError(""); setCall(next);
    };
    const accepted = async ({ callId, answer: sdp }) => {
      const current = callRef.current; if (!current || current.id !== callId) return;
      try { await peerRef.current?.setRemoteDescription(sdp); for (const candidate of iceRef.current) await peerRef.current?.addIceCandidate(candidate); iceRef.current = []; const next = { ...current, status: "connected", connectedAt: Date.now() }; callRef.current = next; setCall(next); }
      catch (cause) { setError(cause.message); }
    };
    const rejected = ({ callId }) => { if (callRef.current?.id === callId) { setError("The call was declined."); cleanup(); } };
    const ended = ({ callId }) => { if (callRef.current?.id === callId) cleanup(); };
    const signal = async ({ callId, candidate }) => {
      if (!candidate) return;
      if (callRef.current?.id !== callId) {
        const queued = earlyIceRef.current.get(callId) || [];
        if (queued.length < 32) queued.push(candidate);
        earlyIceRef.current.set(callId, queued);
        if (earlyIceRef.current.size > 5) earlyIceRef.current.delete(earlyIceRef.current.keys().next().value);
        return;
      }
      try { if (peerRef.current?.remoteDescription) await peerRef.current.addIceCandidate(candidate); else iceRef.current.push(candidate); } catch { /* Peer ended during negotiation. */ }
    };
    const conferenceJoined = async ({ conferenceId, userId, name }) => {
      if (callRef.current?.id !== conferenceId || !callRef.current.conference) return;
      setCall((current) => {
        const next = { ...current, status: "connected", connectedAt: current.connectedAt || Date.now() };
        callRef.current = next; return next;
      });
      await offerConferencePeer(userId, name);
    };
    const conferenceSignal = async ({ conferenceId, from, description, candidate }) => {
      if (callRef.current?.id !== conferenceId || !callRef.current.conference) return;
      try {
        let peer = conferencePeersRef.current.get(from)?.peer;
        if (!peer) peer = makeConferencePeer(from, "Participant");
        if (description?.type === "offer") {
          await peer.setRemoteDescription(description);
          const entry = conferencePeersRef.current.get(from);
          for (const queued of entry.queuedCandidates) await peer.addIceCandidate(queued);
          entry.queuedCandidates = [];
          const answerSdp = await peer.createAnswer(); await peer.setLocalDescription(answerSdp);
          await send("call:conference:signal", { to: from, conferenceId, description: peer.localDescription.toJSON() });
        } else if (description?.type === "answer") {
          await peer.setRemoteDescription(description);
          const entry = conferencePeersRef.current.get(from);
          for (const queued of entry.queuedCandidates) await peer.addIceCandidate(queued);
          entry.queuedCandidates = [];
        } else if (candidate) {
          if (peer.remoteDescription) await peer.addIceCandidate(candidate);
          else conferencePeersRef.current.get(from).queuedCandidates.push(candidate);
        }
      } catch (cause) { setError(cause.message || "A conference connection failed."); }
    };
    const conferenceLeft = ({ conferenceId, userId }) => {
      if (callRef.current?.id === conferenceId) removeConferencePeer(userId);
    };
    const conferenceEnded = ({ conferenceId }) => {
      if (callRef.current?.id === conferenceId) { setError("The conference host ended the call."); cleanup(); }
    };
    const conferenceDeclined = ({ conferenceId, userId }) => {
      if (callRef.current?.id !== conferenceId) return;
      const declinedUser = users.find((user) => user.id === userId);
      setError(`${declinedUser?.name || "A contact"} declined the conference invitation.`);
    };
    socket.on("call:invite", invite); socket.on("call:accepted", accepted); socket.on("call:rejected", rejected); socket.on("call:ended", ended); socket.on("call:signal", signal);
    socket.on("call:conference:invite", conferenceInvite); socket.on("call:conference:joined", conferenceJoined); socket.on("call:conference:signal", conferenceSignal); socket.on("call:conference:left", conferenceLeft); socket.on("call:conference:ended", conferenceEnded); socket.on("call:conference:declined", conferenceDeclined);
    return () => {
      socket.off("call:invite", invite); socket.off("call:accepted", accepted); socket.off("call:rejected", rejected); socket.off("call:ended", ended); socket.off("call:signal", signal);
      socket.off("call:conference:invite", conferenceInvite); socket.off("call:conference:joined", conferenceJoined); socket.off("call:conference:signal", conferenceSignal); socket.off("call:conference:left", conferenceLeft); socket.off("call:conference:ended", conferenceEnded); socket.off("call:conference:declined", conferenceDeclined);
    };
  }, [socket, users, makeConferencePeer, offerConferencePeer, send]);

  useEffect(() => {
    if (!call?.connectedAt) { setElapsed(0); return undefined; }
    const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - call.connectedAt) / 1000)));
    update(); const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [call?.connectedAt]);

  useEffect(() => {
    if (call?.status !== "calling" || call.conference) return undefined;
    const timer = setTimeout(() => { if (callRef.current?.id === call.id && callRef.current.status === "calling") { socket?.emit("call:end", { to: call.peerId, callId: call.id }); setError("No answer. You can try again."); cleanup(); } }, 45000);
    return () => clearTimeout(timer);
  }, [call, socket]);

  useEffect(() => () => cleanup(), []);

  function toggleMute() {
    localRef.current?.getAudioTracks().forEach((track) => { track.enabled = muted; });
    setMuted(!muted);
  }

  function toggleCamera() {
    if (!cameraTrackRef.current) return;
    cameraTrackRef.current.enabled = cameraOff;
    setCameraOff(!cameraOff);
  }

  const formatElapsed = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  const eligibleUsers = users.filter((user) => user.id !== call?.peerId);
  const selectedContactsAreOnline = selectedIds.every((id) => users.some((user) => user.id === id && user.isOnline));
  if (!call && !error && !picker) return null;
  return <div className="call-backdrop"><section className="call-dialog" role="dialog" aria-modal="true" aria-label={picker ? "Conference call contacts" : `${call?.video ? "Video" : "Voice"} call`}>
    {picker ? <>
      <header><span className="call-type">{picker === "invite" ? "Add conference participants" : "Start a conference call"}</span><button onClick={() => setPicker(null)} aria-label="Close conference contacts">×</button></header>
      {error && <p className="call-error" role="alert">{error}</p>}
      <div className="conference-picker-list">
        {eligibleUsers.length ? eligibleUsers.map((user) => <label className="conference-contact" key={user.id}>
          <input type="checkbox" checked={selectedIds.includes(user.id)} disabled={!user.isOnline || (!selectedIds.includes(user.id) && selectedIds.length >= 8)} onChange={() => setSelectedIds((current) => current.includes(user.id) ? current.filter((id) => id !== user.id) : [...current, user.id])} />
          <span className="call-avatar conference-contact-avatar">{user.name?.[0]?.toUpperCase() || "?"}</span>
          <span>{user.name}<small>{user.isOnline ? "Online" : "Offline"}</small></span>
        </label>) : <p className="call-picker-empty">No other contacts are available.</p>}
      </div>
      {picker === "start" && <label className="conference-video-option"><input type="checkbox" checked={conferenceVideo} onChange={(event) => setConferenceVideo(event.target.checked)} /> Start with video</label>}
      <div className="call-controls"><button onClick={() => setPicker(null)}>Cancel</button><button className="call-accept" disabled={!selectedIds.length || !selectedContactsAreOnline} onClick={submitConferencePicker}>{picker === "invite" ? "Invite selected" : "Start conference"}</button></div>
    </> : <>
      <audio ref={remoteAudio} autoPlay />
      <header><div><span className="call-type">{call?.conference ? "Conference call" : call?.video ? "Video call" : "Voice call"}</span>{call?.status === "connected" && <span className="call-elapsed">{formatElapsed}</span>}</div><button onClick={() => end()} aria-label="Close call">×</button></header>
      {error && <p className="call-error" role="alert">{error}</p>}
      {call && <>{call.status === "incoming" ? <div className="incoming-call"><span className="call-avatar">{call.peerName[0]?.toUpperCase()}</span><h2>{call.peerName}</h2><p>Incoming {call.conference ? "conference" : call.video ? "video" : "voice"} call</p></div> : <div className={`call-video-stage${call.video ? " call-video-stage-video" : ""}${call.conference ? " conference-call-stage" : ""}`}>
        {call.conference ? <div className="conference-participant-grid">
          {Object.entries(conferenceStreams).map(([id, stream]) => <div className="conference-participant" key={id}>
            {stream.getVideoTracks().length ? <video autoPlay playsInline ref={(element) => { if (element && element.srcObject !== stream) { element.srcObject = stream; element.play().catch(() => {}); } }} /> : <span className="call-avatar call-avatar-large">{participants.find((item) => item.id === id)?.name?.[0]?.toUpperCase() || "?"}</span>}
            {!stream.getVideoTracks().length && <audio autoPlay ref={(element) => { if (element && element.srcObject !== stream) { element.srcObject = stream; element.play().catch(() => {}); } }} />}
            <small>{participants.find((item) => item.id === id)?.name || "Participant"}</small>
          </div>)}
          {!Object.keys(conferenceStreams).length && <div className="call-avatar call-avatar-large">👥</div>}
        </div> : call.video || remote?.getVideoTracks().length ? <video ref={remoteVideo} autoPlay playsInline className="remote-video" /> : <div className="call-avatar call-avatar-large">{call.peerName[0]?.toUpperCase()}</div>}
        {call.status === "calling" && <p className="call-status">{call.conference ? `Waiting for participants · ${participants.length} joined` : `Calling ${call.peerName}…`}</p>}
        {call.status === "connected" && <p className="call-status">{call.conference ? `${participants.length} participant${participants.length === 1 ? "" : "s"} connected` : `Connected to ${call.peerName}`}</p>}
        {(call.video || screenSharing) && <video ref={localVideo} autoPlay playsInline muted className="local-video" />}
      </div>}
      <div className="call-controls">{call.status === "incoming" ? <><button className="call-accept" onClick={answer}>Answer</button><button className="call-end" onClick={() => end(true)}>Decline</button></> : <>
        <button className={muted ? "call-control-active" : ""} onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
        {call.video && <button className={cameraOff ? "call-control-active" : ""} onClick={toggleCamera}>{cameraOff ? "Video on" : "Video off"}</button>}
        <button className={screenSharing ? "call-control-active" : ""} onClick={screenSharing ? stopScreenShare : startScreenShare}>{screenSharing ? "Stop sharing" : "Share screen"}</button>
        {call.conference && <button onClick={() => openConferencePicker()}>{call.status === "calling" ? "Invite people" : "Add participant"}</button>}
        <button className="call-end" onClick={() => end()}>{call.conference && call.direction === "outgoing" ? "End for all" : "End call"}</button>
      </>}</div></>}</>}
    {!call && error && <button className="call-dismiss" onClick={() => setError("")}>Dismiss</button>}
  </section></div>;
});

export default CallOverlay;
