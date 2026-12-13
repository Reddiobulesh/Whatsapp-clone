import { useEffect, useState } from "react";
import { apiRequest } from "../api";
import { MessageAttachment } from "./MessageControls";

function ContactInfoPanel({ contact, token, setting, blocked, onClose, onSettingChange, onBlocked, onCall, onVideoCall }) {
  const [profile, setProfile] = useState(contact);
  const [media, setMedia] = useState([]);
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest(`/api/contacts/users/${contact.id}/profile`, { token }),
      apiRequest(`/api/chats/${contact.id}/media`, { token }),
    ]).then(([profileData, mediaData]) => {
      if (!active) return;
      setProfile(profileData.profile || contact);
      setMedia(mediaData.media || []);
      setLinks(mediaData.links || []);
    }).catch((error) => {
      if (active) setNotice(error.message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [contact, token]);

  async function changeSetting(action, value) {
    setBusy(true);
    setNotice("");
    try {
      const saved = await onSettingChange(action, value);
      if (!saved) setNotice("Could not save this setting.");
    } finally { setBusy(false); }
  }

  async function changeBlock() {
    setBusy(true);
    setNotice("");
    try {
      const next = !blocked;
      await apiRequest(`/api/contacts/${contact.id}/block`, { token, method: "PATCH", body: JSON.stringify({ blocked: next }) });
      onBlocked(next);
      setNotice(next ? `${contact.name} is blocked.` : `${contact.name} is unblocked.`);
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }

  async function submitReport(event) {
    event.preventDefault();
    if (!reportReason || busy) return;
    setBusy(true);
    setNotice("");
    try {
      await apiRequest(`/api/contacts/${contact.id}/report`, { token, method: "POST", body: JSON.stringify({ reason: reportReason }) });
      setReportOpen(false);
      setReportReason("");
      setNotice("Your report was submitted for review.");
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }

  return (
    <aside className="contact-info-panel" aria-label={`${contact.name} contact info`}>
      <header className="contact-info-header"><button type="button" onClick={onClose} aria-label="Close contact info">×</button><strong>Contact info</strong></header>
      <div className="contact-info-scroll">
        <section className="contact-info-identity">
          <div className="contact-info-avatar">{profile.profilePicture ? <img src={profile.profilePicture} alt="" /> : <span>{profile.name?.slice(0, 1).toUpperCase()}</span>}</div>
          <h2>{profile.name}</h2>
          <p>{profile.isOnline ? "online" : profile.email}</p>
          <div className="contact-info-actions">
            <button type="button" disabled={blocked} onClick={onVideoCall} aria-label={`Video call ${profile.name}`} title="Video call"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg></button>
            <button type="button" disabled={blocked} onClick={onCall} aria-label={`Voice call ${profile.name}`} title="Voice call"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16.5v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 1.1 3.8 2 2 0 0 1 3.1 1.6h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L7 9.6a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z"/></svg></button>
          </div>
        </section>
        <section className="contact-info-section"><h3>About</h3><p>{profile.bio || `Hello! My name is ${profile.name}.`}</p></section>
        <section className="contact-info-section contact-media-section">
          <h3>Media, links and docs</h3>
          {loading ? <p className="contact-info-muted">Loading shared media…</p> : !media.length && !links.length ? <p className="contact-info-muted">No shared media yet.</p> : <>
            {!!media.length && <div className="contact-media-grid">{media.slice(0, 8).map((item) => <div className="contact-media-item" key={item._id}><MessageAttachment attachment={item.attachment} token={token} /></div>)}</div>}
            {!!links.length && <div className="contact-shared-links">{links.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer">{url}</a>)}</div>}
          </>}
        </section>
        <section className="contact-info-section contact-info-preferences">
          <label className="contact-setting-row"><span><b>Mute notifications</b><small>{setting.muted ? "Muted" : "Off"}</small></span><input type="checkbox" checked={Boolean(setting.muted)} disabled={busy} onChange={(event) => changeSetting(event.target.checked ? "mute" : "unmute")} /></label>
          <label className="contact-setting-row"><span><b>Disappearing messages</b><small>{({ 86400: "24 hours", 604800: "7 days", 7776000: "90 days" })[setting.disappearingSeconds] || "Off"}</small></span><select aria-label="Disappearing messages" value={setting.disappearingSeconds || 0} disabled={busy} onChange={(event) => changeSetting("disappearing", Number(event.target.value))}><option value={0}>Off</option><option value={86400}>24 hours</option><option value={604800}>7 days</option><option value={7776000}>90 days</option></select></label>
        </section>
        <section className="contact-info-safety">
          <button type="button" disabled={busy} onClick={changeBlock}>{blocked ? "Unblock" : "Block"} {profile.name}</button>
          <button type="button" disabled={busy} onClick={() => setReportOpen(true)}>Report {profile.name}</button>
        </section>
        {notice && <p className="contact-info-notice" role="status">{notice}</p>}
      </div>
      {reportOpen && <div className="report-dialog-backdrop" role="presentation" onClick={() => setReportOpen(false)}><form className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-contact-title" onSubmit={submitReport} onClick={(event) => event.stopPropagation()}>
        <h2 id="report-contact-title">Report {profile.name}</h2><p>Choose the reason that best describes the problem.</p>
        <select required value={reportReason} onChange={(event) => setReportReason(event.target.value)}><option value="">Select a reason</option><option value="spam">Spam</option><option value="harassment">Harassment</option><option value="inappropriate">Inappropriate content</option><option value="other">Other</option></select>
        <footer><button type="button" onClick={() => setReportOpen(false)}>Cancel</button><button type="submit" disabled={busy || !reportReason}>{busy ? "Sending…" : "Submit report"}</button></footer>
      </form></div>}
    </aside>
  );
}

export default ContactInfoPanel;
