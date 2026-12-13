import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { API_URL, apiRequest } from "./api";
import CommunityWorkspace from "./components/CommunityWorkspace";
import CallOverlay from "./components/CallOverlay";
import ContactInfoPanel from "./components/ContactInfoPanel";
import GroupChatsWorkspace from "./components/GroupChatsWorkspace";
import ProfileDialog from "./components/ProfileDialog";
import StatusWorkspace from "./components/StatusWorkspace";
import "./App.css";

const SESSION_KEY = "whatsapp-clone-session";
const THEME_KEY = "whatsapp-clone-theme";

function AppIcon({ name, size = 18 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  if (name === "phone") return <svg {...common}><path d="M21 16.5v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 1.1 3.8 2 2 0 0 1 3.1 1.6h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L7 9.6a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" /></svg>;
  if (name === "video") return <svg {...common}><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></svg>;
  if (name === "conference") return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1" /><circle cx="18" cy="9" r="2" /><path d="M17 14a5 5 0 0 1 4 5v1" /></svg>;
  if (name === "chat") return <svg {...common}><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.95L3 21l1.95-5.5a8.4 8.4 0 0 1-.95-4A8.5 8.5 0 1 1 21 11.5Z" /></svg>;
  if (name === "gear") return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" /></svg>;
  if (name === "logout") return <svg {...common}><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>;
  if (name === "moon") return <svg {...common}><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" /></svg>;
  if (name === "sun") return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
  if (name === "smile") return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01M15 9h.01" /></svg>;
  return null;
}

function readSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY));
    return saved?.token && saved?.user ? saved : null;
  } catch {
    return null;
  }
}

function userId(user) {
  return String(user?.id || user?._id || "");
}

function normalizeUser(user) {
  if (!user) return null;
  return { ...user, id: userId(user) };
}

function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";
}

