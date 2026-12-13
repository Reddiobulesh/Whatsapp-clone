import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../api";
import { MessageAttachment } from "./MessageControls";

const FILTERS = [
  ["all", "All"],
  ["admin", "Managed"],
  ["member", "Joined"],
];
const TABS = [
  ["overview", "Overview"],
  ["announcements", "Announcements"],
  ["groups", "Groups"],
  ["people", "People"],
  ["settings", "Settings"],
];
const SETTINGS = [
  [
    "announcementEnabled",
    "Enable announcements",
    "Keep a read-only updates channel for the community.",
  ],
  [
    "joinApprovalRequired",
    "Approve new members",
    "Require an admin to approve requests to join.",
  ],
  [
    "allowMemberInvites",
    "Let members invite people",
    "Members can send community invitations.",
  ],
  [
    "allowMemberReactions",
    "Allow announcement reactions",
    "Members can react to announcement posts.",
  ],
  [
    "allowAdminsToManageSettings",
    "Let admins manage settings",
    "Community admins can update these controls.",
  ],
];

function Icon({ name, size = 18 }) {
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
  if (name === "plus")
    return (
      <svg {...common}>
        <path d="M12 5v14M5 12h14" />
      </svg>
    );
  if (name === "search")
    return (
      <svg {...common}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </svg>
    );
  if (name === "bell")
    return (
      <svg {...common}>
        <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
    );
  if (name === "back")
    return (
      <svg {...common}>
        <path d="m14 5-7 7 7 7" />
        <path d="M7 12h13" />
      </svg>
    );
  if (name === "close")
    return (
      <svg {...common}>
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    );
  if (name === "group")
    return (
      <svg {...common}>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-1a6 6 0 0 1 12 0v1" />
        <circle cx="18" cy="9" r="2" />
        <path d="M17 14a5 5 0 0 1 4 5v1" />
      </svg>
    );
  if (name === "chat")
    return (
      <svg {...common}>
        <path d="M20 11.5a8 8 0 0 1-8 8 8.6 8.6 0 0 1-3.6-.8L4 20l1.3-4.2A8 8 0 1 1 20 11.5Z" />
      </svg>
    );
  if (name === "link")
    return (
      <svg {...common}>
        <path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
        <path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1" />
      </svg>
    );
  if (name === "send")
    return (
      <svg {...common}>
        <path d="m4 4 17 8-17 8 3-8-3-8Z" />
        <path d="M7 12h14" />
      </svg>
    );
  if (name === "paperclip")
    return (
      <svg {...common}>
        <path d="m20.5 11.5-8.9 8.9a5 5 0 0 1-7.1-7.1l9.2-9.2a3.5 3.5 0 1 1 5 5L9.5 18.3a2 2 0 1 1-2.8-2.8l8.5-8.5" />
      </svg>
    );
  if (name === "pin")
    return (
      <svg {...common}>
        <path d="m14 4 6 6-3 1-4 4-1 4-2-2 4-4 1-3-6-6 5 0Z" />
        <path d="m7 17-3 3" />
      </svg>
    );
  if (name === "edit")
    return (
      <svg {...common}>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
      </svg>
    );
  if (name === "arrow")
    return (
      <svg {...common}>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </svg>
    );
  return null;
}

