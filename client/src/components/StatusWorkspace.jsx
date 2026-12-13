import { useCallback, useEffect, useMemo, useState } from "react";
import { API_URL, apiRequest } from "../api";

const REACTIONS = ["❤️", "😂", "😮", "😢", "👍", "🙏"];

const gradients = {
  forest: "linear-gradient(135deg, #16734d, #63a66d)",
  ocean: "linear-gradient(135deg, #1e6091, #48a9c5)",
  sunset: "linear-gradient(135deg, #c4573b, #e5a24f)",
  plum: "linear-gradient(135deg, #6d3f77, #b7678d)",
  midnight: "linear-gradient(135deg, #1e293b, #475569)",
};

const nameInitial = (name = "?") => name.trim().slice(0, 1).toUpperCase() || "?";
const isMine = (status, currentUserId) => String(status.user?.id) === String(currentUserId);

function relativeTime(value) {
  if (!value) return "Just now";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function StatusMedia({ attachment, token }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (!attachment?.url) return undefined;
    let objectUrl = "";
    let active = true;
    fetch(`${API_URL}${attachment.url}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => {
        if (!response.ok) throw new Error("Status media is no longer available.");
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment?.url, token]);

  if (!src) return <small>Loading media…</small>;
  if (attachment.mimeType?.startsWith("video/")) return <video className="message-video" src={src} controls />;
  return <img className="message-image" src={src} alt={attachment.fileName || "Status attachment"} />;
}

function StatusWorkspace({ token, currentUserId, socket, onBackToChats }) {
  const [statuses, setStatuses] = useState([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [gradient, setGradient] = useState("forest");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const upsert = useCallback((nextStatus) => {
    if (!nextStatus?.id) return;
    setStatuses((current) => {
      const exists = current.some((status) => status.id === nextStatus.id);
      return exists
        ? current.map((status) => status.id === nextStatus.id ? { ...status, ...nextStatus } : status)
        : [...current, nextStatus];
    });
  }, []);

  const refreshStatuses = useCallback(async () => {
    const data = await apiRequest("/api/statuses?limit=250", { token });
    setStatuses(data.statuses || []);
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      refreshStatuses().catch((requestError) => setError(requestError.message));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshStatuses]);

  useEffect(() => {
    if (!socket) return undefined;
    const removeStatus = ({ statusId }) => setStatuses((current) => current.filter((status) => status.id !== statusId));
    socket.on("status:new", upsert);
    socket.on("status:updated", upsert);
    socket.on("status:deleted", removeStatus);
    return () => {
      socket.off("status:new", upsert);
      socket.off("status:updated", upsert);
      socket.off("status:deleted", removeStatus);
    };
  }, [socket, upsert]);

  const people = useMemo(() => {
    const grouped = new Map();
    for (const status of statuses) {
      const id = status.user?.id || status.id;
      const existing = grouped.get(id) || { user: status.user, updates: [] };
      existing.updates.push(status);
      grouped.set(id, existing);
    }
    return [...grouped.values()].sort((left, right) => Number(isMine(right.updates[0], currentUserId)) - Number(isMine(left.updates[0], currentUserId)));
  }, [currentUserId, statuses]);

  async function createStatus(event) {
    event.preventDefault();
    if (!text.trim() && !file) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.append("text", text.trim());
      body.append("backgroundGradient", gradient);
      if (file) body.append("file", file);
      const data = await apiRequest("/api/statuses", { token, method: "POST", body });
      upsert(data.status);
      setText("");
      setFile(null);
      setNotice("Your status is live for 24 hours.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function viewStatus(status) {
    if (isMine(status, currentUserId) || status.viewedByMe) return;
    try {
      const data = await apiRequest(`/api/statuses/${status.id}/view`, { token, method: "POST" });
      upsert(data.status);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function react(status, emoji) {
    setError("");
    try {
      const data = await apiRequest(`/api/statuses/${status.id}/reaction`, {
        token,
        method: "PUT",
        body: JSON.stringify({ emoji: status.myReaction === emoji ? null : emoji }),
      });
      upsert(data.status);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteStatus(status) {
    if (!window.confirm("Delete this status update?")) return;
    try {
      await apiRequest(`/api/statuses/${status.id}`, { token, method: "DELETE" });
      setStatuses((current) => current.filter((item) => item.id !== status.id));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <section className="feature-workspace status-workspace" aria-label="Status updates">
      <header className="feature-header">
        <div>
          <p className="eyebrow">STATUS</p>
          <h2>Share an update</h2>
          <p>Updates disappear after 24 hours and are visible according to your privacy settings.</p>
        </div>
        <button className="feature-back" type="button" onClick={onBackToChats}>Back to chats</button>
      </header>

      <form className="status-composer" onSubmit={createStatus}>
        <label>
          What&apos;s on your mind?
          <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={280} placeholder="Share a short update…" />
        </label>
        <label>
          Add a photo or video (optional)
          <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={(event) => setFile(event.target.files?.[0] || null)} />
        </label>
        <label>
          Text background
          <select value={gradient} onChange={(event) => setGradient(event.target.value)}>
            {Object.keys(gradients).map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
          </select>
        </label>
        <div className="status-composer-footer">
          <span>{file ? file.name : `${text.length}/280 characters`}</span>
          <button className="primary-button" disabled={busy || (!text.trim() && !file)}>{busy ? "Posting…" : "Post status"}</button>
        </div>
      </form>

      {error && <p className="workspace-error" role="alert">{error}</p>}
      {notice && <p className="workspace-notice" role="status">{notice}</p>}

      <div className="status-feed">
        <h3>Recent updates</h3>
        {!people.length && <p className="workspace-empty">No updates yet. Be the first to share one.</p>}
        {people.map(({ user, updates }) => (
          <article className="status-person" key={user?.id || updates[0].id}>
            <header>
              <span className="status-person-avatar">
                {user?.profilePicture ? <img src={user.profilePicture} alt="" /> : nameInitial(user?.name)}
              </span>
              <div><strong>{isMine(updates[0], currentUserId) ? "My status" : user?.name || "Contact"}</strong><span>{updates.length} update{updates.length === 1 ? "" : "s"}</span></div>
            </header>
            <div className="status-updates">
              {updates.map((status) => {
                const mine = isMine(status, currentUserId);
                return (
                  <div className="status-update-card" key={status.id}>
                    <button
                      type="button"
                      className={`status-update${status.viewedByMe ? " status-update-viewed" : ""}`}
                      style={status.type === "text" ? { color: status.textColor, background: gradients[status.backgroundGradient] || status.backgroundColor } : undefined}
                      onClick={() => viewStatus(status)}
                    >
                      {status.text && <span>{status.text}</span>}
                      {status.attachment && <StatusMedia attachment={status.attachment} token={token} />}
                      <small>{relativeTime(status.createdAt)} · {status.viewCount} view{status.viewCount === 1 ? "" : "s"}</small>
                    </button>
                    {mine ? (
                      <div className="status-owner-actions">
                        <details><summary>{status.viewCount} viewer{status.viewCount === 1 ? "" : "s"}</summary><ul>{status.viewers?.map((viewer) => <li key={viewer.id}>{viewer.name}</li>) || <li>No views yet</li>}</ul></details>
                        <button type="button" className="status-delete-button" onClick={() => deleteStatus(status)}>Delete</button>
                      </div>
                    ) : (
                      <div className="status-reactions">
                        {REACTIONS.map((emoji) => {
                          const count = status.reactions?.find((reaction) => reaction.emoji === emoji)?.count || 0;
                          return <button type="button" key={emoji} className={status.myReaction === emoji ? "status-reaction-active" : ""} onClick={() => react(status, emoji)}>{emoji}{count ? ` ${count}` : ""}</button>;
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default StatusWorkspace;
