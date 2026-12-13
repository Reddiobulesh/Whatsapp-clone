import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../api";
import MessageControls, { MessageAttachment } from "./MessageControls";

const formatTime = (value) =>
  value
    ? new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ""));
  reader.onerror = () => reject(new Error("Could not read the selected image."));
  reader.readAsDataURL(file);
});

function GroupIcon({ name, size = 18 }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  if (name === "arrow-left") return <svg {...common}><path d="m12 5-7 7 7 7" /><path d="M5 12h14" /></svg>;
  if (name === "chevron-left") return <svg {...common}><path d="m15 18-6-6 6-6" /></svg>;
  if (name === "plus") return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
  if (name === "paperclip") return <svg {...common}><path d="m20.5 11.5-8.9 8.9a5 5 0 0 1-7.1-7.1l9.2-9.2a3.5 3.5 0 1 1 5 5L9.5 18.3a2 2 0 1 1-2.8-2.8l8.5-8.5" /></svg>;
  if (name === "close") return <svg {...common}><path d="m6 6 12 12M18 6 6 18" /></svg>;
  return null;
}

function GroupChatsWorkspace({
  token,
  currentUserId,
  socket,
  users,
  onBackToChats,
  onGroupCall,
  initialGroupId = null,
}) {
  const showGroupsHero = false;
  const groupSettingsKey = `group-chat-settings:${currentUserId}`;
  const [groups, setGroups] = useState([]);
  const [groupSettings, setGroupSettings] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(groupSettingsKey) || "{}");
    } catch {
      return {};
    }
  });
  const [groupFilter, setGroupFilter] = useState("all");
  const [groupSearch, setGroupSearch] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [invitations, setInvitations] = useState([]);
  const [inviteCode, setInviteCode] = useState(() => new URLSearchParams(window.location.search).get("groupInvite") || "");
  const [typingUserIds, setTypingUserIds] = useState([]);
  const [openGroupMenuId, setOpenGroupMenuId] = useState(null);
  const [activeGroupId, setActiveGroupId] = useState(null);
  const [mobileGroupConversationOpen, setMobileGroupConversationOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [pinnedMessages, setPinnedMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [groupEmojiPickerOpen, setGroupEmojiPickerOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [selectedMessageId, setSelectedMessageId] = useState(null);
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [createPicture, setCreatePicture] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [groupEdit, setGroupEdit] = useState(null);
  const [editPicture, setEditPicture] = useState(null);
  const [inviteLink, setInviteLink] = useState("");
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [groupProfileOpen, setGroupProfileOpen] = useState(false);
  const [groupHeaderMenuOpen, setGroupHeaderMenuOpen] = useState(false);
  const [createMemberIds, setCreateMemberIds] = useState([]);
  const [newMemberIds, setNewMemberIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const messagesEndRef = useRef(null);
  const groupMessageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const pictureInputRef = useRef(null);
  const editPictureInputRef = useRef(null);
  const recorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const typingTimeoutRef = useRef(null);
  const typingActiveRef = useRef(false);
  const openedInitialGroupRef = useRef(null);

  const refreshGroups = useCallback(async () => {
    const data = await apiRequest("/api/groups", { token });
    return data.groups || [];
  }, [token]);

  const refreshInvitations = useCallback(async () => {
    const data = await apiRequest("/api/groups/invitations", { token });
    return data.invitations || [];
  }, [token]);

  useEffect(() => {
    let active = true;
    refreshGroups()
      .then((items) => {
        if (active) setGroups(items);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [refreshGroups]);

  useEffect(() => {
    let active = true;
    refreshInvitations().then((items) => { if (active) setInvitations(items); }).catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [refreshInvitations]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleGroupsUpdated = () => {
      refreshGroups()
        .then(setGroups)
        .catch((requestError) => setError(requestError.message));
    };
    socket.on("group-chats:updated", handleGroupsUpdated);
    const handleInvitationsUpdated = () => refreshInvitations().then(setInvitations).catch((requestError) => setError(requestError.message));
    socket.on("group-invitations:updated", handleInvitationsUpdated);
    return () => {
      socket.off("group-chats:updated", handleGroupsUpdated);
      socket.off("group-invitations:updated", handleInvitationsUpdated);
    };
  }, [refreshGroups, refreshInvitations, socket]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleGroupNotification = (notification) => {
      if (String(notification.groupId) === activeGroupId || groupSettings[notification.groupId]?.muted) return;
      setNotice(`${notification.groupName}: ${notification.senderName} — ${notification.preview}`);
      refreshGroups().then(setGroups).catch((requestError) => setError(requestError.message));
    };
    socket.on("group-chat:notification", handleGroupNotification);
    return () => socket.off("group-chat:notification", handleGroupNotification);
  }, [activeGroupId, groupSettings, refreshGroups, socket]);

  const activeGroup = useMemo(
    () =>
      groups.find((group) => group.id === activeGroupId) || groups[0] || null,
    [activeGroupId, groups],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!initialGroupId || openedInitialGroupRef.current === initialGroupId || !groups.length) return;
      const group = groups.find((item) => item.id === initialGroupId);
      if (!group) return;
      openedInitialGroupRef.current = initialGroupId;
      setActiveGroupId(group.id);
      setMobileGroupConversationOpen(true);
      setGroupEdit({ name: group.name, description: group.description || "" });
      setEditPicture(group.profilePicture || "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [groups, initialGroupId]);
  const selectedGroupId = activeGroup?.id || null;
  const visibleGroups = useMemo(() => groups.filter((group) => {
    const setting = groupSettings[group.id] || {};
    if (groupFilter === "archived") return Boolean(setting.archived);
    if (groupFilter === "hidden") return Boolean(setting.hidden);
    if (groupFilter === "unread") return !setting.archived && !setting.hidden && group.unreadCount > 0;
    if (groupFilter === "admin") return !setting.archived && !setting.hidden && group.isAdmin;
    if (groupFilter === "created") return !setting.archived && !setting.hidden && group.createdBy?.id === currentUserId;
    return !setting.archived && !setting.hidden;
  }).filter((group) => `${group.name} ${group.description || ""}`.toLowerCase().includes(groupSearch.trim().toLowerCase())), [currentUserId, groupFilter, groupSearch, groupSettings, groups]);
  const filteredMessages = useMemo(() => messages.filter((message) => `${message.text || ""} ${message.attachment?.fileName || ""}`.toLowerCase().includes(messageSearch.trim().toLowerCase())), [messageSearch, messages]);

  useEffect(() => {
    localStorage.setItem(groupSettingsKey, JSON.stringify(groupSettings));
  }, [groupSettings, groupSettingsKey]);

  function updateGroupSetting(group, action) {
    setGroupSettings((current) => {
      const existing = current[group.id] || {};
      const next = { ...existing };
      if (action === "archive") next.archived = true;
      if (action === "unarchive") next.archived = false;
      if (action === "hide") next.hidden = true;
      if (action === "unhide") next.hidden = false;
      if (action === "mute") next.muted = true;
      if (action === "unmute") next.muted = false;
      return { ...current, [group.id]: next };
    });
    setOpenGroupMenuId(null);
  }

  useEffect(() => {
    if (!selectedGroupId) return undefined;
    let active = true;
    const query = messageSearch.trim() ? `?search=${encodeURIComponent(messageSearch.trim())}&limit=100` : "";
    apiRequest(`/api/groups/${selectedGroupId}/messages${query}`, { token })
      .then((data) => {
        if (active) {
          setMessages(data.messages || []);
          setPinnedMessages(data.pinnedMessages || []);
          setGroups((current) => current.map((group) => group.id === selectedGroupId ? { ...group, unreadCount: 0 } : group));
          apiRequest(`/api/groups/${selectedGroupId}/read`, { token, method: "POST" }).catch(() => {});
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [messageSearch, selectedGroupId, token]);

  useEffect(() => {
    if (!socket || !selectedGroupId) return undefined;
    const handleGroupMessage = (message) => {
      if (String(message.groupChat) !== selectedGroupId) return;
      setMessages((current) =>
        current.some((item) => item._id === message._id)
          ? current
          : [...current, message],
      );
      apiRequest(`/api/groups/${selectedGroupId}/read`, { token, method: "POST" }).catch(() => {});
    };
    const handleMessageUpdated = (message) => {
      if (String(message.groupChat?._id || message.groupChat) !== selectedGroupId) return;
      setPinnedMessages((current) => message.pinned && !message.deletedForEveryone && !message.deletedFor?.some((id) => String(id) === currentUserId)
        ? [message, ...current.filter((item) => item._id !== message._id)]
        : current.filter((item) => item._id !== message._id));
      setMessages((current) => message.deletedFor?.some((id) => String(id) === currentUserId)
        ? current.filter((item) => item._id !== message._id)
        : current.map((item) => item._id === message._id ? message : item));
    };
    const handleGroupRead = ({ groupId, userId, messageIds = [] }) => {
      if (String(groupId) !== selectedGroupId) return;
      const readIds = new Set(messageIds.map(String));
      setMessages((current) => current.map((item) => readIds.has(String(item._id))
        ? { ...item, readBy: [...new Set([...(item.readBy || []).map((id) => String(id)), String(userId)])] }
        : item));
    };
    const handleTyping = ({ groupId, userId, isTyping }) => {
      if (String(groupId) !== selectedGroupId || String(userId) === currentUserId) return;
      setTypingUserIds((current) => isTyping
        ? (current.includes(String(userId)) ? current : [...current, String(userId)])
        : current.filter((id) => id !== String(userId)));
    };
    socket.on("group-chat:message", handleGroupMessage);
    socket.on("message:updated", handleMessageUpdated);
    socket.on("group-chat:read", handleGroupRead);
    socket.on("group-chat:typing", handleTyping);
    socket.emit("group-chat:join", { groupId: selectedGroupId }, (result) => {
      if (!result?.ok) setError(result?.error || "Could not join this group.");
    });
    return () => {
      socket.off("group-chat:message", handleGroupMessage);
      socket.off("message:updated", handleMessageUpdated);
      socket.off("group-chat:read", handleGroupRead);
      socket.off("group-chat:typing", handleTyping);
      socket.emit("group-chat:leave", { groupId: selectedGroupId });
    };
  }, [currentUserId, selectedGroupId, socket, token]);

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  useEffect(() => {
    if (!recording) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => clearInterval(timer);
  }, [recording]);

  const formatDuration = (seconds) => `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function updateGroup(group) {
    if (group.id !== selectedGroupId && typingActiveRef.current && socket && selectedGroupId) {
      socket.emit("group-chat:typing", { groupId: selectedGroupId, isTyping: false });
      typingActiveRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    }
    setGroups((current) => {
      const previous = current.find((item) => item.id === group.id);
      const nextGroup = { ...group, unreadCount: group.unreadCount ?? previous?.unreadCount ?? 0 };
      return previous
        ? current.map((item) => (item.id === group.id ? nextGroup : item))
        : [nextGroup, ...current];
    });
                      setActiveGroupId(group.id);
                      setMobileGroupConversationOpen(true);
                      setGroupEdit({ name: group.name, description: group.description || "" });
    setEditPicture(group.profilePicture || "");
    if (group.id !== selectedGroupId) {
      setMessages([]);
      setPinnedMessages([]);
    }
  }

  async function createGroup(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest("/api/groups", {
        token,
        method: "POST",
        body: JSON.stringify({
          name: groupName,
          description,
          profilePicture: createPicture,
          memberIds: createMemberIds,
        }),
      });
      updateGroup(data.group);
      setMobileGroupConversationOpen(true);
      setGroupName("");
      setDescription("");
      setCreatePicture("");
      if (pictureInputRef.current) pictureInputRef.current.value = "";
      setCreateMemberIds([]);
      setNotice("Group created.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function promoteAdmin(member) {
    if (!activeGroup || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await apiRequest(`/api/groups/${activeGroup.id}/admins`, {
        token, method: "POST", body: JSON.stringify({ memberId: member.id }),
      });
      updateGroup(data.group);
      setNotice(`${member.name} is now a group admin.`);
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function updateGroupInfo(event) {
    event.preventDefault();
    if (!activeGroup) return;
    setBusy(true);
    setError("");
    try {
      const data = await apiRequest(`/api/groups/${activeGroup.id}`, {
        token, method: "PUT", body: JSON.stringify({
          ...(groupEdit || {}),
          name: groupEdit?.name ?? activeGroup.name,
          description: groupEdit?.description ?? activeGroup.description ?? "",
          profilePicture: editPicture ?? activeGroup.profilePicture ?? "",
        }),
      });
      updateGroup(data.group);
      setNotice("Group information updated.");
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function updateGroupPermissions(key, value) {
    if (!activeGroup?.isAdmin || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await apiRequest(`/api/groups/${activeGroup.id}`, {
        token,
        method: "PUT",
        body: JSON.stringify({ settings: { ...activeGroup.settings, [key]: value } }),
      });
      updateGroup(data.group);
      setNotice("Group permissions updated.");
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function createInviteLink() {
    if (!activeGroup) return;
    setError("");
    try {
      const data = await apiRequest(`/api/groups/${activeGroup.id}/invite`, { token, method: "POST", body: JSON.stringify({}) });
      const url = `${window.location.origin}/?groupInvite=${data.invitation.code}`;
      setInviteLink(url);
      try { await navigator.clipboard.writeText(url); setNotice("Invitation link copied."); }
      catch { setNotice("Invitation link is ready to copy."); }
    } catch (requestError) { setError(requestError.message); }
  }

  async function respondInvitation(invitation, action) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/groups/invitations/${invitation.id}/respond`, {
        token, method: "POST", body: JSON.stringify({ action }),
      });
      const [nextInvitations, nextGroups] = await Promise.all([refreshInvitations(), refreshGroups()]);
      setInvitations(nextInvitations);
      setGroups(nextGroups);
      setNotice(action === "accept" || action === "approve" ? "Invitation accepted." : "Invitation declined.");
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function joinFromInvite() {
    if (!inviteCode.trim()) return;
    setBusy(true);
    setError("");
    try {
      const data = await apiRequest(`/api/groups/invites/${encodeURIComponent(inviteCode)}/join`, { token, method: "POST", body: JSON.stringify({}) });
      if (data.group) updateGroup(data.group);
      setNotice(data.pendingApproval ? data.message : `Joined ${data.group?.name || "the group"}.`);
      setInviteCode("");
      const nextUrl = new URL(window.location.href); nextUrl.searchParams.delete("groupInvite"); window.history.replaceState({}, "", nextUrl);
      setGroups(await refreshGroups());
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  function handleGroupTyping(value) {
    setDraft(value);
    if (!socket || !selectedGroupId) return;
    if (value.trim() && !typingActiveRef.current) {
      socket.emit("group-chat:typing", { groupId: selectedGroupId, isTyping: true });
      typingActiveRef.current = true;
    } else if (!value.trim() && typingActiveRef.current) {
      socket.emit("group-chat:typing", { groupId: selectedGroupId, isTyping: false });
      typingActiveRef.current = false;
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (value.trim()) typingTimeoutRef.current = setTimeout(() => {
      socket.emit("group-chat:typing", { groupId: selectedGroupId, isTyping: false });
      typingActiveRef.current = false;
    }, 1500);
  }

  async function toggleRecording() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported by this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordingChunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) recordingChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size) setSelectedFile(new File([blob], `voice-message-${Date.now()}.webm`, { type: blob.type }));
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        setRecordingSeconds(0);
      };
      recorder.start();
      setRecordingSeconds(0);
      setRecording(true);
    } catch (requestError) { setError(requestError.message || "Microphone access was not allowed."); }
  }

  async function addMembers(event) {
    event.preventDefault();
    if (!activeGroup || !newMemberIds.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/api/groups/${activeGroup.id}/members`, {
        token,
        method: "POST",
        body: JSON.stringify({ memberIds: newMemberIds }),
      });
      updateGroup(data.group);
      setNewMemberIds([]);
      setNotice(data.pendingApproval ? "Member requests sent to the group admins for approval." : "Group members updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(member) {
    if (!activeGroup || !window.confirm(`Remove ${member.name} from this group?`)) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await apiRequest(
        `/api/groups/${activeGroup.id}/members/${member.id}`,
        { token, method: "DELETE" },
      );
      updateGroup(data.group);
      setNotice("Member removed.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function leaveGroup(group = activeGroup) {
    if (!group || !window.confirm(`Leave ${group.name}?`)) return;
    const wasActive = activeGroup?.id === group.id;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/groups/${group.id}/leave`, {
        token,
        method: "POST",
      });
      setGroups((current) =>
        current.filter((item) => item.id !== group.id),
      );
      setActiveGroupId((current) => current === group.id ? null : current);
      if (wasActive) {
        setMessages([]);
        setPinnedMessages([]);
        setGroupProfileOpen(false);
      }
      setNotice(`You left ${group.name}.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteGroup(group = activeGroup) {
    if (!group || !window.confirm(`Delete ${group.name} for everyone?`)) {
      return;
    }
    const wasActive = activeGroup?.id === group.id;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/groups/${group.id}`, {
        token,
        method: "DELETE",
      });
      setGroups((current) =>
        current.filter((item) => item.id !== group.id),
      );
      setActiveGroupId((current) => current === group.id ? null : current);
      if (wasActive) {
        setMessages([]);
        setPinnedMessages([]);
        setGroupProfileOpen(false);
      }
      setNotice(`${group.name} was deleted.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  function insertGroupEmoji(emoji) {
    const input = groupMessageInputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    setDraft(`${draft.slice(0, start)}${emoji}${draft.slice(end)}`);
    setGroupEmojiPickerOpen(false);
    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      const cursor = start + emoji.length;
      input.setSelectionRange(cursor, cursor);
    });
  }

  async function sendMessage(event) {
    event.preventDefault();
    const text = draft.trim();
    if ((!text && !selectedFile) || !activeGroup || sending) return;

    setSending(true);
    setError("");
    try {
      const data = await apiRequest(
        `/api/groups/${activeGroup.id}/messages`,
        {
          token,
          method: "POST",
          body: (() => {
            const body = new FormData();
            body.append("text", text);
            if (replyingTo) body.append("replyTo", replyingTo._id);
            if (selectedFile) body.append("file", selectedFile);
            return body;
          })(),
        },
      );
      setMessages((current) =>
        current.some((message) => message._id === data.message._id)
          ? current
          : [...current, data.message],
      );
      handleGroupTyping("");
      setSelectedFile(null);
      setReplyingTo(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  function updateMessage(message) {
    setPinnedMessages((current) => message.pinned && !message.deletedForEveryone && !message.deletedFor?.some((id) => String(id) === currentUserId)
      ? [message, ...current.filter((item) => item._id !== message._id)]
      : current.filter((item) => item._id !== message._id));
    setMessages((current) => current.map((item) => item._id === message._id ? message : item));
  }

  function deleteMessage(message, scope) {
    setMessages((current) => scope === "me"
      ? current.filter((item) => item._id !== message._id)
      : current.map((item) => item._id === message._id ? message : item));
    setPinnedMessages((current) => current.filter((item) => item._id !== message._id));
    setSelectedMessageId(null);
  }

  const forwardTargets = [
    ...users.filter((user) => user.id !== currentUserId).map((user) => ({ key: `direct-${user.id}`, target: { type: "direct", id: user.id }, label: user.name, detail: user.email })),
    ...groups.map((group) => ({ key: `group-${group.id}`, target: { type: "group", id: group.id }, label: group.name, detail: "Group chat" })),
  ];

  const availableUsers = users.filter(
    (user) =>
      user.id !== currentUserId &&
      !activeGroup?.members.some((member) => member.id === user.id),
  );
  const activeTypingNames = typingUserIds.map((id) => activeGroup?.members.find((member) => member.id === id)?.name).filter(Boolean);
  const canSendMessage = Boolean(activeGroup?.isAdmin || activeGroup?.settings?.allowMemberMessages !== false);

  useEffect(() => {
    if (!groupProfileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setGroupProfileOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [groupProfileOpen]);

  function openGroupProfile(group = activeGroup) {
    if (!group) return;
    setActiveGroupId(group.id);
    setMobileGroupConversationOpen(true);
    setGroupEdit({ name: group.name, description: group.description || "" });
    setEditPicture(group.profilePicture || "");
    setInviteLink("");
    setOpenGroupMenuId(null);
    setGroupHeaderMenuOpen(false);
    setGroupProfileOpen(true);
  }

  function closeGroupProfile() {
    setGroupProfileOpen(false);
    setNewMemberIds([]);
  }

  return (
    <div className="feature-workspace community-workspace group-chat-dashboard">
      <header className="feature-header">
        <button
          type="button"
          className="feature-back"
          onClick={onBackToChats}
          aria-label="Back to chats"
        >
          <GroupIcon name="arrow-left" size={16} />
          <span>Chats</span>
        </button>
        <div>
          <p className="eyebrow">GROUP CONVERSATIONS</p>
          <h2>Groups</h2>
          <p>Create a group chat and manage its members.</p>
        </div>
      </header>
      {showGroupsHero && (
        <section className="groups-hero" aria-label="Group chats overview">
        <div className="groups-hero-art" aria-hidden="true">
          <span className="groups-orbit groups-orbit-one" />
          <span className="groups-orbit groups-orbit-two" />
          <svg viewBox="0 0 64 64"><path d="M23 30a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm18-3a7 7 0 1 0 0-14M7 52c0-8.3 7.2-15 16-15s16 6.7 16 15v2H7v-2Zm35-14c7.8.8 14 7.1 14 14v2H44" /></svg>
          <span className="groups-art-spark">✦</span>
        </div>
        <div className="groups-hero-copy">
          <span className="groups-hero-kicker">YOUR INNER CIRCLE</span>
          <h1>Make room for your people.</h1>
          <p>Bring your favorite conversations together. Share moments, make plans, and keep everyone in the loop.</p>
          <div className="groups-hero-stats" aria-label="Group chat activity">
            <span><strong>{groups.length}</strong> groups</span>
            <span><strong>{groups.reduce((total, group) => total + (group.unreadCount || 0), 0)}</strong> unread</span>
            <span><strong>{invitations.length}</strong> invitations</span>
          </div>
        </div>
        <button type="button" className="groups-hero-action" onClick={() => {
          const form = document.querySelector(".group-chat-dashboard .community-form");
          form?.scrollIntoView({ behavior: "smooth", block: "start" });
          form?.querySelector("input")?.focus({ preventScroll: true });
        }}>
          <span aria-hidden="true"><GroupIcon name="plus" size={14} /></span> Create a group
        </button>
        </section>
      )}
      {(error || notice) && (
        <p
          className={error ? "workspace-error" : "workspace-notice"}
          role={error ? "alert" : "status"}
        >
          {error || notice}
        </p>
      )}
      {inviteCode && <div className="group-invite-join"><span>You have a group invitation link.</span><button type="button" disabled={busy} onClick={joinFromInvite}>{busy ? "Joining…" : "Join group"}</button></div>}

      <div className={`community-layout${mobileGroupConversationOpen ? " mobile-group-open" : ""}${groupProfileOpen ? " group-profile-open" : ""}`}>
        <aside className="community-picker">
          <form className="community-form" onSubmit={createGroup}>
            <h3>Create New Group</h3>
            <label>
              Select contacts
              <input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Search contacts" aria-label="Search contacts to add" />
            </label>
            {users.length > 0 && (
              <label>
                Contacts
                <select multiple value={createMemberIds} onChange={(event) => setCreateMemberIds([...event.target.selectedOptions].map((option) => option.value))} aria-label="Choose initial group members">
                  {users.filter((user) => user.id !== currentUserId && `${user.name} ${user.email}`.toLowerCase().includes(contactSearch.trim().toLowerCase())).map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}
                </select>
              </label>
            )}
            <label>
              Group name
              <input
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                maxLength={80}
                placeholder="Family"
                required
              />
            </label>
            <div className="group-picture-picker">
              <input ref={pictureInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="file-input-hidden" onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 1.5 * 1024 * 1024) { setError("Group images must be 1.5 MB or smaller."); event.target.value = ""; return; }
                try { setCreatePicture(await readFileAsDataUrl(file)); setError(""); } catch (requestError) { setError(requestError.message); }
              }} />
              <button type="button" onClick={() => pictureInputRef.current?.click()} aria-label="Upload group picture">
                {createPicture ? <img src={createPicture} alt="Group preview" /> : <span className="group-picture-placeholder"><GroupIcon name="plus" size={18} /></span>}
                <span>{createPicture ? "Change group picture" : "Upload group picture"}</span>
              </button>
            </div>
            <label>
              Description
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={300}
                placeholder="What is this group for?"
                rows={2}
              />
            </label>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? "Creating…" : "Create group"}
            </button>
          </form>

          <div className="community-list">
            <h3>{groupFilter === "invitations" ? "Group Invitations" : groupFilter === "archived" ? "Archived Groups" : groupFilter === "hidden" ? "Hidden Groups" : groupFilter === "unread" ? "Unread Groups" : groupFilter === "admin" ? "Groups I Admin" : groupFilter === "created" ? "Groups I Created" : "My Groups"}</h3>
            <input className="group-search" value={groupSearch} onChange={(event) => setGroupSearch(event.target.value)} placeholder="Search groups" aria-label="Search groups" />
            <nav className="list-filters group-list-filters" aria-label="Filter groups">
              {[["all", "My Groups"], ["unread", "Unread"], ["admin", "Admin"], ["created", "Created"], ["invitations", `Invitations${invitations.length ? ` (${invitations.length})` : ""}`], ["archived", "Archived"], ["hidden", "Hidden"]].map(([value, label]) => (
                <button type="button" key={value} className={groupFilter === value ? "filter-active" : ""} onClick={() => setGroupFilter(value)}>{label}</button>
              ))}
            </nav>
            {groupFilter === "invitations" ? (
              <div className="group-invitation-list">
                {invitations.length === 0 ? <p className="workspace-empty">No group invitations right now.</p> : invitations.map((invitation) => (
                  <article className="group-invitation-card" key={invitation.id}>
                    <strong>{invitation.group.name}</strong>
                    <span>{invitation.kind === "request" ? `${invitation.user?.name || "A member"} requested to join` : `${invitation.invitedBy?.name || "An admin"} invited you`}</span>
                    <div>{invitation.kind === "request" ? <><button type="button" disabled={busy} onClick={() => respondInvitation(invitation, "approve")}>Approve</button><button type="button" disabled={busy} onClick={() => respondInvitation(invitation, "reject")}>Decline</button></> : <><button type="button" disabled={busy} onClick={() => respondInvitation(invitation, "accept")}>Accept</button><button type="button" disabled={busy} onClick={() => respondInvitation(invitation, "decline")}>Decline</button></>}</div>
                  </article>
                ))}
              </div>
            ) : visibleGroups.length === 0 ? (
              <p className="workspace-empty">Groups you join will appear here.</p>
            ) : (
              visibleGroups.map((group) => (
                <div className="group-list-entry" key={group.id}>
                  <button
                    className={`community-choice${group.id === activeGroup?.id ? " community-choice-active" : ""}`}
                    type="button"
                    onClick={() => {
                      if (typingActiveRef.current && socket && selectedGroupId) socket.emit("group-chat:typing", { groupId: selectedGroupId, isTyping: false });
                      typingActiveRef.current = false;
                      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                      setActiveGroupId(group.id);
                      setMobileGroupConversationOpen(true);
                      setGroupEdit({ name: group.name, description: group.description || "" });
                      setEditPicture(group.profilePicture || "");
                      setInviteLink("");
                      setMessages([]);
                      setPinnedMessages([]);
                      setSelectedMessageId(null);
                      setReplyingTo(null);
                      setSelectedFile(null);
                      setGroupProfileOpen(false);
                    }}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      setOpenGroupMenuId((current) => current === group.id ? null : group.id);
                    }}
                  >
                    <span className="group-list-avatar">{group.profilePicture ? <img src={group.profilePicture} alt="" /> : group.name.slice(0, 1).toUpperCase()}</span>
                    <strong>{group.name}</strong>
                    <span>{group.members.length} members{groupSettings[group.id]?.muted ? " · muted" : ""}</span>
                    {group.unreadCount > 0 && <span className="group-unread-badge" aria-label={`${group.unreadCount} unread messages`}>{group.unreadCount > 99 ? "99+" : group.unreadCount}</span>}
                  </button>
                  <button type="button" className="group-list-more" aria-label={`${group.name} options`} aria-expanded={openGroupMenuId === group.id} onClick={() => setOpenGroupMenuId((current) => current === group.id ? null : group.id)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg></button>
                  {openGroupMenuId === group.id && (
                    <div className="chat-options-menu group-options-menu" role="menu" aria-label={`${group.name} group options`}>
                      <button type="button" role="menuitem" onClick={() => updateGroupSetting(group, groupSettings[group.id]?.archived ? "unarchive" : "archive")}>{groupSettings[group.id]?.archived ? "Unarchive group" : "Archive group"}</button>
                      <button type="button" role="menuitem" onClick={() => updateGroupSetting(group, groupSettings[group.id]?.hidden ? "unhide" : "hide")}>{groupSettings[group.id]?.hidden ? "Show group" : "Hide group"}</button>
                      <button type="button" role="menuitem" onClick={() => updateGroupSetting(group, groupSettings[group.id]?.muted ? "unmute" : "mute")}>{groupSettings[group.id]?.muted ? "Unmute notifications" : "Mute notifications"}</button>
                      <button type="button" role="menuitem" onClick={() => { setOpenGroupMenuId(null); leaveGroup(group); }}>Leave group</button>
                      {group.isAdmin && <button type="button" role="menuitem" className="chat-option-delete" onClick={() => { setOpenGroupMenuId(null); deleteGroup(group); }}>Delete for everyone</button>}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

        </aside>

        <section className="group-conversation">
          {activeGroup ? (
            <>
              <header className="group-conversation-header">
                <button type="button" className="group-mobile-back" onClick={() => setMobileGroupConversationOpen(false)} aria-label="Back to groups"><GroupIcon name="chevron-left" size={16} /><span>Groups</span></button>
                <button type="button" className="group-header-profile" onClick={() => openGroupProfile()} aria-label={`View ${activeGroup.name} group profile`}>
                  <span className="group-mark">{activeGroup.profilePicture ? <img src={activeGroup.profilePicture} alt="" /> : activeGroup.name.slice(0, 1).toUpperCase()}</span>
                  <span className="group-header-identity">
                  <h3>{activeGroup.name}</h3>
                  <p>{activeGroup.members.length} members</p>
                  </span>
                </button>
                <input className="group-message-search" value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Search messages" aria-label="Search group messages" />
                <div className="group-header-actions">
                  <button type="button" className="group-header-action" onClick={() => onGroupCall?.(activeGroup, false)} disabled={!socket} aria-label="Start group voice call" title="Voice call"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16.5v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 1.1 3.8 2 2 0 0 1 3.1 1.6h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L7 9.6a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" /></svg></button>
                  <button type="button" className="group-header-action" onClick={() => onGroupCall?.(activeGroup, true)} disabled={!socket} aria-label="Start group video call" title="Video call"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></svg></button>
                  <div className="group-header-menu-wrap">
                    <button type="button" className="group-header-action group-more-button" onClick={() => setGroupHeaderMenuOpen((open) => !open)} aria-expanded={groupHeaderMenuOpen} aria-label="More group options" title="More options"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg></button>
                    {groupHeaderMenuOpen && <div className="group-header-menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => openGroupProfile()}>Group info</button>
                      <button type="button" role="menuitem" onClick={() => { setMessageSearch(""); setGroupHeaderMenuOpen(false); document.querySelector(".group-message-search")?.focus(); }}>Search messages</button>
                      <button type="button" role="menuitem" onClick={() => { updateGroupSetting(activeGroup, groupSettings[activeGroup.id]?.muted ? "unmute" : "mute"); setGroupHeaderMenuOpen(false); }}>{groupSettings[activeGroup.id]?.muted ? "Unmute notifications" : "Mute notifications"}</button>
                      {(activeGroup.isAdmin || activeGroup.settings?.allowMemberInvites) && <button type="button" role="menuitem" onClick={() => { createInviteLink(); setGroupHeaderMenuOpen(false); }}>Invite to group</button>}
                    </div>}
                  </div>
                </div>
              </header>
              {pinnedMessages.length > 0 && <button type="button" className="group-pinned-banner" onClick={() => {
                const pinned = pinnedMessages[0];
                setMessageSearch(pinned.text || pinned.attachment?.fileName || "");
              }}>Pinned: {pinnedMessages[0].text || pinnedMessages[0].attachment?.fileName || "Attachment"}{pinnedMessages.length > 1 ? ` · +${pinnedMessages.length - 1}` : ""}</button>}
              <div className="group-message-area">
                {messages.length === 0 ? (
                  <p className="workspace-empty">No messages yet. Start the conversation.</p>
                ) : filteredMessages.length === 0 ? (
                  <p className="workspace-empty">No messages match your search.</p>
                ) : (
                  <div className="group-message-list">
                    {filteredMessages.map((message) => {
                      const senderId = String(
                        message.sender?._id || message.sender?.id,
                      );
                      const mine = senderId === currentUserId;
                      return (
                        <article
                          key={message._id}
                          id={`group-message-${message._id}`}
                          className={`message-row${mine ? " message-row-mine" : ""}`}
                          onDoubleClick={() => setSelectedMessageId(message._id)}
                          onContextMenu={(event) => { event.preventDefault(); setSelectedMessageId(message._id); }}
                        >
                          <div className={`message-bubble${mine ? " message-bubble-mine" : ""}`}>
                            {!mine && <strong>{message.sender?.name || "Member"}</strong>}
                            {message.pinned && <span className="message-label">Pinned</span>}
                            {message.forwarded && <span className="message-label">↗ Forwarded</span>}
                            {message.replyTo && <div className="reply-preview"><strong>{message.replyTo.sender?.name || "Message"}</strong><span>{message.replyTo.text || message.replyTo.attachment?.fileName || "Attachment"}</span></div>}
                            {message.attachment && <MessageAttachment attachment={message.attachment} token={token} />}
                            {message.deletedForEveryone ? <p className="deleted-message">This message was deleted</p> : message.text && <p>{message.text}</p>}
                            {!!message.reactions?.length && <div className="message-reactions">{message.reactions.map((reaction, index) => <button type="button" key={`${reaction.user?._id || reaction.user}-${index}`} title={reaction.user?.name || "Reaction"}>{reaction.emoji}</button>)}</div>}
                            <time>{formatTime(message.createdAt)}{mine && (message.readBy || []).some((reader) => String(reader?._id || reader) !== currentUserId) ? " · Seen" : ""}</time>
                            <MessageControls
                              message={message}
                              type="group"
                              token={token}
                              currentUserId={currentUserId}
                              selected={selectedMessageId === message._id}
                              forwardTargets={forwardTargets}
                              onReply={(item) => { setReplyingTo(item); setSelectedMessageId(null); }}
                              onChange={updateMessage}
                              onDelete={deleteMessage}
                              onError={setError}
                              onDismiss={() => setSelectedMessageId(null)}
                              canPin={activeGroup.isAdmin || activeGroup.settings?.allowMemberInfoEdits}
                            />
                          </div>
                        </article>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
              {activeTypingNames.length > 0 && <div className="group-typing-indicator">{activeTypingNames.join(", ")} {activeTypingNames.length === 1 ? "is" : "are"} typing…</div>}
              {(replyingTo || selectedFile) && <div className="composer-context">
                {replyingTo && <span><b>Replying to {replyingTo.sender?.name || "message"}</b><small>{replyingTo.text || replyingTo.attachment?.fileName || "Attachment"}</small><button type="button" onClick={() => setReplyingTo(null)} aria-label="Cancel reply"><GroupIcon name="close" size={15} /></button></span>}
                {selectedFile && <span><b>{selectedFile.name}</b><small>{Math.max(1, Math.round(selectedFile.size / 1024))} KB</small><button type="button" onClick={() => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} aria-label="Remove attachment"><GroupIcon name="close" size={15} /></button></span>}
              </div>}
              {recording && <div className="group-recording-timer" role="status"><span /> Recording voice message <time>{formatDuration(recordingSeconds)}</time></div>}
              <form className="composer" onSubmit={sendMessage}>
                <button type="button" className="composer-tool group-attach-button" onClick={() => fileInputRef.current?.click()} disabled={!canSendMessage} aria-label="Attach photo, video, GIF, or file"><GroupIcon name="paperclip" size={19} /></button>
                <input ref={fileInputRef} className="file-input-hidden" type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip" disabled={!canSendMessage} onChange={(event) => setSelectedFile(event.target.files?.[0] || null)} />
                <button type="button" className={`composer-tool group-mic-button${recording ? " recording-active" : ""}`} onClick={toggleRecording} disabled={!canSendMessage} aria-label={recording ? "Stop voice recording" : "Record voice message"}>{recording ? <span className="group-stop-icon" aria-hidden="true" /> : <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" /></svg>}</button>
                <div className="emoji-picker-wrap">
                  <button type="button" className="composer-tool emoji-trigger" onClick={() => setGroupEmojiPickerOpen((open) => !open)} aria-label="Choose emoji" aria-expanded={groupEmojiPickerOpen} title="Choose emoji">
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01M15 9h.01" /></svg>
                  </button>
                  {groupEmojiPickerOpen && <div className="emoji-picker" role="group" aria-label="Emoji picker">
                    {["😀", "😂", "🥰", "😍", "😊", "😉", "😎", "😭", "😮", "😢", "🙏", "👍", "👎", "👏", "🎉", "❤️", "🔥", "✨", "💯", "🤝", "🤔", "😴", "☕", "🚀"].map((emoji) => <button type="button" key={emoji} onClick={() => insertGroupEmoji(emoji)}>{emoji}</button>)}
                  </div>}
                </div>
                <textarea
                  ref={groupMessageInputRef}
                  value={draft}
                  onChange={(event) => handleGroupTyping(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      sendMessage(event);
                    }
                  }}
                  placeholder={`Message ${activeGroup.name}`}
                  disabled={!canSendMessage}
                  rows={1}
                  maxLength={5000}
                  aria-label="Standalone group message"
                />
                <button
                  type="submit"
                  className={`send-button${canSendMessage ? "" : " group-send-restricted"}`}
                  disabled={!canSendMessage || (!draft.trim() && !selectedFile) || sending}
                  aria-label={canSendMessage ? "Send group chat message" : "Only group admins can send messages"}
                  title={!canSendMessage ? "Only group admins can send messages" : undefined}
                >
                  {!canSendMessage ? <><svg className="group-restricted-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10" width="15" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></svg><span>Admins only</span></> : sending ? <span className="group-send-spinner" aria-hidden="true" /> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 4 17 8-17 8 3-8-3-8Zm3 8h14" /></svg>}
                </button>
              </form>
            </>
          ) : (
            <div className="workspace-empty group-empty">
              <h3>Select a group</h3>
              <p>Create a group or choose one you belong to to start chatting.</p>
            </div>
          )}
        </section>
        {groupProfileOpen && activeGroup && (
          <aside className="group-profile-panel" aria-label={`${activeGroup.name} group profile`}>
            <header className="group-profile-panel-header">
              <span>Group info</span>
              <button type="button" className="group-profile-close" onClick={closeGroupProfile} aria-label="Close group info"><GroupIcon name="close" size={17} /></button>
            </header>
            <div className="group-profile-panel-content">
              <div className="group-profile-avatar">{activeGroup.profilePicture ? <img src={activeGroup.profilePicture} alt="" /> : activeGroup.name.slice(0, 1).toUpperCase()}</div>
              <h2>{activeGroup.name}</h2>
              <p className="group-profile-subtitle">Group · {activeGroup.members.length} members{activeGroup.isAdmin ? " · You’re an admin" : ""}</p>
              {activeGroup.description && <p className="group-profile-description">{activeGroup.description}</p>}

              <div className="group-profile-call-actions">
                <button type="button" onClick={() => onGroupCall?.(activeGroup, false)} disabled={!socket}>Voice call</button>
                <button type="button" onClick={() => onGroupCall?.(activeGroup, true)} disabled={!socket}>Video call</button>
              </div>

              <div className="group-profile-management">
                {(activeGroup.isAdmin || activeGroup.settings?.allowMemberInfoEdits) && <form className="group-info-form" onSubmit={updateGroupInfo}>
                  <h3>Group information</h3>
                  <label>Group name<input value={groupEdit?.name ?? activeGroup.name} maxLength={80} onChange={(event) => setGroupEdit((current) => ({ ...(current || { name: activeGroup.name, description: activeGroup.description || "" }), name: event.target.value }))} required /></label>
                  <label>Description<textarea value={groupEdit?.description ?? activeGroup.description ?? ""} maxLength={300} rows={2} onChange={(event) => setGroupEdit((current) => ({ ...(current || { name: activeGroup.name, description: activeGroup.description || "" }), description: event.target.value }))} /></label>
                  <input ref={editPictureInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="file-input-hidden" onChange={async (event) => {
                    const file = event.target.files?.[0]; if (!file) return;
                    if (file.size > 1.5 * 1024 * 1024) { setError("Group images must be 1.5 MB or smaller."); event.target.value = ""; return; }
                    try { setEditPicture(await readFileAsDataUrl(file)); setError(""); } catch (requestError) { setError(requestError.message); }
                  }} />
                  <button type="button" className="group-picture-edit" onClick={() => editPictureInputRef.current?.click()}>{editPicture ?? activeGroup.profilePicture ? <img src={editPicture ?? activeGroup.profilePicture} alt="Group profile preview" /> : <span className="group-picture-placeholder"><GroupIcon name="plus" size={18} /></span>}<span>Change group picture</span></button>
                  <button type="submit" disabled={busy}>Save group info</button>
                </form>}

                <button type="button" className="group-notification-toggle" onClick={() => updateGroupSetting(activeGroup, groupSettings[activeGroup.id]?.muted ? "unmute" : "mute")}>
                  {groupSettings[activeGroup.id]?.muted ? "Unmute group notifications" : "Mute group notifications"}
                </button>

                {activeGroup.isAdmin && <div className="group-permissions">
                  <strong>Group permissions</strong>
                  {[["allowMemberMessages", "Members can send messages"], ["allowMemberInfoEdits", "Members can edit group information and pin messages"], ["allowMemberInvites", "Members can add other members"], ["approvalRequired", "Approve new members"]].map(([key, label]) => <label key={key}><span>{label}</span><input type="checkbox" checked={Boolean(activeGroup.settings?.[key])} disabled={busy} onChange={(event) => updateGroupPermissions(key, event.target.checked)} /></label>)}
                </div>}

                {(activeGroup.isAdmin || activeGroup.settings?.allowMemberInvites) && availableUsers.length > 0 && <form className="management-form" onSubmit={addMembers}>
                  <label>Add members<select multiple value={newMemberIds} onChange={(event) => setNewMemberIds([...event.target.selectedOptions].map((option) => option.value))}>
                    {availableUsers.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                  </select></label>
                  <button type="submit" disabled={busy || !newMemberIds.length}>Add selected</button>
                </form>}
                {(activeGroup.isAdmin || activeGroup.settings?.allowMemberInvites) && <button type="button" className="group-profile-action" disabled={busy} onClick={createInviteLink}>Create invite link</button>}
                {inviteLink && <input className="group-invite-link" readOnly value={inviteLink} onFocus={(event) => event.target.select()} aria-label="Group invitation link" />}
              </div>

              <div className="group-profile-members">
                <strong>Members · {activeGroup.members.length}</strong>
                {activeGroup.members.map((member) => {
                  const isAdmin = (activeGroup.admins || []).some((admin) => admin.id === member.id);
                  return <div className="group-profile-member" key={member.id}>
                    <span className="group-profile-member-avatar">{member.profilePicture ? <img src={member.profilePicture} alt="" /> : member.name?.slice(0, 1).toUpperCase()}</span>
                    <span className="group-profile-member-name">{member.name}</span>
                    {isAdmin && <small>Admin</small>}
                    {activeGroup.isAdmin && member.id !== currentUserId && <span className="group-profile-member-actions">
                      {!isAdmin && <button type="button" disabled={busy} onClick={() => promoteAdmin(member)}>Make admin</button>}
                      <button type="button" disabled={busy} onClick={() => removeMember(member)}>Remove</button>
                    </span>}
                  </div>;
                })}
              </div>

              <div className="group-management-actions group-profile-actions">
                <button type="button" disabled={busy} onClick={() => leaveGroup()}>Leave group</button>
                {activeGroup.isAdmin && <button type="button" className="group-delete-button" disabled={busy} onClick={() => deleteGroup()}>Delete for everyone</button>}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

export default GroupChatsWorkspace;