function initials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?"
  );
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString())
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function CommunityLogo({ size = 22 }) {
  return (
    <svg
      className="community-avatar-logo"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="24" cy="14" r="6" fill="currentColor" opacity=".96" />
      <circle cx="13" cy="25" r="4.5" fill="currentColor" opacity=".72" />
      <circle cx="35" cy="25" r="4.5" fill="currentColor" opacity=".72" />
      <path
        d="M8 39c.8-6.3 6.2-10.5 12.3-10.5h7.4C33.8 28.5 39.2 32.7 40 39"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CommunityAvatar({ community, small = false, hero = false }) {
  const className = `community-avatar${small ? " community-avatar-small" : ""}${hero ? " community-avatar-hero" : ""}`;
  return (
    <span className={className}>
      {community?.communityImage ? (
        <img src={community.communityImage} alt="" />
      ) : hero ? (
        <CommunityLogo size={42} />
      ) : (
        initials(community?.name || "Community")
      )}
    </span>
  );
}

function PersonAvatar({ person }) {
  return (
    <span className="community-member-avatar">
      {person?.profilePicture ? (
        <img src={person.profilePicture} alt="" />
      ) : (
        initials(person?.name || "Member")
      )}
    </span>
  );
}

function Modal({ title, children, onClose, wide = false }) {
  return (
    <div
      className="community-modal-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className={`community-modal${wide ? " community-modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="community-modal-header">
          <h2>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function GroupCard({
  group,
  onOpen,
  canManage = false,
  busy = "",
  onPin,
  onUnlink,
}) {
  return (
    <article className="community-group-card">
      <button
        type="button"
        className="community-group-main"
        onClick={() => onOpen?.(group.id)}
      >
        <CommunityAvatar
          community={{ name: group.name, communityImage: group.profilePicture }}
          small
        />
        <span>
          <strong>
            {group.name}
            {group.isAnnouncement && " · Announcements"}
          </strong>
          <small>{group.memberCount} members</small>
          <em>
            {group.lastMessage?.text || group.description || "No messages yet"}
          </em>
        </span>
      </button>
      <aside>
        {group.pinned && <i title="Pinned">★ Pinned</i>}
        {group.unreadCount > 0 && <b>{group.unreadCount}</b>}
      </aside>
      {canManage && (
        <footer className="community-group-actions">
          <button
            type="button"
            disabled={busy === `group-pin-${group.id}`}
            onClick={() => onPin(group)}
          >
            {group.pinned ? "Unpin" : "Pin"}
          </button>
          <button
            type="button"
            className="danger-text"
            disabled={busy === `unlink-${group.id}`}
            onClick={() => onUnlink(group)}
          >
            Remove
          </button>
        </footer>
      )}
    </article>
  );
}

function AnnouncementCard({
  message,
  canManage,
  busy,
  currentUserId,
  token,
  onReact,
  onPin,
}) {
  const reactionCount = (emoji) =>
    (message.reactions || []).filter((reaction) => reaction.emoji === emoji)
      .length;
  const myReaction = (message.reactions || []).find(
    (reaction) =>
      String(reaction.user?.id || reaction.user?._id || reaction.user) ===
      currentUserId,
  )?.emoji;
  return (
    <article
      className={`announcement-card${message.pinned ? " announcement-card-pinned" : ""}`}
    >
      <header>
        <PersonAvatar person={message.sender} />
        <span>
          <strong>{message.sender?.name || "Community admin"}</strong>
          <time>
            {message.pinned && (
              <i>
                <Icon name="pin" size={11} /> Pinned
              </i>
            )}
            {formatDate(message.createdAt)}
          </time>
        </span>
        {canManage && (
          <button
            type="button"
            disabled={busy === `pin-${message._id}`}
            onClick={() => onPin(message)}
          >
            {message.pinned ? "Unpin" : "Pin"}
          </button>
        )}
      </header>
      {message.text && <p>{message.text}</p>}
      {message.attachment && (
        <div className="announcement-media">
          <MessageAttachment attachment={message.attachment} token={token} />
        </div>
      )}
      <footer>
        {["👍", "❤️", "😂", "🙏"].map((emoji) => (
          <button
            type="button"
            key={emoji}
            className={myReaction === emoji ? "status-reaction-active" : ""}
            disabled={busy === `reaction-${message._id}`}
            onClick={() => onReact(message, emoji)}
          >
            {emoji}
            {reactionCount(emoji) ? ` ${reactionCount(emoji)}` : ""}
          </button>
        ))}
      </footer>
    </article>
  );
}

function CreateCommunityModal({
  form,
  busy,
  imageInput,
  onChange,
  onImage,
  onSubmit,
  onClose,
  users,
  currentUserId,
}) {
  const people = users.filter(
    (person) => String(person.id || person._id) !== currentUserId,
  );
  return (
    <Modal title="Create a community" onClose={onClose} wide>
      <form onSubmit={onSubmit}>
        <div className="community-form-grid">
          <label
            className="community-image-picker"
            onClick={() => imageInput.current?.click()}
          >
            {form.communityImage ? (
              <CommunityAvatar
                community={{
                  name: form.name,
                  communityImage: form.communityImage,
                }}
                hero
              />
            ) : (
              <>
                <Icon name="plus" size={23} />
                <span>Add a community image</span>
              </>
            )}
            <input
              ref={imageInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(event) => onImage(event.target.files?.[0])}
            />
          </label>
          <label>
            Community name
            <input
              value={form.name}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
              maxLength={80}
              required
              autoFocus
            />
          </label>
          <label>
            Category
            <input
              value={form.category}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  category: event.target.value,
                }))
              }
              maxLength={40}
              required
            />
          </label>
          <label>
            About this community
            <textarea
              value={form.description}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              maxLength={300}
              rows={3}
              placeholder="What brings this community together?"
            />
          </label>
          <label>
            Privacy
            <select
              value={form.privacy}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  privacy: event.target.value,
                }))
              }
            >
              <option value="private">Private</option>
              <option value="invite_only">Invite only</option>
              <option value="public">Public</option>
            </select>
          </label>
          <label>
            Start with people
            <select
              multiple
              value={form.memberIds}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  memberIds: [...event.target.selectedOptions].map(
                    (option) => option.value,
                  ),
                }))
              }
            >
              {people.map((person) => (
                <option
                  key={person.id || person._id}
                  value={person.id || person._id}
                >
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <footer className="community-modal-footer">
          <button
            type="button"
            className="community-secondary"
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="submit" className="community-primary" disabled={busy}>
            {busy ? "Creating..." : "Create community"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function PeoplePicker({
  title,
  people,
  selected,
  busy,
  onToggle,
  onClose,
  onSubmit,
  submitLabel,
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="community-invite-dialog">
          {people.length ? (
            people.map((person) => {
              const id = String(person.id || person._id);
              return (
                <article key={id}>
                  <PersonAvatar person={person} />
                  <span>
                    <strong>{person.name}</strong>
                    <small>{person.email}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={selected.includes(id)}
                    onChange={() => onToggle(id)}
                    aria-label={`Select ${person.name}`}
                  />
                </article>
              );
            })
          ) : (
            <p className="community-muted">
              Everyone available is already part of this community.
            </p>
          )}
        </div>
        <footer className="community-modal-footer">
          <button
            type="button"
            className="community-secondary"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="community-primary"
            disabled={!selected.length || busy}
          >
            {busy ? "Saving..." : submitLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function SettingsModal({
  form,
  busy,
  imageInput,
  onChange,
  onImage,
  onClose,
  onSubmit,
}) {
  return (
    <Modal title="Community settings" onClose={onClose} wide>
      <form className="community-settings-editor" onSubmit={onSubmit}>
        <label>
          Community name
          <input
            value={form.name}
            onChange={(event) =>
              onChange((current) => ({ ...current, name: event.target.value }))
            }
            maxLength={80}
            required
          />
        </label>
        <label>
          Category
          <input
            value={form.category}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                category: event.target.value,
              }))
            }
            maxLength={40}
            required
          />
        </label>
        <label>
          Description
          <textarea
            value={form.description}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                description: event.target.value,
              }))
            }
            maxLength={300}
            rows={3}
          />
        </label>
        <label>
          Privacy
          <select
            value={form.privacy}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                privacy: event.target.value,
              }))
            }
          >
            <option value="private">Private</option>
            <option value="invite_only">Invite only</option>
            <option value="public">Public</option>
          </select>
        </label>
        <label>
          Community image
          <button
            type="button"
            className="community-secondary"
            onClick={() => imageInput.current?.click()}
          >
            {form.communityImage ? "Change image" : "Add image"}
          </button>
          <input
            ref={imageInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(event) => onImage(event.target.files?.[0])}
          />
        </label>
        {SETTINGS.map(([key, label, description]) => (
          <label className="community-switch" key={key}>
            <input
              type="checkbox"
              checked={Boolean(form.settings?.[key])}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  settings: {
                    ...current.settings,
                    [key]: event.target.checked,
                  },
                }))
              }
            />
            <span>
              <strong>{label}</strong>
              <small>{description}</small>
            </span>
          </label>
        ))}
        <footer className="community-modal-footer">
          <button
            type="button"
            className="community-secondary"
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="submit" className="community-primary" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function NotificationsModal({ notifications, busy, onRead, onClose }) {
  return (
    <Modal title="Community updates" onClose={onClose}>
      <div className="community-notifications">
        {notifications.length ? (
          notifications.map((item) => (
            <article key={item.id} className={item.readAt ? "" : "unread"}>
              <CommunityAvatar community={item.community} small />
              <span>
                <strong>{item.community?.name || "Community update"}</strong>
                <p>{item.text}</p>
                <small>{formatDate(item.createdAt)}</small>
              </span>
            </article>
          ))
        ) : (
          <p className="community-muted">You are all caught up.</p>
        )}
      </div>
      <footer className="community-modal-footer">
        <button type="button" className="community-secondary" onClick={onClose}>
          Close
        </button>
        {notifications.some((item) => !item.readAt) && (
          <button
            type="button"
            className="community-primary"
            disabled={busy}
            onClick={onRead}
          >
            {busy ? "Marking..." : "Mark all read"}
          </button>
        )}
      </footer>
    </Modal>
  );
}