function formatTime(date) {
  if (!date) return "";
  const value = new Date(date);
  const now = new Date();
  if (value.toDateString() === now.toDateString()) {
    return value.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return value.toLocaleDateString([], { month: "short", day: "numeric" });
}

function Avatar({ user, small = false, showPresence = false }) {
  const name = user?.name || "User";
  return (
    <span
      className={`avatar${small ? " avatar-small" : ""}`}
      aria-label={name}
      title={name}
    >
      {user?.profilePicture ? (
        <img src={user.profilePicture} alt="" />
      ) : (
        initials(name)
      )}
      {showPresence && user?.isOnline && <i className="presence-dot" />}
    </span>
  );
}

function MessageAttachment({ attachment, token }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!attachment?.url) return undefined;
    let objectUrl;
    let active = true;
    fetch(`${API_URL}${attachment.url}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => {
        if (!response.ok) throw new Error("Attachment could not be loaded.");
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setSrc(objectUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment?.url, token]);

  if (!src) return <span className="attachment-loading">Loading {attachment?.fileName}…</span>;
  if (attachment.mimeType?.startsWith("image/")) {
    return <img className="message-image" src={src} alt={attachment.fileName} />;
  }
  if (attachment.mimeType?.startsWith("video/")) {
    return <video className="message-video" src={src} controls />;
  }
  return (
    <a className="message-file" href={src} download={attachment.fileName}>
      <span aria-hidden="true">📎</span>
      <span>{attachment.fileName}<small>{Math.max(1, Math.round(attachment.size / 1024))} KB</small></span>
    </a>
  );
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (!resendCooldown) return undefined;
    const timer = setTimeout(() => {
      setResendCooldown((current) => Math.max(0, current - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  function changeMode(nextMode) {
    setMode(nextMode);
    setStep(1);
    setCode("");
    setPassword("");
    setShowPassword(false);
    setError("");
    setNotice("");
    setResendCooldown(0);
  }

  async function requestCode(event) {
    event?.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);

    try {
      const path =
        mode === "register"
          ? "/api/auth/register/request-code"
          : "/api/auth/password/request-reset";
      const data = await apiRequest(path, {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setStep(2);
      setNotice(data.message);
      setResendCooldown(60);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (mode !== "login" && step === 1) {
      await requestCode(event);
      return;
    }

    setError("");
    setNotice("");
    setBusy(true);

    try {
      if (mode === "register") {
        const data = await apiRequest("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            phoneNumber: phoneNumber.trim(),
            email: email.trim(),
            password,
            code,
          }),
        });
        onAuthenticated({
          token: data.token,
          user: normalizeUser(data.user),
        });
        return;
      }

      if (mode === "forgot") {
        const data = await apiRequest("/api/auth/password/reset", {
          method: "POST",
          body: JSON.stringify({ email: email.trim(), password, code }),
        });
        changeMode("login");
        setNotice(data.message);
        return;
      }

      const data = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      onAuthenticated({
        token: data.token,
        user: normalizeUser(data.user),
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const heading =
    mode === "login"
      ? "Sign in"
      : mode === "register"
        ? "Create your account"
        : "Reset your password";
  const subtitle =
    mode === "login"
      ? "Pick up right where your conversations left off."
      : mode === "register"
        ? step === 1
          ? "We’ll send a one-time code to verify your email."
          : `Enter the code we sent to ${email}.`
        : step === 1
          ? "We’ll email you a code to get back into your account."
          : `Enter the reset code sent to ${email}.`;

  return (
    <main className="auth-page">
      <div className="auth-brand">
        <div className="brand-lockup">
          <span className="brand-icon" aria-hidden="true">w</span>
          <span>whatsup</span>
        </div>
        <div className="auth-intro">
          <p className="eyebrow">YOUR PEOPLE, ONE TAP AWAY</p>
          <h1>Good conversations make the day.</h1>
          <p>
            Catch up, share a thought, or just say hello. Your conversations
            stay in sync wherever you are.
          </p>
          <div className="intro-chat" aria-hidden="true">
            <span className="intro-bubble intro-bubble-left">You made it! <b>10:42</b></span>
            <span className="intro-bubble intro-bubble-right">Wouldn&apos;t miss it. <b>10:43 ✓✓</b></span>
          </div>
        </div>
        <span className="auth-footnote">Simple, personal conversations.</span>
      </div>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="mobile-brand brand-lockup">
            <span className="brand-icon" aria-hidden="true">w</span>
            <span>whatsup</span>
          </div>
          <p className="eyebrow">
            {mode === "login"
              ? "WELCOME BACK"
              : mode === "register"
                ? "GET STARTED"
                : "ACCOUNT RECOVERY"}
          </p>
          <h2>{heading}</h2>
          <p className="auth-subtitle">{subtitle}</p>

          <form onSubmit={submit} className="auth-form">
            {mode === "register" && step === 1 && (
              <>
                <label>
                  Your name
                  <input
                    autoComplete="name"
                    maxLength={80}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Alex Morgan"
                    required
                  />
                </label>
                <label>
                  Phone number <span className="optional-label">Optional</span>
                  <input
                    autoComplete="tel"
                    type="tel"
                    inputMode="tel"
                    maxLength={24}
                    value={phoneNumber}
                    onChange={(event) => setPhoneNumber(event.target.value)}
                    placeholder="+1 555 123 4567"
                  />
                </label>
              </>
            )}
            {(mode === "login" || step === 1) && (
              <label>
                Email address
                <input
                  autoComplete="email"
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </label>
            )}
            {mode !== "login" && step === 2 && (
              <>
                <label>
                  {mode === "register"
                    ? "Email verification code"
                    : "Password reset code"}
                  <input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="6-digit code"
                    required
                  />
                </label>
                <button
                  className="text-button email-change"
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setCode("");
                    setError("");
                    setNotice("");
                  }}
                >
                  Use a different email
                </button>
              </>
            )}
            {(mode === "login" || step === 2) && (
              <label className="password-label">
                {mode === "forgot" ? "New password" : "Password"}
                <span className="password-input-wrap">
                  <input
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    type={showPassword ? "text" : "password"}
                    minLength={8}
                    maxLength={72}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
            )}
            {mode === "login" && (
              <button
                className="text-button forgot-link"
                type="button"
                onClick={() => changeMode("forgot")}
              >
                Forgot password?
              </button>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            {notice && <p className="form-notice" role="status">{notice}</p>}
            <button className="primary-button auth-submit" disabled={busy}>
              {busy
                ? "One moment…"
                : mode === "login"
                  ? "Continue"
                  : mode === "register"
                    ? step === 1
                      ? "Send verification code"
                      : "Verify and create account"
                    : step === 1
                      ? "Send reset code"
                      : "Reset password"}
              <span aria-hidden="true">→</span>
            </button>
          </form>

          <p className="auth-switch">
            {mode === "login"
              ? "New here?"
              : mode === "register"
                ? "Already have an account?"
                : "Remembered your password?"}{" "}
            <button
              type="button"
              onClick={() => changeMode(mode === "login" ? "register" : "login")}
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
          {mode !== "login" && step === 2 && (
            <div className="resend-code">
              <span>Didn&apos;t receive a code?</span>
              <button
                type="button"
                className="text-button"
                disabled={busy || resendCooldown > 0}
                onClick={() => requestCode()}
              >
                {resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : "Resend code"}
              </button>
            </div>
          )}
          {mode === "forgot" && notice && step === 2 && (
            <p className="auth-note">
              For privacy, we show the same confirmation whether or not an
              account exists for that email.
            </p>
          )}
          {mode === "login" && (
            <p className="auth-note">
              Your account and messages are stored in this project&apos;s database.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

function ChatItem({ user, chat, active, onClick, onDoubleClick }) {
  const lastMessage = chat?.lastMessage;
  return (
    <button
      type="button"
      className={`chat-item${active ? " chat-item-active" : ""}`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title="Double-click for chat options"
    >
      <Avatar user={user} showPresence />
      <span className="chat-item-content">
        <span className="chat-item-top">
          <strong>{user.name}</strong>
          <time>{formatTime(lastMessage?.createdAt)}</time>
        </span>
        <span className="chat-item-bottom">
          <span>{lastMessage?.text || lastMessage?.attachment?.fileName || user.email}</span>
          {chat?.unreadCount > 0 && (
            <span className="unread-badge">{chat.unreadCount}</span>
          )}
        </span>
      </span>
    </button>
  );
}

function EmptyConversation() {
  return (
    <div className="empty-conversation">
      <div className="empty-art" aria-hidden="true">
        <span className="empty-sun" />
        <span className="empty-card empty-card-one" />
        <span className="empty-card empty-card-two" />
        <span className="empty-card empty-card-three">✦</span>
      </div>
      <h2>A little hello goes a long way.</h2>
      <p>Choose someone from your list and start a conversation.</p>
      <div className="encrypted-note"><span>⌑</span> Your messages are saved to your account</div>
    </div>
  );
}

function FeatureSidebar({ section, items, loading, onOpenGroup, onOpenCommunity }) {
  const copy = {
    status: { title: "Status updates", empty: "No status updates are available right now." },
    groups: { title: "Your groups", empty: "Groups you join will appear here." },
    communities: { title: "Your communities", empty: "Communities you join will appear here." },
  }[section];

  return <section className="feature-sidebar-list" aria-label={copy.title}>
    <header><span>{copy.title}</span><b>{items.length}</b></header>
    <div className="feature-sidebar-items">
      {loading ? <p className="feature-sidebar-state">Loadingâ€¦</p> : !items.length ? <p className="feature-sidebar-state">{copy.empty}</p> : items.map((item) => {
        if (section === "groups") {
          return <button type="button" className="feature-sidebar-item" key={item.id} onClick={() => onOpenGroup(item.id)}>
            <Avatar user={{ name: item.name, profilePicture: item.profilePicture }} small />
            <span><strong>{item.name}</strong><small>{item.members?.length || 0} members{item.unreadCount ? ` Â· ${item.unreadCount} unread` : ""}</small></span>
          </button>;
        }
        if (section === "communities") {
          return <button type="button" className="feature-sidebar-item" key={item.id} onClick={() => onOpenCommunity(item.id)}>
            <Avatar user={{ name: item.name, profilePicture: item.communityImage }} small />
            <span><strong>{item.name}</strong><small>{item.memberCount || 0} members Â· {item.groupCount || 0} groups</small></span>
          </button>;
        }
        const owner = item.user || {};
        const preview = item.text || (item.type === "video" ? "Video status" : item.attachment ? "Photo status" : "Status update");
        return <article className="feature-sidebar-item feature-sidebar-status" key={item.id}>
          <Avatar user={owner} small />
          <span><strong>{owner.name || "Contact"}</strong><small>{preview} Â· {formatTime(item.createdAt)}</small></span>
        </article>;
      })}
    </div>
  </section>;
}

function App() {
  const [session, setSession] = useState(readSession);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem(THEME_KEY) === "dark");
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("chats");
  const [communityGroupId, setCommunityGroupId] = useState(null);
  const [communityId, setCommunityId] = useState(null);
  const [featureItems, setFeatureItems] = useState({ groups: [], communities: [], status: [] });
  const [featureItemsLoading, setFeatureItemsLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [chats, setChats] = useState([]);
  const [chatSettings, setChatSettings] = useState({});
  const [blockedUsers, setBlockedUsers] = useState(() => new Set());
  const [contactInfoOpen, setContactInfoOpen] = useState(false);
  const [openChatMenuId, setOpenChatMenuId] = useState(null);
  const [pendingChatDelete, setPendingChatDelete] = useState(null);
  const [activeUser, setActiveUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [selectedMessageId, setSelectedMessageId] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [forwardingMessage, setForwardingMessage] = useState(null);
  const [search, setSearch] = useState("");
  const [listFilter, setListFilter] = useState("all");
  const [connection, setConnection] = useState("connecting");
  const [loadingChats, setLoadingChats] = useState(() => Boolean(readSession()));
  const [loadingUsers, setLoadingUsers] = useState(() => Boolean(readSession()));
  const [loadingContacts, setLoadingContacts] = useState(() => Boolean(readSession()));
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [messageCursor, setMessageCursor] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [contactActionUserId, setContactActionUserId] = useState(null);
  const [notice, setNotice] = useState("");
  const [socket, setSocket] = useState(null);
  const socketRef = useRef(null);
  const activeUserRef = useRef(activeUser);
  const chatSettingsRef = useRef(chatSettings);
  const messagesEndRef = useRef(null);
  const messageAreaRef = useRef(null);
  const messageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const recorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const callOverlayRef = useRef(null);
  const scrollRestorationRef = useRef(null);

  const token = session?.token;
  const currentUserId = userId(session?.user);
  const isActiveUserBlocked = Boolean(activeUser && blockedUsers.has(activeUser.id));

  const refreshFeatureItems = useCallback(async (section) => {
    if (!token || !["groups", "communities", "status"].includes(section)) return;
    const path = section === "groups"
      ? "/api/groups"
      : section === "communities"
        ? "/api/communities?filter=all"
        : "/api/statuses?limit=250";
    setFeatureItemsLoading(true);
    try {
      const data = await apiRequest(path, { token });
      const items = section === "status" ? data.statuses || [] : section === "groups" ? data.groups || [] : data.communities || [];
      setFeatureItems((current) => ({ ...current, [section]: items }));
    } catch (error) {
      setNotice(error.message);
    } finally {
      setFeatureItemsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    localStorage.setItem(THEME_KEY, darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => refreshFeatureItems(activeSection), 0);
    return () => window.clearTimeout(timer);
  }, [activeSection, refreshFeatureItems]);

  useEffect(() => {
    if (!socket || !["groups", "communities", "status"].includes(activeSection)) return undefined;
    const refresh = () => refreshFeatureItems(activeSection);
    const events = activeSection === "groups"
      ? ["group-chats:updated"]
      : activeSection === "communities"
        ? ["communities:updated", "community:updated", "community:created"]
        : ["status:new", "status:updated", "status:deleted"];
    events.forEach((event) => socket.on(event, refresh));
    return () => events.forEach((event) => socket.off(event, refresh));
  }, [activeSection, refreshFeatureItems, socket]);

  useEffect(() => {
    activeUserRef.current = activeUser;
  }, [activeUser]);

  useEffect(() => {
    chatSettingsRef.current = chatSettings;
  }, [chatSettings]);

  useEffect(() => {
    if (!recording) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;

    Promise.all([
      apiRequest("/api/auth/me", { token }),
      apiRequest("/api/chats", { token }),
    ])
      .then(([meData, chatData]) => {
        if (!active) return;
        const verifiedSession = {
          token,
          user: normalizeUser(meData.user),
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(verifiedSession));
        setSession(verifiedSession);
        const nextChats = (chatData.chats || []).map((chat) => ({
          ...chat,
          user: normalizeUser(chat.user),
        }));
        setChats(nextChats);
        setChatSettings(chatData.chatSettings || {});
        setBlockedUsers(new Set(chatData.blockedUsers || []));
        setActiveUser((current) => current || nextChats[0]?.user || null);
      })
      .catch((error) => {
        if (error.message.includes("token") || error.message.includes("authorized")) {
          localStorage.removeItem(SESSION_KEY);
          setSession(null);
          return;
        }
        setNotice(error.message);
      })
      .finally(() => {
        if (active) setLoadingChats(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const query = search.trim();
        const data = await apiRequest(
          `/api/users${query ? `?search=${encodeURIComponent(query)}` : ""}`,
          { token },
        );
        if (active) setUsers((data.users || []).map(normalizeUser));
      } catch (error) {
        if (active) {
          if (error.message.includes("token") || error.message.includes("authorized")) {
            localStorage.removeItem(SESSION_KEY);
            setSession(null);
          } else {
            setNotice(error.message);
          }
        }
      } finally {
        if (active) setLoadingUsers(false);
      }
    }, search.trim() ? 200 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, token]);

  useEffect(() => {
    if (!token) return undefined;

    let active = true;
    apiRequest("/api/contacts", { token })
      .then((data) => {
        if (active) setContacts((data.contacts || []).map(normalizeUser));
      })
      .catch((error) => {
        if (!active) return;
        if (error.message.includes("token") || error.message.includes("authorized")) {
          localStorage.removeItem(SESSION_KEY);
          setSession(null);
        } else {
          setNotice(error.message);
        }
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;

    const socket = io(API_URL, { auth: { token } });
    socketRef.current = socket;
    socket.on("connect", () => {
      setConnection("connected");
      setSocket(socket);
    });
    socket.on("disconnect", () => {
      setConnection("disconnected");
      setSocket((current) => (current === socket ? null : current));
    });
    socket.on("connect_error", () => setConnection("disconnected"));

    socket.on("presence:update", ({ userId: changedId, isOnline }) => {
      setUsers((current) =>
        current.map((user) =>
          user.id === changedId ? { ...user, isOnline } : user,
        ),
      );
      setChats((current) =>
        current.map((chat) =>
          chat.user.id === changedId
            ? { ...chat, user: { ...chat.user, isOnline } }
            : chat,
        ),
      );
      setActiveUser((current) =>
        current?.id === changedId ? { ...current, isOnline } : current,
      );
    });

    socket.on("message:new", (message) => {
      const sender = normalizeUser(message.sender);
      const recipient = normalizeUser(message.recipient);
      const otherUser = sender?.id === currentUserId ? recipient : sender;
      if (!otherUser) return;

      const currentChat = activeUserRef.current?.id === otherUser.id;
      if (
        recipient?.id === currentUserId &&
        !currentChat &&
        document.hidden &&
        !chatSettingsRef.current[otherUser.id]?.muted &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification(otherUser.name, { body: message.text || message.attachment?.fileName || "Sent an attachment" });
      }
      setChats((current) => {
        const previous = current.find((chat) => chat.user.id === otherUser.id);
        const nextChat = {
          user: otherUser,
          lastMessage: message,
          unreadCount:
            recipient?.id === currentUserId && !currentChat
              ? (previous?.unreadCount || 0) + 1
              : previous?.unreadCount || 0,
        };
        return [
          nextChat,
          ...current.filter((chat) => chat.user.id !== otherUser.id),
        ];
      });

      if (currentChat) {
        setMessages((current) =>
          current.some((item) => item._id === message._id)
            ? current
            : [...current, message],
        );
        if (recipient?.id === currentUserId) {
          socket.emit("messages:read", { senderId: sender.id });
          setChats((current) =>
            current.map((chat) =>
              chat.user.id === otherUser.id ? { ...chat, unreadCount: 0 } : chat,
            ),
          );
        }
      }
    });

    socket.on("message:updated", (message) => {
      const hiddenForCurrentUser = message.deletedFor?.some((id) => String(id) === currentUserId);
      setMessages((current) => hiddenForCurrentUser
        ? current.filter((item) => item._id !== message._id)
        : current.map((item) => item._id === message._id ? message : item));
      const other = userId(message.sender) === currentUserId ? normalizeUser(message.recipient) : normalizeUser(message.sender);
      if (other) setChats((current) => current.map((chat) => chat.user.id === other.id && chat.lastMessage?._id === message._id ? { ...chat, lastMessage: message } : chat));
    });

    socket.on("message:expired", ({ messageId }) => {
      setMessages((current) => current.filter((message) => message._id !== messageId));
      apiRequest("/api/chats", { token }).then((data) => {
        setChats((data.chats || []).map((chat) => ({ ...chat, user: normalizeUser(chat.user) })));
        setChatSettings(data.chatSettings || {});
      }).catch(() => {});
    });

    socket.on("chat:settings", ({ userId: changedUserId, chatSetting }) => {
      const previousSetting = chatSettingsRef.current[changedUserId];
      setChatSettings((current) => ({ ...current, [changedUserId]: { ...current[changedUserId], ...chatSetting } }));
      if (
        chatSetting?.deletedBefore &&
        chatSetting.deletedBefore !== previousSetting?.deletedBefore &&
        activeUserRef.current?.id === changedUserId
      ) {
        setMessages([]);
        setHasMoreMessages(false);
        setMessageCursor(null);
      }
    });

    socket.on("messages:read", ({ messageIds = [] }) => {
      const readIds = new Set(messageIds);
      setMessages((current) =>
        current.map((message) =>
          readIds.has(message._id)
            ? { ...message, readAt: new Date().toISOString() }
            : message,
        ),
      );
    });

    return () => {
      socket.disconnect();
      socket.off("chat:settings");
      socket.off("message:expired");
      socketRef.current = null;
    };
  }, [token, currentUserId]);

  const activeUserId = activeUser?.id;

  useEffect(() => {
    if (!token || !activeUserId) return undefined;

    let active = true;
    apiRequest(`/api/chats/${activeUserId}/messages`, { token })
      .then((data) => {
        if (active) {
          setMessages(data.messages || []);
          setHasMoreMessages(Boolean(data.hasMore));
          setMessageCursor(data.nextBefore || null);
          setChats((current) =>
            current.map((chat) =>
              chat.user.id === activeUserId
                ? { ...chat, unreadCount: 0 }
                : chat,
            ),
          );
        }
      })
      .catch((error) => setNotice(error.message));

    return () => {
      active = false;
    };
  }, [activeUserId, token]);

  useLayoutEffect(() => {
    const container = messageAreaRef.current;
    const previousPosition = scrollRestorationRef.current;
    if (container && previousPosition) {
      container.scrollTop =
        container.scrollHeight - previousPosition.height + previousPosition.top;
      scrollRestorationRef.current = null;
      return;
    }

    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeUserId]);

  const chatByUser = useMemo(
    () => new Map(chats.map((chat) => [chat.user.id, chat])),
    [chats],
  );
  const contactIds = useMemo(
    () => new Set(contacts.map((contact) => contact.id)),
    [contacts],
  );

  const visibleUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users
      .filter((user) => {
        const chat = chatByUser.get(user.id);
        const setting = chatSettings[user.id] || {};
        const matchesSearch =
          !query ||
          user.name.toLowerCase().includes(query) ||
          user.email.toLowerCase().includes(query);
        if (!matchesSearch) return false;
        if (listFilter === "archived") return Boolean(setting.archived);
        if (listFilter === "hidden") return Boolean(setting.hidden);
        if (setting.archived || setting.hidden) return false;
        if (listFilter === "contacts" && !contactIds.has(user.id)) return false;
        if (listFilter === "unread" && !chat?.unreadCount) return false;
        if (listFilter === "online" && !user.isOnline) return false;
        return true;
      })
      .sort((a, b) => {
        const aTime = new Date(chatByUser.get(a.id)?.lastMessage?.createdAt || 0);
        const bTime = new Date(chatByUser.get(b.id)?.lastMessage?.createdAt || 0);
        return bTime - aTime || a.name.localeCompare(b.name);
      });
  }, [chatByUser, chatSettings, contactIds, listFilter, search, users]);

  function authenticate(nextSession) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setProfileOpen(false);
    setUsers([]);
    setContacts([]);
    setChats([]);
    setChatSettings({});
    setBlockedUsers(new Set());
    setContactInfoOpen(false);
    setOpenChatMenuId(null);
    setPendingChatDelete(null);
    setActiveUser(null);
    setMessages([]);
    setDraft("");
    setSelectedMessageId(null);
    setReplyingTo(null);
    setSelectedFile(null);
    setForwardingMessage(null);
    setSearch("");
    setListFilter("all");
    setActiveSection("chats");
    setHasMoreMessages(false);
    setMessageCursor(null);
    setLoadingOlder(false);
    scrollRestorationRef.current = null;
    setLoadingChats(true);
    setLoadingUsers(true);
    setLoadingContacts(true);
    setContactActionUserId(null);
    setNotice("");
    setSession(nextSession);
  }

  function signOut() {
    socketRef.current?.disconnect();
    localStorage.removeItem(SESSION_KEY);
    setProfileOpen(false);
    setSession(null);
    setUsers([]);
    setContacts([]);
    setChats([]);
    setChatSettings({});
    setBlockedUsers(new Set());
    setContactInfoOpen(false);
    setOpenChatMenuId(null);
    setPendingChatDelete(null);
    setMessages([]);
    setDraft("");
    setSelectedMessageId(null);
    setReplyingTo(null);
    setSelectedFile(null);
    setForwardingMessage(null);
    setSearch("");
    setListFilter("all");
    setActiveSection("chats");
    setActiveUser(null);
    setHasMoreMessages(false);
    setMessageCursor(null);
    scrollRestorationRef.current = null;
    setLoadingChats(false);
    setLoadingUsers(false);
    setLoadingContacts(false);
    setContactActionUserId(null);
  }

  function updateProfile(updatedProfile) {
    const updatedUser = normalizeUser(updatedProfile);
    const nextSession = { ...session, user: updatedUser };
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setUsers((current) =>
      current.map((user) =>
        user.id === updatedUser.id ? { ...user, ...updatedUser } : user,
      ),
    );
    setContacts((current) =>
      current.map((contact) =>
        contact.id === updatedUser.id ? { ...contact, ...updatedUser } : contact,
      ),
    );
    setChats((current) =>
      current.map((chat) =>
        chat.user.id === updatedUser.id
          ? { ...chat, user: { ...chat.user, ...updatedUser } }
          : chat,
      ),
    );
    setActiveUser((current) =>
      current?.id === updatedUser.id ? { ...current, ...updatedUser } : current,
    );
  }

  async function toggleContact(user) {
    if (contactActionUserId) return;
    const alreadySaved = contactIds.has(user.id);
    setContactActionUserId(user.id);
    setNotice("");

    try {
      if (alreadySaved) {
        await apiRequest(`/api/contacts/${user.id}`, {
          token,
          method: "DELETE",
        });
        setContacts((current) => current.filter((contact) => contact.id !== user.id));
      } else {
        const data = await apiRequest("/api/contacts", {
          token,
          method: "POST",
          body: JSON.stringify({ userId: user.id }),
        });
        const contact = normalizeUser(data.contact);
        setContacts((current) =>
          current.some((item) => item.id === contact.id)
            ? current
            : [...current, contact],
        );
      }
    } catch (error) {
      setNotice(error.message);
    } finally {
      setContactActionUserId(null);
    }
  }

  async function updateChatSetting(user, action, disappearingSeconds) {
    try {
      if (action === "unmute" && "Notification" in window && Notification.permission === "default") {
        await Notification.requestPermission();
      }
      const data = await apiRequest(`/api/chats/${user.id}/settings`, {
        token,
        method: "PATCH",
        body: JSON.stringify({ action, ...(action === "disappearing" ? { disappearingSeconds } : {}) }),
      });
      setChatSettings((current) => ({ ...current, [user.id]: data.chatSetting }));
      setOpenChatMenuId(null);
      if (action === "delete") {
        setChats((current) => current.filter((chat) => chat.user.id !== user.id));
        if (activeUserRef.current?.id === user.id) {
          setMessages([]);
          setHasMoreMessages(false);
          setMessageCursor(null);
          setSelectedMessageId(null);
          setReplyingTo(null);
          setSelectedFile(null);
          setForwardingMessage(null);
          setContactInfoOpen(false);
          setActiveUser(null);
        }
        setNotice(`Chat with ${user.name} was deleted from your account.`);
      }
      return true;
    } catch (error) {
      setNotice(error.message);
      return false;
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const text = draft.trim();
    if ((!text && !selectedFile) || !activeUser || sending) return;

    setSending(true);
    try {
      const { message } = await apiRequest(
        `/api/chats/${activeUser.id}/messages`,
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
        current.some((item) => item._id === message._id)
          ? current
          : [...current, message],
      );
      setChats((current) => {
        const previous = current.find(
          (chat) => chat.user.id === activeUser.id,
        );
        return [
          {
            user: activeUser,
            lastMessage: message,
            unreadCount: previous?.unreadCount || 0,
          },
          ...current.filter((chat) => chat.user.id !== activeUser.id),
        ];
      });
      setDraft("");
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setReplyingTo(null);
      setSelectedMessageId(null);
      setNotice("");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSending(false);
    }
  }

  async function toggleRecording() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setNotice("Voice recording is not supported by this browser.");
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
      setNotice("");
    } catch (error) {
      setNotice(error.message || "Microphone access was not allowed.");
    }
  }

  const formatRecordingDuration = (seconds) => `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

  function insertEmoji(emoji) {
    const input = messageInputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    const nextDraft = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    setDraft(nextDraft);
    setEmojiPickerOpen(false);
    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      const cursor = start + emoji.length;
      input.setSelectionRange(cursor, cursor);
    });
  }

  async function updateMessageReaction(message, emoji) {
    try {
      const { message: updated } = await apiRequest(`/api/messages/direct/${message._id}/reactions`, {
        token,
        method: "PUT",
        body: JSON.stringify({ emoji }),
      });
      setMessages((current) => current.map((item) => item._id === updated._id ? updated : item));
    } catch (error) { setNotice(error.message); }
  }

  async function deleteMessage(message, scope) {
    try {
      const { message: updated } = await apiRequest(`/api/messages/direct/${message._id}`, {
        token,
        method: "DELETE",
        body: JSON.stringify({ scope }),
      });
      if (scope === "me") setMessages((current) => current.filter((item) => item._id !== message._id));
      else setMessages((current) => current.map((item) => item._id === updated._id ? updated : item));
      setSelectedMessageId(null);
    } catch (error) { setNotice(error.message); }
  }

  async function forwardMessageTo(message, recipient) {
    try {
      const { message: forwarded } = await apiRequest("/api/messages/forward", {
        token,
        method: "POST",
        body: JSON.stringify({ source: { type: "direct", messageId: message._id }, target: { type: "direct", id: recipient.id } }),
      });
      setChats((current) => {
        const previous = current.find((chat) => chat.user.id === recipient.id);
        return [{ user: recipient, lastMessage: forwarded, unreadCount: previous?.unreadCount || 0 }, ...current.filter((chat) => chat.user.id !== recipient.id)];
      });
      setForwardingMessage(null);
      setSelectedMessageId(null);
      setNotice(`Forwarded to ${recipient.name}.`);
    } catch (error) { setNotice(error.message); }
  }

  async function loadOlderMessages() {
    if (!token || !activeUserId || !hasMoreMessages || !messageCursor || loadingOlder) {
      return;
    }

    const container = messageAreaRef.current;
    const requestedUserId = activeUserId;
    if (container) {
      scrollRestorationRef.current = {
        height: container.scrollHeight,
        top: container.scrollTop,
      };
    }
    setLoadingOlder(true);

    try {
      const query = new URLSearchParams({
        before: messageCursor,
        limit: "50",
      });
      const data = await apiRequest(
        `/api/chats/${requestedUserId}/messages?${query}`,
        { token },
      );
      if (activeUserRef.current?.id !== requestedUserId) return;
      setMessages((current) => {
        const existingIds = new Set(current.map((message) => message._id));
        return [
          ...(data.messages || []).filter(
            (message) => !existingIds.has(message._id),
          ),
          ...current,
        ];
      });
      setHasMoreMessages(Boolean(data.hasMore));
      setMessageCursor(data.nextBefore || null);
    } catch (error) {
      scrollRestorationRef.current = null;
      setNotice(error.message);
    } finally {
      setLoadingOlder(false);
    }
  }

  if (!session) {
    return (
      <AuthScreen
        onAuthenticated={authenticate}
      />
    );
  }

  return (
    <main
      className={`messenger${activeSection === "chats" && activeUser ? " messenger-chat-open" : ""}${activeSection !== "chats" ? " messenger-feature-open" : ""}${darkMode ? " dark-theme" : ""}`}
    >
      <CallOverlay ref={callOverlayRef} socket={socket} users={users} />
      <header className="app-header">
        <div className="app-brand">
          <span className="app-brand-icon"><AppIcon name="chat" size={22} /></span>
          <span>ChatFlow</span>
        </div>
        <div className="app-header-actions">
          <span className={`connection-indicator connection-${connection}`} title={connection} aria-label={`Connection ${connection}`} />
          <button
            type="button"
            className="icon-button theme-toggle"
            onClick={() => setDarkMode((current) => !current)}
            title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            <AppIcon name={darkMode ? "sun" : "moon"} />
          </button>
          <button
            type="button"
            className="icon-button settings-toggle"
            onClick={() => setProfileOpen(true)}
            title="Open profile and settings"
            aria-label="Open profile and settings"
          >
            <AppIcon name="gear" />
          </button>
          <button
            type="button"
            className="icon-button signout-button"
            onClick={signOut}
            title="Sign out"
            aria-label="Sign out"
          >
            <AppIcon name="logout" />
          </button>
        </div>
      </header>
      <aside className="sidebar">
        <header className="sidebar-header">
          <div className="sidebar-brand">
            <span className="brand-icon" aria-hidden="true">w</span>
            <span>whatsup</span>
          </div>
          <div className="sidebar-actions">
            <span className={`connection-indicator connection-${connection}`} title={connection} />
            <button
              type="button"
              className="icon-button theme-toggle"
              onClick={() => setDarkMode((current) => !current)}
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
              <AppIcon name={darkMode ? "sun" : "moon"} />
            </button>
            <button
              type="button"
              className="profile-menu-button"
              onClick={() => setProfileOpen(true)}
              title="Open your profile"
              aria-label="Open your profile"
            >
              <Avatar user={session.user} small />
            </button>
            <button
              type="button"
              className="icon-button signout-button"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
            >
              ↗
            </button>
          </div>
        </header>

        <div className="sidebar-welcome">
          <p className="sidebar-title">Chats</p>
          <h1>{session.user.name.split(" ")[0]} <span>✦</span></h1>
        </div>

        <nav className="section-tabs" aria-label="Main views">
          {[
            ["chats", "Chats"],
            ["status", "Status"],
            ["groups", "Groups"],
            ["communities", "Communities"],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={activeSection === value ? "section-tab-active" : ""}
              onClick={() => setActiveSection(value)}
            >
              {label}
            </button>
          ))}
        </nav>

        {activeSection === "chats" ? (
          <>
            <label className="search-box">
              <span aria-hidden="true">⌕</span>
              <input
                value={search}
                onChange={(event) => {
                  setLoadingUsers(true);
                  setSearch(event.target.value);
                }}
                placeholder="Search people to chat or add contacts"
                aria-label="Search contacts"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setLoadingUsers(true);
                    setSearch("");
                  }}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </label>
            <nav className="list-filters" aria-label="Filter chats">
              {[
                ["all", "All"],
                ["contacts", "Contacts"],
                ["unread", "Unread"],
                ["online", "Online"],
                ["archived", "Archived"],
                ["hidden", "Hidden"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={listFilter === value ? "filter-active" : ""}
                  onClick={() => setListFilter(value)}
                >
                  {label}
                </button>
              ))}
              <span className="contact-count">{visibleUsers.length}</span>
            </nav>
            <div className="contact-list">
              <div className="list-label">
                <span>
                  {search
                    ? "SEARCH RESULTS"
                    : listFilter === "contacts"
                      ? "SAVED CONTACTS"
                      : listFilter === "archived"
                        ? "ARCHIVED CHATS"
                        : listFilter === "hidden"
                          ? "HIDDEN CHATS"
                      : "MESSAGES & CONTACTS"}
                </span>
                <span className="list-label-line" />
              </div>
              {(loadingChats || loadingUsers || (listFilter === "contacts" && loadingContacts)) && (
                <p className="list-state">
                  {listFilter === "contacts" ? "Loading your contacts…" : "Loading your chats…"}
                </p>
              )}
              {!loadingChats &&
                !loadingUsers &&
                !(listFilter === "contacts" && loadingContacts) &&
                visibleUsers.length === 0 && (
                <p className="list-state">
                  {listFilter === "contacts" && contacts.length === 0
                    ? "No saved contacts yet. Search for a registered user and select + to add them."
                    : users.length
                      ? "No people match this view."
                      : "No other accounts yet. Invite a friend to create an account."}
                </p>
              )}
              {visibleUsers.map((user) => (
                <div className="contact-entry" key={user.id}>
                  <ChatItem
                    user={user}
                    chat={chatByUser.get(user.id)}
                    active={activeUser?.id === user.id}
                    onClick={() => {
                      setOpenChatMenuId(null);
                      if (listFilter === "archived") updateChatSetting(user, "unarchive");
                      if (listFilter === "hidden") updateChatSetting(user, "unhide");
                      setMessages([]);
                      setHasMoreMessages(false);
                      setMessageCursor(null);
                      setSelectedMessageId(null);
                      setReplyingTo(null);
                      setSelectedFile(null);
                      setForwardingMessage(null);
                      setContactInfoOpen(false);
                      scrollRestorationRef.current = null;
                      setActiveUser(user);
                      setChats((current) =>
                        current.map((chat) =>
                          chat.user.id === user.id
                            ? { ...chat, unreadCount: 0 }
                            : chat,
                        ),
                      );
                      setNotice("");
                    }}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      setOpenChatMenuId((current) => current === user.id ? null : user.id);
                    }}
                  />
                  {openChatMenuId === user.id && (
                    <div className="chat-options-menu" role="menu" aria-label={`${user.name} chat options`}>
                      <button type="button" role="menuitem" onClick={() => updateChatSetting(user, chatSettings[user.id]?.archived ? "unarchive" : "archive")}>
                        {chatSettings[user.id]?.archived ? "Unarchive chat" : "Archive chat"}
                      </button>
                      <button type="button" role="menuitem" onClick={() => updateChatSetting(user, chatSettings[user.id]?.hidden ? "unhide" : "hide")}>
                        {chatSettings[user.id]?.hidden ? "Show chat" : "Hide chat"}
                      </button>
                      <button type="button" role="menuitem" className="chat-option-delete" onClick={() => { setOpenChatMenuId(null); setPendingChatDelete(user); }}>
                        Delete chat
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className={`contact-action${contactIds.has(user.id) ? " contact-action-saved" : ""}`}
                    onClick={() => toggleContact(user)}
                    disabled={contactActionUserId !== null}
                    aria-label={`${contactIds.has(user.id) ? "Remove" : "Add"} ${user.name} ${contactIds.has(user.id) ? "from" : "to"} contacts`}
                    aria-pressed={contactIds.has(user.id)}
                    title={contactIds.has(user.id) ? "Remove contact" : "Add contact"}
                  >
                    {contactActionUserId === user.id
                      ? "…"
                      : contactIds.has(user.id)
                        ? "✓"
                        : "+"}
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="section-sidebar-note">
            <span aria-hidden="true">{activeSection === "status" ? "◉" : "◈"}</span>
            <h2>
              {activeSection === "status"
                ? "Your updates"
                : activeSection === "groups"
                  ? "Your group chats"
                  : "Your communities"}
            </h2>
            <p>
              {activeSection === "status"
                ? "Share a short text update that disappears after 24 hours."
                : activeSection === "groups"
                  ? "Create a private group chat and manage its members."
                  : "Create a community, add people, and start a group conversation."}
            </p>
            <button type="button" onClick={() => setActiveSection("chats")}>
              Back to chats
            </button>
            <FeatureSidebar
              section={activeSection}
              items={featureItems[activeSection] || []}
              loading={featureItemsLoading}
              onOpenGroup={(groupId) => {
                setCommunityGroupId(groupId);
                setActiveSection("groups");
              }}
              onOpenCommunity={(nextCommunityId) => {
                setCommunityId(nextCommunityId);
                setActiveSection("communities");
              }}
            />
          </div>
        )}

        <footer className="sidebar-footer">
          <span className="footer-lock" aria-hidden="true">⌑</span>
          <span>Conversations stay close.</span>
          <span className="footer-spark" aria-hidden="true">✦</span>
        </footer>
      </aside>

      <section className={`conversation${contactInfoOpen && activeUser ? " conversation-with-contact-info" : ""}`}>
        {activeSection === "status" ? (
          <StatusWorkspace
            token={token}
            currentUserId={currentUserId}
            currentUser={session.user}
            socket={socket}
            onBackToChats={() => setActiveSection("chats")}
          />
        ) : activeSection === "communities" ? (
          <CommunityWorkspace
            token={token}
            currentUserId={currentUserId}
            socket={socket}
            users={users}
            initialCommunityId={communityId}
            onBackToChats={() => setActiveSection("chats")}
            onOpenGroup={(groupId) => {
              setCommunityGroupId(groupId);
              setActiveSection("groups");
            }}
          />
        ) : activeSection === "groups" ? (
          <GroupChatsWorkspace
            token={token}
            currentUserId={currentUserId}
            socket={socket}
            users={users}
            initialGroupId={communityGroupId}
            onGroupCall={(group, video) => {
              const members = (group.members || []).map((member) => typeof member === "string" ? users.find((user) => user.id === member || user._id === member) : member).filter((member) => member && String(member.id || member._id) !== currentUserId).map((member) => ({ ...member, id: String(member.id || member._id), name: member.name || "Member" }));
              callOverlayRef.current?.startConference(members, video);
            }}
            onBackToChats={() => setActiveSection("chats")}
          />
        ) : activeUser ? (
          <>
          <header className="conversation-header">
              <button
                type="button"
                className="back-button"
                onClick={() => {
                  setSelectedMessageId(null);
                  setReplyingTo(null);
                  setSelectedFile(null);
                  setForwardingMessage(null);
                  setContactInfoOpen(false);
                  setActiveUser(null);
                }}
                aria-label="Back to contacts"
              >
                ←
              </button>
              <button type="button" className="contact-profile-avatar-button" onClick={() => setContactInfoOpen(true)} aria-label={`Open ${activeUser.name}'s contact info`}>
                <Avatar user={activeUser} showPresence />
              </button>
              <button type="button" className="conversation-person conversation-person-button" onClick={() => setContactInfoOpen(true)}>
                <h2>{activeUser.name}</h2>
                <p>{activeUser.isOnline ? "online now" : activeUser.email}</p>
              </button>
              <div className="conversation-actions">
                <button type="button" className="icon-button call-action" onClick={() => callOverlayRef.current?.startCall(activeUser, false)} disabled={!socket?.connected || isActiveUserBlocked} title={`Call ${activeUser.name}`} aria-label={`Voice call ${activeUser.name}`}>
                  <AppIcon name="phone" />
                </button>
                <button type="button" className="icon-button call-action" onClick={() => callOverlayRef.current?.startCall(activeUser, true)} disabled={!socket?.connected || isActiveUserBlocked} title={`Video call ${activeUser.name}`} aria-label={`Video call ${activeUser.name}`}>
                  <AppIcon name="video" />
                </button>
                <button type="button" className="icon-button call-action" onClick={() => callOverlayRef.current?.openConferencePicker(activeUser)} disabled={!socket?.connected || isActiveUserBlocked} title={`Start a conference call with ${activeUser.name}`} aria-label={`Start a conference call with ${activeUser.name}`}>
                  <AppIcon name="conference" />
                </button>
                <span className={`status-pill${connection === "connected" ? " status-online" : ""}`}>
                  <i /> {connection === "connected" ? "Live" : "Reconnecting"}
                </span>
                <button type="button" className="icon-button more-button" onClick={() => setContactInfoOpen(true)} title="Contact options" aria-label="Open contact options">
                  ⋯
                </button>
              </div>
            </header>

            <div className="message-area" ref={messageAreaRef}>
              <div className="day-divider"><span>YOUR CONVERSATION</span></div>
              {hasMoreMessages && (
                <button
                  type="button"
                  className="load-older-button"
                  onClick={loadOlderMessages}
                  disabled={loadingOlder}
                >
                  {loadingOlder ? "Loading earlier messages…" : "Load earlier messages"}
                </button>
              )}
              {messages.length === 0 ? (
                <div className="first-message">
                  <Avatar user={activeUser} />
                  <p>This is the beginning of your conversation with <b>{activeUser.name}</b>.</p>
                  <span>Say hello ✦</span>
                </div>
              ) : (
                <div className="message-list" aria-live="polite">
                  {messages.map((message) => {
                    const mine = userId(message.sender) === currentUserId;
                    return (
                      <article
                        key={message._id}
                        id={`message-${message._id}`}
                        className={`message-row${mine ? " message-row-mine" : ""}${selectedMessageId === message._id ? " message-row-selected" : ""}`}
                        onDoubleClick={() => setSelectedMessageId(message._id)}
                        onContextMenu={(event) => { event.preventDefault(); setSelectedMessageId(message._id); }}
                      >
                        <div className={`message-bubble${mine ? " message-bubble-mine" : ""}`}>
                          {message.forwarded && <span className="message-label">↗ Forwarded</span>}
                          {message.replyTo && (
                            <button className="reply-preview" type="button" onClick={() => document.getElementById(`message-${message.replyTo._id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
                              <strong>{message.replyTo.sender?.name || "Message"}</strong>
                              <span>{message.replyTo.deletedForEveryone ? "This message was deleted" : message.replyTo.text || message.replyTo.attachment?.fileName || "Attachment"}</span>
                            </button>
                          )}
                          {message.attachment && <MessageAttachment attachment={message.attachment} token={token} />}
                          {message.deletedForEveryone ? <p className="deleted-message">This message was deleted</p> : message.text && <p>{message.text}</p>}
                          {!!message.reactions?.length && (
                            <div className="message-reactions">
                              {message.reactions.map((reaction, index) => (
                                <button type="button" key={`${reaction.user?._id || reaction.user}-${index}`} onClick={() => updateMessageReaction(message, reaction.emoji)} title={reaction.user?.name || "Reaction"}>{reaction.emoji}</button>
                              ))}
                            </div>
                          )}
                          <time>
                            {formatTime(message.createdAt)}
                            {mine && (
                              <span className={message.readAt ? "read-check" : ""}>
                                {" "}✓✓
                              </span>
                            )}
                          </time>
                          {selectedMessageId === message._id && !message.deletedForEveryone && (
                            <div className="message-actions" onClick={(event) => event.stopPropagation()}>
                              <button type="button" onClick={() => { setReplyingTo(message); setSelectedMessageId(null); }}>Reply</button>
                              <button type="button" onClick={() => setForwardingMessage(message)}>Forward</button>
                              <span className="action-reactions">{["👍", "❤️", "😂", "😮", "😢", "🙏"].map((emoji) => <button type="button" key={emoji} onClick={() => { updateMessageReaction(message, emoji); setSelectedMessageId(null); }}>{emoji}</button>)}</span>
                              <button type="button" onClick={() => deleteMessage(message, "me")}>Delete for me</button>
                              {mine && <button type="button" onClick={() => deleteMessage(message, "everyone")}>Delete for everyone</button>}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {forwardingMessage && (
              <div className="dialog-backdrop" role="presentation" onClick={() => setForwardingMessage(null)}>
                <section className="forward-dialog" role="dialog" aria-modal="true" aria-labelledby="forward-title" onClick={(event) => event.stopPropagation()}>
                  <header><h2 id="forward-title">Forward message</h2><button type="button" onClick={() => setForwardingMessage(null)} aria-label="Close">×</button></header>
                  <p>Choose a conversation</p>
                  <div className="forward-list">{users.filter((user) => user.id !== currentUserId).map((user) => <button type="button" key={user.id} onClick={() => forwardMessageTo(forwardingMessage, user)}><Avatar user={user} small /><span>{user.name}</span><span>{user.email}</span></button>)}</div>
                </section>
              </div>
            )}
            {notice && <p className="inline-notice" role="alert">{notice}</p>}
            {(replyingTo || selectedFile) && <div className="composer-context">
              {replyingTo && <span><b>Replying to {userId(replyingTo.sender) === currentUserId ? "yourself" : activeUser.name}</b><small>{replyingTo.text || replyingTo.attachment?.fileName || "Attachment"}</small><button type="button" onClick={() => setReplyingTo(null)} aria-label="Cancel reply">×</button></span>}
              {selectedFile && <span><b>{selectedFile.name}</b><small>{Math.max(1, Math.round(selectedFile.size / 1024))} KB</small><button type="button" onClick={() => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} aria-label="Remove attachment">×</button></span>}
            </div>}
            {recording && <div className="group-recording-timer" role="status"><span /> Recording voice message <time>{formatRecordingDuration(recordingSeconds)}</time></div>}
            <form className="composer" onSubmit={sendMessage}>
              <button
                type="button"
                className="composer-tool"
                title="Attach photo, video, GIF, or file"
                aria-label="Attach photo, video, GIF, or file"
                onClick={() => fileInputRef.current?.click()}
              >
                ⊕
              </button>
              <input ref={fileInputRef} className="file-input-hidden" type="file" onChange={(event) => setSelectedFile(event.target.files?.[0] || null)} />
              <button type="button" className={`composer-tool group-mic-button${recording ? " recording-active" : ""}`} onClick={toggleRecording} disabled={isActiveUserBlocked} aria-label={recording ? "Stop voice recording" : "Record voice message"} title={recording ? `Stop recording · ${formatRecordingDuration(recordingSeconds)}` : "Record voice message"}>
                {recording ? <span className="group-stop-icon" aria-hidden="true" /> : <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" /></svg>}
              </button>
              <textarea
                ref={messageInputRef}
                value={draft}
                disabled={isActiveUserBlocked}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    sendMessage(event);
                  }
                }}
                placeholder="Write a message…"
                rows={1}
                maxLength={5000}
                aria-label="Message"
              />
              <span className="composer-hint">↵ to send</span>
              <div className="emoji-picker-wrap">
                <button type="button" className="composer-tool emoji-trigger" onClick={() => setEmojiPickerOpen((open) => !open)} aria-label="Choose emoji" aria-expanded={emojiPickerOpen} title="Choose emoji">
                  <AppIcon name="smile" />
                </button>
                {emojiPickerOpen && <div className="emoji-picker" role="group" aria-label="Emoji picker">
                  {["😀", "😂", "🥰", "😍", "😊", "😉", "😎", "😭", "😮", "😢", "🙏", "👍", "👎", "👏", "🎉", "❤️", "🔥", "✨", "💯", "🤝", "🤔", "😴", "☕", "🚀"].map((emoji) => (
                    <button type="button" key={emoji} onClick={() => insertEmoji(emoji)}>{emoji}</button>
                  ))}
                </div>}
              </div>
              <button
                type="submit"
                className="send-button"
                disabled={(!draft.trim() && !selectedFile) || sending || isActiveUserBlocked}
                aria-label="Send message"
              >
                {sending ? "…" : "➤"}
              </button>
            </form>
            {contactInfoOpen && <ContactInfoPanel
              key={activeUser.id}
              contact={activeUser}
              token={token}
              setting={chatSettings[activeUser.id] || {}}
              blocked={isActiveUserBlocked}
              onClose={() => setContactInfoOpen(false)}
              onSettingChange={(action, value) => updateChatSetting(activeUser, action, value)}
              onBlocked={(blocked) => setBlockedUsers((current) => {
                const next = new Set(current);
                if (blocked) next.add(activeUser.id);
                else next.delete(activeUser.id);
                return next;
              })}
              onCall={() => callOverlayRef.current?.startCall(activeUser, false)}
              onVideoCall={() => callOverlayRef.current?.startCall(activeUser, true)}
            />}
          </>
        ) : (
          <EmptyConversation />
        )}
      </section>
      {pendingChatDelete && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setPendingChatDelete(null)}>
          <section className="forward-dialog chat-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-chat-title" onClick={(event) => event.stopPropagation()}>
            <header><h2 id="delete-chat-title">Delete chat with {pendingChatDelete.name}?</h2><button type="button" onClick={() => setPendingChatDelete(null)} aria-label="Close">×</button></header>
            <p>This clears the conversation from your account. It won’t delete the other person’s copy.</p>
            <footer><button type="button" onClick={() => setPendingChatDelete(null)}>Cancel</button><button type="button" className="chat-option-delete" onClick={() => { const user = pendingChatDelete; setPendingChatDelete(null); updateChatSetting(user, "delete"); }}>Delete chat</button></footer>
          </section>
        </div>
      )}
      {profileOpen && (
        <ProfileDialog
          user={session.user}
          token={token}
          onClose={() => setProfileOpen(false)}
          onUpdated={updateProfile}
        />
      )}
    </main>
  );
}

export default App;
