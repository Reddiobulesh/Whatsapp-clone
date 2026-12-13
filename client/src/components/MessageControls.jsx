import { useEffect, useState } from "react";
import { API_URL, apiRequest } from "../api";

export function MessageAttachment({ attachment, token }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!attachment?.url) return undefined;
    let objectUrl;
    let active = true;
    fetch(`${API_URL}${attachment.url}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => {
        if (!response.ok) throw new Error("Attachment could not be loaded.");
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setSrc(objectUrl);
          setFailed(false);
        }
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment?.url, token]);

  if (failed) return <span className="attachment-loading">Attachment unavailable</span>;
  if (!src) return <span className="attachment-loading">Loading {attachment?.fileName}…</span>;
  if (attachment.mimeType?.startsWith("image/")) return <img className="message-image" src={src} alt={attachment.fileName} />;
  if (attachment.mimeType?.startsWith("video/")) return <video className="message-video" src={src} controls />;
  if (attachment.mimeType?.startsWith("audio/")) return <audio className="message-audio" src={src} controls />;
  return <a className="message-file" href={src} download={attachment.fileName}><span aria-hidden="true">📎</span><span>{attachment.fileName}<small>{Math.max(1, Math.round(attachment.size / 1024))} KB</small></span></a>;
}

const reactions = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export default function MessageControls({
  message,
  type,
  token,
  currentUserId,
  selected,
  forwardTargets,
  onReply,
  onChange,
  onDelete,
  onError,
  onDismiss,
  canPin = false,
}) {
  const [forwardOpen, setForwardOpen] = useState(false);
  const mine = String(message.sender?._id || message.sender?.id || message.sender) === currentUserId;
  const canDeleteForEveryone = message.isMine ?? mine;

  async function react(emoji) {
    try {
      const data = await apiRequest(`/api/messages/${type}/${message._id}/reactions`, {
        token, method: "PUT", body: JSON.stringify({ emoji }),
      });
      onChange(data.message);
      onDismiss();
    } catch (error) { onError(error.message); }
  }

  async function remove(scope) {
    try {
      const data = await apiRequest(`/api/messages/${type}/${message._id}`, {
        token, method: "DELETE", body: JSON.stringify({ scope }),
      });
      onDelete(data.message, scope);
      onDismiss();
    } catch (error) { onError(error.message); }
  }

  async function forward(target) {
    try {
      await apiRequest("/api/messages/forward", {
        token,
        method: "POST",
        body: JSON.stringify({ source: { type, messageId: message._id }, target }),
      });
      setForwardOpen(false);
      onDismiss();
    } catch (error) { onError(error.message); }
  }

  async function togglePin() {
    try {
      const data = await apiRequest(`/api/messages/${type}/${message._id}/pin`, {
        token, method: "PUT", body: JSON.stringify({ pinned: !message.pinned }),
      });
      onChange(data.message);
      onDismiss();
    } catch (error) { onError(error.message); }
  }

  if (!selected || message.deletedForEveryone) return null;
  return (
    <div className="message-actions" onClick={(event) => event.stopPropagation()}>
      <button type="button" onClick={() => onReply(message)}>Reply</button>
      <button type="button" onClick={() => setForwardOpen(true)}>Forward</button>
      {type === "group" && canPin && <button type="button" onClick={togglePin}>{message.pinned ? "Unpin" : "Pin"}</button>}
      <span className="action-reactions">{reactions.map((emoji) => <button type="button" key={emoji} onClick={() => react(emoji)}>{emoji}</button>)}</span>
      <button type="button" onClick={() => remove("me")}>Delete for me</button>
      {canDeleteForEveryone && <button type="button" onClick={() => remove("everyone")}>Delete for everyone</button>}
      {forwardOpen && <div className="dialog-backdrop" role="presentation" onClick={() => setForwardOpen(false)}><section className="forward-dialog" role="dialog" aria-modal="true" aria-label="Forward message" onClick={(event) => event.stopPropagation()}><header><h2>Forward message</h2><button type="button" onClick={() => setForwardOpen(false)} aria-label="Close">×</button></header><p>Choose a conversation</p><div className="forward-list">{forwardTargets.map((item) => <button type="button" key={item.key} onClick={() => forward(item.target)}><span>{item.label}</span><span>{item.detail}</span></button>)}</div></section></div>}
    </div>
  );
}