function CommunityWorkspace({
  token,
  currentUserId,
  socket,
  users = [],
  onBackToChats,
  onOpenGroup,
  initialCommunityId = null,
}) {
  const [communities, setCommunities] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [community, setCommunity] = useState(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [announcements, setAnnouncements] = useState([]);
  const [announcementSearch, setAnnouncementSearch] = useState("");
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [announcementFile, setAnnouncementFile] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [joinRequests, setJoinRequests] = useState([]);
  const [availableGroups, setAvailableGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    category: "General",
    privacy: "private",
    communityImage: "",
    memberIds: [],
  });
  const [newGroup, setNewGroup] = useState({ name: "", description: "" });
  const [settingsForm, setSettingsForm] = useState(null);
  const [selectedPeople, setSelectedPeople] = useState([]);
  const [inviteMemberId, setInviteMemberId] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const createImageInput = useRef(null);
  const settingsImageInput = useRef(null);
  const announcementFileInput = useRef(null);
  const openedInitialCommunityIdRef = useRef(null);

  const loadCommunities = useCallback(async () => {
    const params = new URLSearchParams({ filter });
    if (search.trim()) params.set("q", search.trim());
    const data = await apiRequest(`/api/communities?${params}`, { token });
    return data.communities || [];
  }, [filter, search, token]);

  const refreshCommunities = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true);
      try {
        const items = await loadCommunities();
        setCommunities(items);
        setSelectedId((current) =>
          items.some((item) => item.id === current)
            ? current
            : items[0]?.id || null,
        );
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [loadCommunities],
  );

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiRequest("/api/communities/notifications", {
        token,
      });
      setNotifications(data.notifications || []);
    } catch {
      // Notifications should not keep the workspace from loading.
    }
  }, [token]);

  const loadInvitations = useCallback(async () => {
    try {
      const data = await apiRequest("/api/communities/invitations", { token });
      setInvitations(data.received || []);
    } catch {
      // Invitations are non-blocking UI enhancements.
    }
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => refreshCommunities(),
      search ? 250 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [refreshCommunities, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadNotifications();
      loadInvitations();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInvitations, loadNotifications]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => {
      refreshCommunities({ quiet: true });
      loadNotifications();
      loadInvitations();
    };
    socket.on("communities:updated", refresh);
    socket.on("community:updated", refresh);
    socket.on("community:created", refresh);
    socket.on("community:notifications", loadNotifications);
    socket.on("community:invitations", loadInvitations);
    return () => {
      socket.off("communities:updated", refresh);
      socket.off("community:updated", refresh);
      socket.off("community:created", refresh);
      socket.off("community:notifications", loadNotifications);
      socket.off("community:invitations", loadInvitations);
    };
  }, [loadInvitations, loadNotifications, refreshCommunities, socket]);

  const refreshDetail = useCallback(
    async (communityId = selectedId) => {
      if (!communityId) return null;
      setDetailLoading(true);
      try {
        const data = await apiRequest(`/api/communities/${communityId}`, {
          token,
        });
        setCommunity(data.community || null);
        return data.community || null;
      } catch (requestError) {
        setError(requestError.message);
        return null;
      } finally {
        setDetailLoading(false);
      }
    },
    [selectedId, token],
  );

  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      setDetailLoading(true);
      apiRequest(`/api/communities/${selectedId}`, { token })
        .then((data) => {
          if (active) setCommunity(data.community || null);
        })
        .catch((requestError) => {
          if (active) setError(requestError.message);
        })
        .finally(() => {
          if (active) setDetailLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selectedId, token]);

  useEffect(() => {
    if (
      !initialCommunityId ||
      openedInitialCommunityIdRef.current === initialCommunityId
    )
      return;
    if (!communities.some((item) => item.id === initialCommunityId)) return;
    const timer = window.setTimeout(() => {
      openedInitialCommunityIdRef.current = initialCommunityId;
      setSelectedId(initialCommunityId);
      setActiveTab("overview");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [communities, initialCommunityId]);

  // Announcements have their own tab; only member discussion groups belong here.
  const communityGroups = useMemo(() => community?.groups || [], [community]);
  const nonMembers = useMemo(() => {
    const memberIds = new Set(
      (community?.members || []).map((member) => String(member.id)),
    );
    return users.filter(
      (user) =>
        !memberIds.has(String(user.id || user._id)) &&
        String(user.id || user._id) !== currentUserId,
    );
  }, [community, currentUserId, users]);
  const unreadNotificationCount = notifications.filter(
    (item) => !item.readAt,
  ).length;
  const canManage = Boolean(community?.isAdmin);
  const canEditSettings = Boolean(
    community?.isOwner || community?.settings?.allowAdminsToManageSettings,
  );

  const updateCommunity = useCallback(
    async (payload, successMessage) => {
      if (!community) return null;
      const data = await apiRequest(`/api/communities/${community.id}`, {
        token,
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setCommunity(data.community);
      if (successMessage) setNotice(successMessage);
      await refreshCommunities({ quiet: true });
      return data.community;
    },
    [community, refreshCommunities, token],
  );

  function chooseCommunity(id) {
    setSelectedId(id);
    setActiveTab("overview");
    setError("");
    setNotice("");
  }
  function closeModal() {
    setModal(null);
    setSelectedPeople([]);
    setInviteMemberId("");
    setInviteLink("");
  }

  async function readImage(file, setValue) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 1.5 * 1024 * 1024) {
      setError("Choose a PNG, JPG, WEBP, or GIF image under 1.5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setValue(String(reader.result || ""));
    reader.onerror = () => setError("The image could not be read.");
    reader.readAsDataURL(file);
  }

  async function submitCreate(event) {
    event.preventDefault();
    setBusyAction("create-community");
    setError("");
    try {
      const data = await apiRequest("/api/communities", {
        token,
        method: "POST",
        body: JSON.stringify(createForm),
      });
      setCommunity(data.community);
      setSelectedId(data.community.id);
      setCreateForm({
        name: "",
        description: "",
        category: "General",
        privacy: "private",
        communityImage: "",
        memberIds: [],
      });
      setNotice(
        "Community created. You can now add groups and invite members.",
      );
      closeModal();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  const loadAnnouncements = useCallback(async () => {
    if (!community?.id || !community.settings?.announcementEnabled) {
      setAnnouncements([]);
      return;
    }
    try {
      const query = announcementSearch.trim()
        ? `?q=${encodeURIComponent(announcementSearch.trim())}`
        : "";
      const data = await apiRequest(
        `/api/communities/${community.id}/announcements${query}`,
        { token },
      );
      setAnnouncements(data.messages || []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [announcementSearch, community, token]);

  useEffect(() => {
    if (activeTab !== "announcements") return undefined;
    const timer = window.setTimeout(
      loadAnnouncements,
      announcementSearch ? 250 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [activeTab, announcementSearch, loadAnnouncements]);

  useEffect(() => {
    if (!socket || !community?.id) return undefined;
    const updateAnnouncements = ({ communityId } = {}) => {
      if (!communityId || String(communityId) === community.id)
        loadAnnouncements();
    };
    socket.on("community:announcement", updateAnnouncements);
    socket.on("message:updated", updateAnnouncements);
    return () => {
      socket.off("community:announcement", updateAnnouncements);
      socket.off("message:updated", updateAnnouncements);
    };
  }, [community?.id, loadAnnouncements, socket]);

  async function postAnnouncement(event) {
    event.preventDefault();
    if (!community || (!announcementDraft.trim() && !announcementFile)) return;
    setBusyAction("post-announcement");
    setError("");
    try {
      const form = new FormData();
      form.append("text", announcementDraft.trim());
      if (announcementFile) form.append("file", announcementFile);
      const data = await apiRequest(
        `/api/communities/${community.id}/announcements`,
        { token, method: "POST", body: form },
      );
      setAnnouncements((current) => [...current, data.message]);
      setAnnouncementDraft("");
      setAnnouncementFile(null);
      if (announcementFileInput.current)
        announcementFileInput.current.value = "";
      setNotice("Announcement posted.");
      await refreshDetail();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function reactToAnnouncement(message, emoji) {
    if (!community) return;
    const currentReaction = message.reactions?.find(
      (reaction) =>
        String(reaction.user?.id || reaction.user?._id || reaction.user) ===
        currentUserId,
    )?.emoji;
    setBusyAction(`reaction-${message._id}`);
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/announcements/${message._id}/reactions`,
        {
          token,
          method: "PUT",
          body: JSON.stringify({
            emoji: currentReaction === emoji ? null : emoji,
          }),
        },
      );
      setAnnouncements((current) =>
        current.map((item) =>
          item._id === data.message._id ? data.message : item,
        ),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function toggleAnnouncementPin(message) {
    if (!community) return;
    setBusyAction(`pin-${message._id}`);
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/announcements/${message._id}/pin`,
        {
          token,
          method: "PUT",
          body: JSON.stringify({ pinned: !message.pinned }),
        },
      );
      setAnnouncements((current) =>
        current.map((item) =>
          item._id === data.message._id ? data.message : item,
        ),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function addMembers(event) {
    event.preventDefault();
    if (!community || !selectedPeople.length) return;
    setBusyAction("add-members");
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/members`,
        {
          token,
          method: "POST",
          body: JSON.stringify({ memberIds: selectedPeople }),
        },
      );
      setCommunity(data.community);
      setNotice(
        `${data.added.length} member${data.added.length === 1 ? "" : "s"} added.`,
      );
      closeModal();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function createGroup(event) {
    event.preventDefault();
    if (!community) return;
    setBusyAction("create-group");
    try {
      const data = await apiRequest(`/api/communities/${community.id}/groups`, {
        token,
        method: "POST",
        body: JSON.stringify(newGroup),
      });
      setCommunity(data.community);
      setNewGroup({ name: "", description: "" });
      setNotice("Group created and added to this community.");
      closeModal();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function openLinkGroupModal() {
    if (!community) return;
    setBusyAction("load-groups");
    try {
      const data = await apiRequest("/api/communities/available-groups", {
        token,
      });
      const linked = new Set((community.groups || []).map((group) => group.id));
      setAvailableGroups(
        (data.groups || []).filter((group) => !linked.has(group.id)),
      );
      setModal("link-group");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function linkGroup(groupId) {
    if (!community) return;
    setBusyAction(`link-${groupId}`);
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/groups/link`,
        { token, method: "POST", body: JSON.stringify({ groupId }) },
      );
      setCommunity(data.community);
      setNotice("Existing group linked to the community.");
      closeModal();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function toggleGroupPin(group) {
    if (!community) return;
    setBusyAction(`group-pin-${group.id}`);
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/groups/${group.id}/pin`,
        {
          token,
          method: "PUT",
          body: JSON.stringify({ pinned: !group.pinned }),
        },
      );
      setCommunity(data.community);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function unlinkGroup(group) {
    if (
      !community ||
      !window.confirm(
        `Remove ${group.name} from this community? The group and its messages will be kept.`,
      )
    )
      return;
    setBusyAction(`unlink-${group.id}`);
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/groups/${group.id}`,
        { token, method: "DELETE" },
      );
      setCommunity(data.community);
      setNotice("Group removed from the community.");
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function removeMember(member) {
    if (
      !community ||
      !window.confirm(`Remove ${member.name} from this community?`)
    )
      return;
    setBusyAction(`remove-${member.id}`);
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/members/${member.id}`,
        { token, method: "DELETE" },
      );
      setCommunity(data.community);
      setNotice(`${member.name} was removed.`);
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function changeAdmin(member, promote) {
    if (!community) return;
    setBusyAction(`${promote ? "promote" : "demote"}-${member.id}`);
    try {
      const data = await apiRequest(
        promote
          ? `/api/communities/${community.id}/admins`
          : `/api/communities/${community.id}/admins/${member.id}`,
        {
          token,
          method: promote ? "POST" : "DELETE",
          body: promote ? JSON.stringify({ memberId: member.id }) : undefined,
        },
      );
      setCommunity(data.community);
      setNotice(
        `${member.name} ${promote ? "is now an admin" : "is no longer an admin"}.`,
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    if (!settingsForm) return;
    setBusyAction("save-settings");
    try {
      await updateCommunity(settingsForm, "Community settings saved.");
      closeModal();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  function openSettings() {
    if (!community) return;
    setSettingsForm({
      name: community.name,
      description: community.description || "",
      category: community.category || "General",
      privacy: community.privacy || "private",
      communityImage: community.communityImage || "",
      settings: { ...community.settings },
    });
    setModal("settings");
  }

  async function sendInvitation(event) {
    event.preventDefault();
    if (!community || !inviteMemberId) return;
    setBusyAction("send-invite");
    try {
      await apiRequest(`/api/communities/${community.id}/invitations`, {
        token,
        method: "POST",
        body: JSON.stringify({ memberId: inviteMemberId }),
      });
      setNotice("Invitation sent.");
      closeModal();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function createInviteLink() {
    if (!community) return;
    setBusyAction("create-link");
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/invitations`,
        { token, method: "POST", body: JSON.stringify({}) },
      );
      setInviteLink(
        data.invitation.url ||
          `${window.location.origin}/?communityInvite=${data.invitation.code}`,
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function respondToInvitation(invitation, action) {
    setBusyAction(`invitation-${invitation.id}`);
    try {
      const data = await apiRequest(
        `/api/communities/invitations/${invitation.id}/respond`,
        { token, method: "POST", body: JSON.stringify({ action }) },
      );
      if (data.community) {
        setSelectedId(data.community.id);
        setCommunity(data.community);
      }
      setNotice(
        action === "accept"
          ? "You joined the community."
          : "Invitation declined.",
      );
      await loadInvitations();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  const loadJoinRequests = useCallback(async () => {
    if (!community?.isAdmin) return;
    try {
      const data = await apiRequest(
        `/api/communities/${community.id}/join-requests`,
        { token },
      );
      setJoinRequests(data.requests || []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [community, token]);

  useEffect(() => {
    if (activeTab !== "people" || !community?.isAdmin) return undefined;
    const timer = window.setTimeout(() => loadJoinRequests(), 0);
    return () => window.clearTimeout(timer);
  }, [activeTab, community, loadJoinRequests]);

  async function respondToJoinRequest(request, action) {
    if (!community) return;
    setBusyAction(`request-${request.id}`);
    try {
      await apiRequest(
        `/api/communities/${community.id}/join-requests/${request.id}/respond`,
        { token, method: "POST", body: JSON.stringify({ action }) },
      );
      setJoinRequests((current) =>
        current.filter((item) => item.id !== request.id),
      );
      setNotice(
        action === "approve"
          ? `${request.user.name} joined the community.`
          : "Join request declined.",
      );
      await refreshDetail();
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function markNotificationsRead() {
    setBusyAction("read-notifications");
    try {
      await apiRequest("/api/communities/notifications/read", {
        token,
        method: "POST",
        body: JSON.stringify({}),
      });
      setNotifications((current) =>
        current.map((item) => ({
          ...item,
          readAt: item.readAt || new Date().toISOString(),
        })),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function leaveCommunity() {
    if (!community || !window.confirm(`Leave ${community.name}?`)) return;
    setBusyAction("leave-community");
    try {
      await apiRequest(`/api/communities/${community.id}/leave`, {
        token,
        method: "POST",
      });
      setNotice(`You left ${community.name}.`);
      setCommunity(null);
      setSelectedId(null);
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function deleteCommunity() {
    if (
      !community ||
      !window.confirm(
        `Delete ${community.name}? Linked groups will remain, but this cannot be undone.`,
      )
    )
      return;
    setBusyAction("delete-community");
    try {
      await apiRequest(`/api/communities/${community.id}`, {
        token,
        method: "DELETE",
      });
      setNotice("Community deleted. Linked groups were kept.");
      setCommunity(null);
      setSelectedId(null);
      await refreshCommunities({ quiet: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  }

  function renderOverview() {
    const pinnedGroups = communityGroups
      .filter((group) => group.pinned)
      .slice(0, 4);
    return (
      <div className="community-dashboard-grid">
        <section className="community-panel">
          <header>
            <div>
              <p className="eyebrow">AT A GLANCE</p>
              <h3>Community activity</h3>
            </div>
            <button
              type="button"
              className="community-link-button"
              onClick={() => setActiveTab("announcements")}
            >
              See announcements <Icon name="arrow" size={14} />
            </button>
          </header>
          <dl>
            <div>
              <dt>People</dt>
              <dd>{community.memberCount}</dd>
            </div>
            <div>
              <dt>Groups</dt>
              <dd>{community.groupCount}</dd>
            </div>
            <div>
              <dt>Your role</dt>
              <dd>{community.role}</dd>
            </div>
          </dl>
          {community.lastAnnouncement ? (
            <div className="community-announcement-preview">
              <strong>Latest announcement</strong>
              <p>
                {community.lastAnnouncement.text ||
                  community.lastAnnouncement.attachment?.fileName ||
                  "Shared an attachment"}
              </p>
              <time>{formatDate(community.lastAnnouncement.createdAt)}</time>
            </div>
          ) : (
            <p className="community-muted">
              No announcements yet.{" "}
              {canManage
                ? "Use Announcements to post the first update."
                : "Check back soon for updates."}
            </p>
          )}
        </section>
        <section className="community-panel">
          <header>
            <div>
              <p className="eyebrow">QUICK ACTIONS</p>
              <h3>Keep it moving</h3>
            </div>
          </header>
          <div className="community-hero-actions">
            <button
              type="button"
              className="community-secondary"
              onClick={() => setActiveTab("groups")}
            >
              <Icon name="group" size={15} /> View groups
            </button>
            <button
              type="button"
              className="community-secondary"
              onClick={() => setActiveTab("people")}
            >
              <Icon name="group" size={15} /> People
            </button>
          </div>
        </section>
        <section className="community-panel community-panel-wide">
          <header>
            <div>
              <p className="eyebrow">PINNED GROUPS</p>
              <h3>Easy to find</h3>
            </div>
            <button
              type="button"
              className="community-link-button"
              onClick={() => setActiveTab("groups")}
            >
              Manage groups <Icon name="arrow" size={14} />
            </button>
          </header>
          {pinnedGroups.length ? (
            <div className="community-group-preview-grid">
              {pinnedGroups.map((group) => (
                <GroupCard group={group} key={group.id} onOpen={onOpenGroup} />
              ))}
            </div>
          ) : (
            <p className="community-muted">
              Pin your most useful groups to place them here.
            </p>
          )}
        </section>
      </div>
    );
  }

  function renderAnnouncements() {
    if (!community.settings?.announcementEnabled)
      return (
        <section className="community-tab-panel">
          <div className="community-empty">
            <span>
              <Icon name="bell" />
            </span>
            <h3>Announcements are off</h3>
            <p>
              {canEditSettings
                ? "Enable announcements from Settings to share community updates."
                : "An admin has turned off announcements for this community."}
            </p>
            {canEditSettings && (
              <button
                type="button"
                className="community-primary"
                onClick={openSettings}
              >
                Open settings
              </button>
            )}
          </div>
        </section>
      );
    return (
      <section className="community-tab-panel">
        <header className="community-section-header">
          <div>
            <p className="eyebrow">UPDATES</p>
            <h3>Announcements</h3>
            <p>Important updates for everyone in {community.name}.</p>
          </div>
          <label className="announcement-search">
            <Icon name="search" size={15} />
            <input
              value={announcementSearch}
              onChange={(event) => setAnnouncementSearch(event.target.value)}
              placeholder="Search updates"
            />
          </label>
        </header>
        {canManage && (
          <form
            className="community-announcement-composer"
            onSubmit={postAnnouncement}
          >
            <textarea
              value={announcementDraft}
              onChange={(event) => setAnnouncementDraft(event.target.value)}
              maxLength={5000}
              rows={3}
              placeholder="Share an update with the community..."
            />
            <input
              ref={announcementFileInput}
              className="community-announcement-file-input"
              type="file"
              accept="image/*,video/*"
              onChange={(event) =>
                setAnnouncementFile(event.target.files?.[0] || null)
              }
            />
            {announcementFile && (
              <div className="community-announcement-file">
                <span>
                  <Icon name="paperclip" size={14} /> {announcementFile.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAnnouncementFile(null);
                    if (announcementFileInput.current)
                      announcementFileInput.current.value = "";
                  }}
                  aria-label="Remove attachment"
                >
                  <Icon name="close" size={13} />
                </button>
              </div>
            )}
            <div className="community-announcement-actions">
              <span>{announcementDraft.length}/5000</span>
              <button
                type="button"
                className="community-secondary community-attachment-button"
                onClick={() => announcementFileInput.current?.click()}
              >
                <Icon name="paperclip" size={15} /> Add photo or video
              </button>
              <button
                type="submit"
                className="community-primary"
                disabled={
                  (!announcementDraft.trim() && !announcementFile) ||
                  busyAction === "post-announcement"
                }
              >
                {busyAction === "post-announcement" ? (
                  "Posting..."
                ) : (
                  <>
                    <Icon name="send" size={15} /> Post update
                  </>
                )}
              </button>
            </div>
          </form>
        )}
        <div className="announcement-feed">
          {announcements.length ? (
            announcements.map((message) => (
              <AnnouncementCard
                key={message._id}
                message={message}
                canManage={canManage}
                busy={busyAction}
                currentUserId={currentUserId}
                token={token}
                onReact={reactToAnnouncement}
                onPin={toggleAnnouncementPin}
              />
            ))
          ) : (
            <div className="community-empty">
              <span>
                <Icon name="chat" />
              </span>
              <h3>No announcements found</h3>
              <p>
                {announcementSearch
                  ? "Try a different search term."
                  : "The next update will appear here."}
              </p>
            </div>
          )}
        </div>
      </section>
    );
  }

  function renderGroups() {
    return (
      <section className="community-tab-panel">
        <header className="community-section-header">
          <div>
            <p className="eyebrow">CONVERSATIONS</p>
            <h3>Community groups</h3>
            <p>
              Open a group to continue the conversation in the group workspace.
            </p>
          </div>
          {canManage && (
            <div>
              <button
                type="button"
                className="community-secondary"
                onClick={openLinkGroupModal}
                disabled={busyAction === "load-groups"}
              >
                {busyAction === "load-groups" ? (
                  "Loading..."
                ) : (
                  <>
                    <Icon name="link" size={15} /> Link group
                  </>
                )}
              </button>
              <button
                type="button"
                className="community-primary"
                onClick={() => setModal("new-group")}
              >
                <Icon name="plus" size={15} /> New group
              </button>
            </div>
          )}
        </header>
        <div className="community-group-grid">
          {communityGroups.length ? (
            communityGroups.map((group) => (
              <GroupCard
                group={group}
                key={group.id}
                onOpen={onOpenGroup}
                canManage={canManage && !group.isAnnouncement}
                busy={busyAction}
                onPin={toggleGroupPin}
                onUnlink={unlinkGroup}
              />
            ))
          ) : (
            <div className="community-empty">
              <span>
                <Icon name="group" />
              </span>
              <h3>No groups yet</h3>
              <p>
                {canManage
                  ? "Create a focused group or link one you already manage."
                  : "An admin will add groups to this community."}
              </p>
            </div>
          )}
        </div>
      </section>
    );
  }

  function renderPeople() {
    const adminIds = new Set(
      (community.admins || []).map((admin) => String(admin.id)),
    );
    return (
      <section className="community-tab-panel">
        <header className="community-section-header">
          <div>
            <p className="eyebrow">MEMBERS</p>
            <h3>People in {community.name}</h3>
            <p>{community.memberCount} people belong to this community.</p>
          </div>
          {(canManage || community.settings?.allowMemberInvites) && (
            <div>
              <button
                type="button"
                className="community-secondary"
                onClick={() => setModal("invite")}
              >
                <Icon name="link" size={15} /> Invite
              </button>
              {canManage && (
                <button
                  type="button"
                  className="community-primary"
                  onClick={() => setModal("add-members")}
                >
                  <Icon name="plus" size={15} /> Add people
                </button>
              )}
            </div>
          )}
        </header>
        {canManage && joinRequests.length > 0 && (
          <div className="join-request-panel">
            <h4>
              Join requests <b>{joinRequests.length}</b>
            </h4>
            {joinRequests.map((request) => (
              <article key={request.id}>
                <PersonAvatar person={request.user} />
                <span>
                  <strong>{request.user.name}</strong>
                  <small>{request.user.email || "Requested to join"}</small>
                </span>
                <button
                  type="button"
                  disabled={busyAction === `request-${request.id}`}
                  onClick={() => respondToJoinRequest(request, "approve")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busyAction === `request-${request.id}`}
                  onClick={() => respondToJoinRequest(request, "reject")}
                >
                  Decline
                </button>
              </article>
            ))}
          </div>
        )}
        <div className="community-members-list">
          {(community.members || []).map((member) => {
            const isOwner = String(community.owner?.id) === String(member.id);
            const isAdmin = adminIds.has(String(member.id));
            return (
              <article key={member.id}>
                <PersonAvatar person={member} />
                <span>
                  <strong>
                    {member.name}{" "}
                    {String(member.id) === currentUserId && "(You)"}
                  </strong>
                  <small>{member.email || "Community member"}</small>
                  {isOwner ? <em>Owner</em> : isAdmin ? <em>Admin</em> : null}
                </span>
                {community.isOwner && !isOwner && (
                  <div className="member-row-actions">
                    {isAdmin ? (
                      <button
                        type="button"
                        disabled={busyAction === `demote-${member.id}`}
                        onClick={() => changeAdmin(member, false)}
                      >
                        Remove admin
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction === `promote-${member.id}`}
                        onClick={() => changeAdmin(member, true)}
                      >
                        Make admin
                      </button>
                    )}
                    {String(member.id) !== currentUserId && (
                      <button
                        type="button"
                        className="danger-text"
                        disabled={busyAction === `remove-${member.id}`}
                        onClick={() => removeMember(member)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  function renderSettings() {
    if (!canEditSettings)
      return (
        <section className="community-tab-panel">
          <div className="community-empty">
            <span>
              <Icon name="edit" />
            </span>
            <h3>Settings are managed by admins</h3>
            <p>
              You can review the community details here, but only an
              administrator can change them.
            </p>
          </div>
        </section>
      );
    return (
      <section className="community-tab-panel">
        <div className="community-settings-summary">
          <p className="eyebrow">CONTROL CENTER</p>
          <h3>Community settings</h3>
          <p>
            Manage identity, permissions, and how people join {community.name}.
          </p>
          <button
            type="button"
            className="community-primary"
            onClick={openSettings}
          >
            <Icon name="edit" size={15} /> Edit settings
          </button>
        </div>
        {community.isOwner ? (
          <div className="community-danger-zone">
            <div>
              <h3>Delete community</h3>
              <p className="community-muted">
                The community will be removed. Linked groups and messages stay
                intact.
              </p>
            </div>
            <button
              type="button"
              className="danger-text"
              disabled={busyAction === "delete-community"}
              onClick={deleteCommunity}
            >
              {busyAction === "delete-community" ? "Deleting..." : "Delete"}
            </button>
          </div>
        ) : (
          <div className="community-danger-zone">
            <div>
              <h3>Leave community</h3>
              <p className="community-muted">
                You will stop receiving community announcements and updates.
              </p>
            </div>
            <button
              type="button"
              className="danger-text"
              disabled={busyAction === "leave-community"}
              onClick={leaveCommunity}
            >
              {busyAction === "leave-community" ? "Leaving..." : "Leave"}
            </button>
          </div>
        )}
      </section>
    );
  }

  function renderTab() {
    if (activeTab === "announcements") return renderAnnouncements();
    if (activeTab === "groups") return renderGroups();
    if (activeTab === "people") return renderPeople();
    if (activeTab === "settings") return renderSettings();
    return renderOverview();
  }

  return (
    <main className="premium-communities-workspace">
      <header className="premium-communities-header">
        <div className="premium-communities-intro">
          <button
            type="button"
            className="feature-back"
            onClick={onBackToChats}
          >
            <Icon name="back" size={15} /> Back to chats
          </button>
          <div className="community-header-kicker">
            <p className="eyebrow">COMMUNITIES</p>
            <div className="community-header-symbols" aria-hidden="true">
              <span>
                <Icon name="group" size={15} />
              </span>
              <span>
                <Icon name="chat" size={15} />
              </span>
              <span>
                <Icon name="bell" size={15} />
              </span>
            </div>
          </div>
          <h2 style={{ fontSize: "12px" }}>🔗______________</h2>
          <p>
            Bring people, updates, and focused group chats into one thoughtful
            space.
          </p>
        </div>
        <div className="premium-header-actions">
          <button
            type="button"
            className="community-notification-button"
            onClick={() => setModal("notifications")}
            title="Community notifications"
          >
            <Icon name="bell" size={16} /> Updates
            {unreadNotificationCount > 0 && (
              <b>
                {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
              </b>
            )}
          </button>
          <button
            type="button"
            className="community-primary"
            onClick={() => setModal("create")}
          >
            <Icon name="plus" size={16} /> New community
          </button>
        </div>
      </header>
      {error && (
        <p className="workspace-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="workspace-notice" role="status">
          {notice}
        </p>
      )}
      <div className="premium-community-layout">
        <aside className="premium-community-sidebar">
          <label className="premium-community-search">
            <Icon name="search" size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search communities"
              aria-label="Search communities"
            />
          </label>
          <div className="premium-community-filters">
            {FILTERS.map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="premium-community-list">
            {loading ? (
              <p className="community-muted">Loading your communities...</p>
            ) : communities.length ? (
              communities.map((item) => (
                <button
                  type="button"
                  className={`premium-community-card${item.id === selectedId ? " premium-community-card-active" : ""}`}
                  key={item.id}
                  onClick={() => chooseCommunity(item.id)}
                >
                  <CommunityAvatar community={item} small />
                  <span className="premium-community-card-copy">
                    <strong>{item.name}</strong>
                    <small>
                      {item.memberCount} members · {item.groupCount} groups
                    </small>
                    <em>
                      {item.lastAnnouncement?.text ||
                        item.description ||
                        "No recent update"}
                    </em>
                  </span>
                  <span className="premium-community-card-meta">
                    <small>{formatDate(item.lastActivityAt)}</small>
                    {item.unreadCount > 0 && <b>{item.unreadCount}</b>}
                  </span>
                </button>
              ))
            ) : (
              <div className="community-empty">
                <span>
                  <Icon name="group" />
                </span>
                <h3>No communities yet</h3>
                <p>
                  {search
                    ? "No matches found."
                    : "Create one to bring your groups together."}
                </p>
              </div>
            )}
          </div>
          {invitations.length > 0 && (
            <div className="community-invitation-list">
              <p className="eyebrow">INVITATIONS</p>
              {invitations.map((invitation) => (
                <article key={invitation.id}>
                  <CommunityAvatar community={invitation.community} small />
                  <span>
                    <strong>
                      {invitation.community?.name || "Community invitation"}
                    </strong>
                    <small>
                      Invited by{" "}
                      {invitation.invitedBy?.name || "a community admin"}
                    </small>
                  </span>
                  <button
                    type="button"
                    disabled={busyAction === `invitation-${invitation.id}`}
                    onClick={() => respondToInvitation(invitation, "accept")}
                  >
                    Join
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === `invitation-${invitation.id}`}
                    onClick={() => respondToInvitation(invitation, "decline")}
                  >
                    Decline
                  </button>
                </article>
              ))}
            </div>
          )}
        </aside>
        <section className="premium-community-content">
          {detailLoading && !community ? (
            <div className="community-empty">
              <span>...</span>
              <h3>Loading community</h3>
            </div>
          ) : !community ? (
            <div className="community-empty">
              <span>
                <Icon name="group" />
              </span>
              <h3>Choose a community</h3>
              <p>
                Select a community on the left to see its updates, groups, and
                people.
              </p>
            </div>
          ) : (
            <>
              <section className="community-hero">
                <CommunityAvatar community={community} hero />
                <div className="community-hero-copy">
                  <p className="eyebrow">{community.category || "COMMUNITY"}</p>
                  <h1>{community.name}</h1>
                  <p>
                    {community.description ||
                      "A shared place for this community’s conversations and updates."}
                  </p>
                  <span>
                    {community.privacy === "invite_only"
                      ? "Invite only"
                      : community.privacy}{" "}
                    · {community.memberCount} members · {community.groupCount}{" "}
                    groups
                  </span>
                </div>
                <div className="community-hero-actions">
                  {canManage && (
                    <button
                      type="button"
                      className="community-icon-action"
                      onClick={openSettings}
                      title="Edit community"
                      aria-label="Edit community"
                    >
                      <Icon name="edit" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="community-secondary"
                    onClick={() => setActiveTab("groups")}
                  >
                    <Icon name="chat" size={15} /> Open groups
                  </button>
                </div>
              </section>
              <nav
                className="community-dashboard-tabs"
                aria-label="Community sections"
              >
                {TABS.map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={activeTab === value ? "active" : ""}
                    onClick={() => setActiveTab(value)}
                  >
                    {label}
                    {value === "people" && joinRequests.length > 0 && (
                      <b>{joinRequests.length}</b>
                    )}
                  </button>
                ))}
              </nav>
              {renderTab()}
            </>
          )}
        </section>
      </div>
      {modal === "create" && (
        <CreateCommunityModal
          form={createForm}
          busy={busyAction === "create-community"}
          imageInput={createImageInput}
          onChange={setCreateForm}
          onImage={(file) =>
            readImage(file, (communityImage) =>
              setCreateForm((current) => ({ ...current, communityImage })),
            )
          }
          onSubmit={submitCreate}
          onClose={closeModal}
          users={users}
          currentUserId={currentUserId}
        />
      )}
      {modal === "new-group" && (
        <Modal title="Create a group" onClose={closeModal}>
          <form className="community-dialog-form" onSubmit={createGroup}>
            <label>
              Group name
              <input
                value={newGroup.name}
                onChange={(event) =>
                  setNewGroup((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
                maxLength={80}
                required
                autoFocus
              />
            </label>
            <label>
              Description
              <textarea
                value={newGroup.description}
                onChange={(event) =>
                  setNewGroup((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                maxLength={300}
                rows={3}
                placeholder="What is this group for?"
              />
            </label>
            <footer className="community-modal-footer">
              <button
                type="button"
                className="community-secondary"
                onClick={closeModal}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="community-primary"
                disabled={busyAction === "create-group"}
              >
                {busyAction === "create-group" ? "Creating..." : "Create group"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
      {modal === "link-group" && (
        <Modal title="Link an existing group" onClose={closeModal}>
          <div className="community-invite-dialog">
            <p className="community-muted">
              Only groups you administer can be linked.
            </p>
            {availableGroups.length ? (
              availableGroups.map((group) => (
                <article key={group.id}>
                  <span>
                    <strong>{group.name}</strong>
                    <small>
                      {group.memberCount} members ·{" "}
                      {group.description || "No description"}
                    </small>
                  </span>
                  <button
                    type="button"
                    disabled={busyAction === `link-${group.id}`}
                    onClick={() => linkGroup(group.id)}
                  >
                    {busyAction === `link-${group.id}` ? "Linking..." : "Link"}
                  </button>
                </article>
              ))
            ) : (
              <p className="community-muted">
                All of your managed groups are already linked, or you have no
                groups available.
              </p>
            )}
          </div>
        </Modal>
      )}
      {modal === "add-members" && (
        <PeoplePicker
          title="Add people"
          people={nonMembers}
          selected={selectedPeople}
          busy={busyAction === "add-members"}
          onToggle={(id) =>
            setSelectedPeople((current) =>
              current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id],
            )
          }
          onClose={closeModal}
          onSubmit={addMembers}
          submitLabel="Add selected"
        />
      )}
      {modal === "invite" && (
        <Modal title="Invite to community" onClose={closeModal}>
          <form className="community-dialog-form" onSubmit={sendInvitation}>
            <label>
              Invite a person
              <select
                value={inviteMemberId}
                onChange={(event) => setInviteMemberId(event.target.value)}
                required
              >
                <option value="">Choose a person</option>
                {nonMembers.map((person) => (
                  <option
                    value={person.id || person._id}
                    key={person.id || person._id}
                  >
                    {person.name} · {person.email}
                  </option>
                ))}
              </select>
            </label>
            <footer className="community-modal-footer">
              <button
                type="button"
                className="community-secondary"
                onClick={closeModal}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="community-primary"
                disabled={!inviteMemberId || busyAction === "send-invite"}
              >
                {busyAction === "send-invite"
                  ? "Sending..."
                  : "Send invitation"}
              </button>
            </footer>
          </form>
          <div className="community-invite-link">
            <strong>Or make an invite link</strong>
            <p>
              Anyone with the active link can request to join, according to this
              community’s privacy settings.
            </p>
            <div>
              {inviteLink && (
                <input
                  readOnly
                  value={inviteLink}
                  onFocus={(event) => event.target.select()}
                  aria-label="Community invite link"
                />
              )}
              <button
                type="button"
                onClick={createInviteLink}
                disabled={busyAction === "create-link"}
              >
                {busyAction === "create-link" ? "Creating..." : "Create link"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {modal === "settings" && settingsForm && (
        <SettingsModal
          form={settingsForm}
          busy={busyAction === "save-settings"}
          imageInput={settingsImageInput}
          onChange={setSettingsForm}
          onImage={(file) =>
            readImage(file, (communityImage) =>
              setSettingsForm((current) => ({ ...current, communityImage })),
            )
          }
          onClose={closeModal}
          onSubmit={saveSettings}
        />
      )}
      {modal === "notifications" && (
        <NotificationsModal
          notifications={notifications}
          busy={busyAction === "read-notifications"}
          onRead={markNotificationsRead}
          onClose={closeModal}
        />
      )}
    </main>
  );
}

export default CommunityWorkspace;
