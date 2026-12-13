# WhatsUp — Full-Stack WhatsApp Clone

WhatsUp is a full-stack, responsive WhatsApp-style messaging application built with **React**, **Vite**, **Express**, **MongoDB** (with **GridFS** media storage), **Socket.IO**, and **WebRTC**.

It supports email-verified accounts, real-time 1-on-1 messaging with attachments and disappearing messages, standalone group chats, communities with announcement channels, 24-hour status updates, and peer-to-peer WebRTC voice, video, and multi-participant conference calls.

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Features](#features)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Environment Configuration](#environment-configuration)
- [Installation & Running Locally](#installation--running-locally)
- [Available Scripts](#available-scripts)
- [API Reference](#api-reference)
- [Socket.IO Events](#socketio-events)
- [Database Migration](#database-migration)
- [Testing](#testing)

---

## Tech Stack

### Frontend (`client/`)
- **React 19** & **React DOM 19**
- **Vite 8** (`@vitejs/plugin-react`)
- **Socket.IO Client 4** (`socket.io-client`)
- **WebRTC** (`RTCPeerConnection`, `getUserMedia`, `getDisplayMedia`)
- **ESLint 10** (`eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`)

### Backend (`server/`)
- **Node.js** (ES Modules) & **Express 5**
- **MongoDB** & **Mongoose 9** (including `GridFSBucket` `messageMedia` for binary file storage)
- **Socket.IO 4** (authenticated WebSocket server)
- **JSON Web Tokens** (`jsonwebtoken`, 7-day expiry) & **bcryptjs**
- **Multer 2** (in-memory multipart upload handling up to 25 MB)
- **Nodemailer 10** (SMTP delivery for email verification & password reset codes)
- **Node built-in test runner** (`node --test`)

---

## Features

### Authentication & Account Security
- **Email-verified registration**: Requests a time-limited verification code via SMTP before creating an account.
- **OTP password reset**: Sends a reset code to the user's registered email address (`10`-minute code expiration).
- **Optional phone number**: Validated (`7–15` digits) and stored as a contact detail (not used for SMS OTP).
- **JWT authentication**: Protects REST routes and authenticates Socket.IO connections during the handshake.
- **Password validation**: Requires `8–72` UTF-8 bytes.

### Contacts, Profiles & Privacy
- **User search & contacts**: Search registered users by name or email, add/remove saved contacts, and filter conversations.
- **Editable profile**: Update display name, phone number, bio (up to `160` characters), and profile picture (client-side resized JPEG data URI with preview and removal). Email remains read-only.
- **Contact info panel**: View a contact's profile, online status, shared media attachments, and shared links.
- **Blocking & reporting**: Block/unblock users (prevents messaging and calls) and submit contact reports.
- **Theme support**: Light and dark mode toggle persisted in `localStorage`.

### Direct Messaging (1-on-1)
- **Real-time messaging**: Instant delivery over Socket.IO with online/offline presence indicators and read receipts (`messages:read`).
- **Media & file attachments**: Send files up to `25 MB` stored in MongoDB GridFS (`messageMedia` bucket). Images, videos, and audio render inline; other allowed files provide authenticated downloads. Dangerous executable/script extensions (e.g. `.exe`, `.bat`, `.js`, `.html`, `.svg`, `.sh`) are blocked.
- **Message interactions**: Reply to specific messages, react with emojis (`👍`, `❤️`, `😂`, `😮`, `😢`, `🙏`, `🔥`, `👏`), and forward messages between direct chats and group chats.
- **Deletion**: Delete messages "for me" or "for everyone" (sender only; automatically deletes unreferenced GridFS attachments).
- **Chat settings**: Archive/unarchive, hide/unhide, mute/unmute, clear chat history (`deletedBefore`), and configure **disappearing messages** (`Off`, `24 hours`, `7 days`, or `90 days`) purged automatically by a 60-second background sweep.

### Group Chats
- **Group creation & customization**: Create standalone groups with name, description, profile picture, and initial members.
- **Permissions & settings**: Configure `allowMemberMessages`, `allowMemberInfoEdits`, `allowMemberInvites`, and `approvalRequired`.
- **Admin management**: Add/remove members, promote admins, pin/unpin messages, and delete groups.
- **Invitations & invite links**: Send direct group invitations or generate shareable invite links (`/?groupInvite=<code>`).
- **Real-time collaboration**: Live typing indicators (`group-chat:typing`), per-user read tracking (`group-chat:read`), message search, replies, reactions, attachments, and forwarding.

### Communities
- **Community management**: Create communities with a name, description, image, category, and privacy mode (`private`, `invite_only`, or `public`).
- **Roles & governance**: Owner, admin, and member roles with admin promotion/demotion, ownership transfer, member management, and customizable community settings (`announcementEnabled`, `joinApprovalRequired`, `allowMemberInvites`, `allowMemberReactions`, `allowAdminsToManageSettings`).
- **Announcements channel**: Dedicated community announcement channel supporting text/media posts, pinning, and reactions.
- **Linked groups**: Create new groups inside a community, link/unlink existing group chats, and pin featured community groups.
- **Invites, join requests & notifications**: Share invite links (`/?communityInvite=<code>`) with optional expiration and usage limits, approve/decline join requests, and track community notifications.

### 24-Hour Status Updates
- **Text & media statuses**: Post text statuses with customizable background gradients (`forest`, `ocean`, `sunset`, `plum`, `midnight`), colors, text alignment, and font styles (`sans`, `serif`, `mono`, `display`), or upload image/video statuses (videos up to `16 MB`).
- **Automatic expiry**: Statuses expire after 24 hours via a MongoDB TTL index backed by a 60-second server pruning sweep.
- **Privacy & muting**: Restrict status visibility (`contacts`, `except`, or `only` selected contacts) and mute/unmute status updates from specific contacts.
- **Engagement**: Viewers list with timestamps (visible to the status owner), emoji reactions (`❤️`, `😂`, `😮`, `😢`, `👍`, `🙏`), and direct-chat replies referencing the status.

### Voice, Video & Conference Calls (WebRTC)
- **1-on-1 voice & video calls**: Peer-to-peer WebRTC audio/video calling signaled over Socket.IO with a 45-second ring timeout.
- **Multi-party conference calls**: Start a voice or video conference call with up to `8` online contacts (`9` total participants including host) and invite additional participants mid-call.
- **Call controls**: Mute/unmute microphone, toggle camera, share screen (`getDisplayMedia`), elapsed call timer, and host "End for all".
- **STUN/TURN support**: Uses Google STUN (`stun:stun.l.google.com:19302`) by default with optional custom TURN credentials via Vite environment variables.

---

## Project Structure

```text
whatsapp-clone/
├── client/                         # React + Vite frontend
│   ├── public/                     # Static icons & favicon
│   ├── src/
│   │   ├── components/
│   │   │   ├── CallOverlay.jsx         # 1-on-1 & conference WebRTC call UI
│   │   │   ├── CommunityWorkspace.jsx  # Communities, announcements & linked groups UI
│   │   │   ├── ContactInfoPanel.jsx    # Contact profile, shared media/links, block/report
│   │   │   ├── GroupChatsWorkspace.jsx # Group chats, invites, pins & settings UI
│   │   │   ├── MessageControls.jsx     # Authenticated media rendering, reactions, reply, forward, delete, pin
│   │   │   ├── ProfileDialog.jsx       # Edit user profile & resize profile photo
│   │   │   ├── StatusWorkspace.jsx     # 24h status creation, viewer & reactions UI
│   │   │   └── StatusWorkspace.css
│   │   ├── api.js                  # Fetch wrapper & VITE_API_URL config
│   │   ├── App.jsx                 # Auth flow, main chat shell, Socket.IO wiring
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.jsx
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
└── server/                         # Express + Mongoose + Socket.IO backend
    ├── config/
    │   └── db.js                   # MongoDB connection & optional custom DNS servers
    ├── controllers/
    │   ├── authController.js       # Registration, login, OTP password reset, /me
    │   ├── chatController.js       # Users, direct chats, shared media, chat settings
    │   ├── communityController.js  # Communities, announcements, groups, invites, requests
    │   ├── contactController.js    # Saved contacts, profile view, block & report
    │   ├── groupChatController.js  # Group CRUD, members, invites, messages, read receipts
    │   ├── messageFeatureController.js # Media streaming, reactions, pins, forward, delete
    │   ├── profileController.js    # Profile updates
    │   └── statusController.js     # 24h statuses, privacy, views, reactions, replies
    ├── middleware/
    │   ├── authMiddleware.js       # JWT Bearer verification
    │   └── messageUpload.js        # Multer memory upload config (25 MB max)
    ├── models/                     # Mongoose schemas (User, Message, GroupChat, Community, Status, etc.)
    ├── routes/                     # Express routers mounted under /api/*
    ├── scripts/
    │   └── migrateLegacyCommunities.js # Migration script for legacy embedded community groups
    ├── services/
    │   ├── emailCodeService.js     # OTP generation, hashing & rate-limiting
    │   ├── emailService.js         # Nodemailer SMTP transport
    │   ├── messageMediaService.js  # GridFS upload, streaming & orphan cleanup
    │   └── messageService.js       # Direct message creation, read receipts & expiry purge
    ├── socket/
    │   └── chatSocket.js           # Socket.IO auth, presence, direct/group events & WebRTC signaling
    ├── tests/                      # Node built-in unit tests
    ├── .env.example                # Example server environment configuration
    ├── index.js                    # Express + Socket.IO server entry point
    └── package.json
```

---

## Prerequisites

- **Node.js** (v18+ recommended; v20+ for built-in `node --test` and `fetch` / `AbortSignal.timeout`)
- **npm**
- **MongoDB** database (local instance or MongoDB Atlas cluster)
- **SMTP credentials** (e.g., Gmail with 2-Step Verification and an App Password) for registration verification and password-reset emails

---

## Environment Configuration

### 1. Backend (`server/.env`)

Create `server/.env` (you can use `server/.env.example` as a starting point) and set your own secrets and credentials:

```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/whatsup?retryWrites=true&w=majority
JWT_SECRET=replace-with-a-long-random-secret

# Optional: comma-separated DNS servers if Node.js cannot resolve MongoDB Atlas SRV records
# MONGODB_DNS_SERVERS=8.8.8.8,1.1.1.1

# Optional: frontend origin used when generating group/community invite URLs
# CLIENT_URL=http://localhost:5173

# SMTP configuration (required for email verification & password reset OTPs)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-smtp-app-password
SMTP_FROM="WhatsUp <your-email@gmail.com>"
```

> **Note:** Keep `server/.env` private and never commit real credentials or secrets to version control.

### 2. Frontend (`client/.env`, optional)

By default, the client connects to `http://localhost:5000` and uses Google's public STUN server. Create `client/.env` only if you want to override the API URL or configure a TURN server for WebRTC calls across strict NATs/firewalls:

```env
VITE_API_URL=http://localhost:5000

# Optional TURN server configuration for WebRTC calls
# VITE_TURN_URL=turn:turn.example.com:3478
# VITE_TURN_USERNAME=turn-user
# VITE_TURN_CREDENTIAL=turn-password
```

---

## Installation & Running Locally

### 1. Install dependencies

Install dependencies in both `server` and `client`:

```bash
cd server
npm install

cd ../client
npm install
```

### 2. Start the backend server

```bash
cd server
npm run dev
```

The API and Socket.IO server will start on `http://localhost:5000` (or the `PORT` configured in `server/.env`). You can verify it by visiting `http://localhost:5000/api/health`.

### 3. Start the frontend development server

In a second terminal:

```bash
cd client
npm run dev
```

Open the local Vite URL printed in the terminal (typically `http://localhost:5173`).

---

## Available Scripts

### Server (`server/package.json`)

| Script | Command | Description |
| :--- | :--- | :--- |
| `npm run dev` | `nodemon index.js` | Starts the backend in watch mode for development |
| `npm start` | `node index.js` | Starts the backend in production mode |
| `npm test` | `node --test` | Runs backend unit tests under `server/tests/` |
| `npm run migrate:communities` | `node scripts/migrateLegacyCommunities.js` | Migrates legacy embedded community groups into `GroupChat` / `GroupMessage` |

### Client (`client/package.json`)

| Script | Command | Description |
| :--- | :--- | :--- |
| `npm run dev` | `vite` | Starts the Vite development server |
| `npm run build` | `vite build` | Builds the production bundle into `client/dist/` |
| `npm run lint` | `eslint .` | Runs ESLint across the client codebase |
| `npm run preview` | `vite preview` | Previews the production build locally |

---

## API Reference

All endpoints except `/`, `/api/health`, and public `/api/auth/*` routes require an `Authorization: Bearer <token>` header.

### Health
- `GET /` — Basic server status message
- `GET /api/health` — Returns database connection health (`200` when connected, `503` otherwise)

### Authentication (`/api/auth`)
- `POST /api/auth/register/request-code` — Send registration OTP (`{ email }`)
- `POST /api/auth/register` — Register account (`{ name, email, password, code, phoneNumber? }`)
- `POST /api/auth/login` — Sign in (`{ email, password }`)
- `POST /api/auth/password/request-reset` — Send password-reset OTP (`{ email }`)
- `POST /api/auth/password/reset` — Reset password (`{ email, code, password }`)
- `GET /api/auth/me` — Get current authenticated user

### Profile (`/api/profile`)
- `PUT /api/profile` — Update `name`, `phoneNumber`, `bio`, or `profilePicture`

### Users & Direct Chats (`/api`)
- `GET /api/users?search=...` — Search users (up to 100 results)
- `GET /api/chats` — List active direct conversations with unread counts and settings
- `GET /api/chats/:userId/messages` — Fetch conversation messages (supports pagination)
- `GET /api/chats/:userId/media` — Fetch shared attachments and extracted links
- `PATCH /api/chats/:userId/settings` — Update chat setting (`archive`, `unarchive`, `hide`, `unhide`, `delete`, `mute`, `unmute`, `disappearing`)
- `POST /api/chats/:userId/messages` — Send direct message (JSON or `multipart/form-data` with `file`)

### Contacts (`/api/contacts`)
- `GET /api/contacts` — List saved contacts
- `POST /api/contacts` — Save a contact (`{ userId }`)
- `DELETE /api/contacts/:userId` — Remove a saved contact
- `GET /api/contacts/users/:userId/profile` — Get a user's profile summary
- `PATCH /api/contacts/:userId/block` — Block or unblock a user (`{ blocked }`)
- `POST /api/contacts/:userId/report` — Report a user (`{ reason }`)

### Messages & Attachments (`/api/messages`)
- `GET /api/messages/:type/:messageId/media` — Download/stream attachment (`type`: `direct`, `group`, or `community`)
- `PUT /api/messages/:type/:messageId/reactions` — Add, update, or remove a reaction (`{ emoji }`)
- `PUT /api/messages/:type/:messageId/pin` — Pin or unpin a group message (`{ pinned }`)
- `POST /api/messages/forward` — Forward a message to a direct chat or group
- `DELETE /api/messages/:type/:messageId` — Delete a message (`{ scope: "me" | "everyone" }`)

### Group Chats (`/api/groups`)
- `GET /api/groups` — List groups the current user belongs to
- `POST /api/groups` — Create a new group
- `GET /api/groups/:groupId` — Get group details & members
- `PUT /api/groups/:groupId` — Update group info and settings
- `DELETE /api/groups/:groupId` — Delete a group (admin)
- `POST /api/groups/:groupId/members` — Add members
- `DELETE /api/groups/:groupId/members/:memberId` — Remove a member
- `POST /api/groups/:groupId/admins` — Promote a member to admin
- `POST /api/groups/:groupId/leave` — Leave a group
- `GET /api/groups/:groupId/messages` — Get group messages
- `POST /api/groups/:groupId/messages` — Send a group message (with optional `file`)
- `POST /api/groups/:groupId/read` — Mark group messages as read
- `GET /api/groups/invitations` — List pending group invitations
- `POST /api/groups/:groupId/invite` — Create direct invitation or invite link
- `POST /api/groups/invitations/:invitationId/respond` — Accept or decline a group invitation
- `POST /api/groups/invites/:code/join` — Join a group via invite code

### Communities (`/api/communities`)
- `GET /api/communities` — List communities (joined/discoverable)
- `POST /api/communities` — Create a community
- `GET /api/communities/:communityId` — Get community details
- `PUT /api/communities/:communityId` — Update community details & settings
- `DELETE /api/communities/:communityId` — Delete a community
- `POST /api/communities/:communityId/join` — Request to join or join a community
- `POST /api/communities/:communityId/leave` — Leave a community
- `GET /api/communities/:communityId/members` — Get community details & members
- `POST /api/communities/:communityId/members` — Add members
- `DELETE /api/communities/:communityId/members/:memberId` — Remove a member
- `POST /api/communities/:communityId/admins` — Promote a member to community admin
- `DELETE /api/communities/:communityId/admins/:memberId` — Demote a community admin
- `POST /api/communities/:communityId/ownership` — Transfer community ownership
- `GET /api/communities/available-groups` — List groups available to link
- `GET /api/communities/:communityId/groups` — List community groups
- `POST /api/communities/:communityId/groups` — Create a new group in the community
- `POST /api/communities/:communityId/groups/link` — Link an existing group to the community
- `DELETE /api/communities/:communityId/groups/:groupId` — Unlink a group from the community
- `PUT /api/communities/:communityId/groups/:groupId/pin` — Pin/unpin a community group
- `GET /api/communities/:communityId/announcements` — List announcements
- `POST /api/communities/:communityId/announcements` — Post an announcement (with optional `file`)
- `PUT /api/communities/:communityId/announcements/:messageId/pin` — Pin/unpin an announcement
- `PUT /api/communities/:communityId/announcements/:messageId/reactions` — React to an announcement
- `GET /api/communities/invitations` — List pending community invitations
- `POST /api/communities/:communityId/invitations` — Create a community invitation or invite link
- `DELETE /api/communities/:communityId/invitations/:invitationId` — Revoke an invitation
- `POST /api/communities/invitations/:invitationId/respond` — Accept or decline an invitation
- `POST /api/communities/invites/:code/join` — Join a community using an invite code
- `GET /api/communities/:communityId/join-requests` — View pending join requests (admin)
- `POST /api/communities/:communityId/join-requests/:requestId/respond` — Approve or reject a join request
- `GET /api/communities/notifications` — List community notifications
- `POST /api/communities/notifications/read` — Mark community notifications as read

### Statuses (`/api/statuses`)
- `GET /api/statuses` — Get visible active statuses from contacts and yourself
- `GET /api/statuses/mine` — Get your own active statuses
- `POST /api/statuses` — Create a text, image, or video status (`multipart/form-data` or JSON)
- `GET /api/statuses/:statusId` — Get a single status
- `GET /api/statuses/:statusId/media` — Stream status image/video media
- `POST /api/statuses/:statusId/view` — Record a status view
- `GET /api/statuses/:statusId/viewers` — Get viewer list (owner only)
- `POST /api/statuses/:statusId/replies` — Reply to a status (creates a direct message with `statusReference`)
- `PUT /api/statuses/:statusId/reaction` — Set or remove an emoji reaction
- `DELETE /api/statuses/:statusId` — Delete your own status
- `GET /api/statuses/privacy` — Get status privacy settings
- `PUT /api/statuses/privacy` — Update status privacy (`contacts`, `except`, `only`)
- `PATCH /api/statuses/mute/:contactId` — Mute or unmute a contact's statuses

---

## Socket.IO Events

Clients connect with `auth: { token: "<JWT>" }` and automatically join their personal room (`user:<userId>`).

### Messaging & Presence
- **Client → Server**: `message:send`, `messages:read`
- **Server → Client**: `presence:update`, `message:new`, `message:updated`, `message:expired`, `messages:read`, `chat:settings`

### Group Chats & Communities
- **Client → Server**: `group-chat:join`, `group-chat:leave`, `group-chat:typing`
- **Server → Client**: `group-chat:message`, `group-chat:typing`, `group-chat:read`, `group-chats:updated`, `group-chat:notification`, `group-invitations:updated`, `group:message`, `communities:updated`, `community:announcement`, `community:invitations`, `community:notifications`

### Statuses
- **Server → Client**: `status:new`, `status:updated`, `status:deleted`

### WebRTC Calls & Conferences
- **1-on-1 Calls**: `call:invite`, `call:accept` / `call:accepted`, `call:reject` / `call:rejected`, `call:end` / `call:ended`, `call:signal`
- **Conference Calls**: `call:conference:create`, `call:conference:invite`, `call:conference:invite-member`, `call:conference:join` / `call:conference:joined`, `call:conference:decline` / `call:conference:declined`, `call:conference:signal`, `call:conference:leave` / `call:conference:left`, `call:conference:end` / `call:conference:ended`

---

## Database Migration

If upgrading from an older version where community groups were embedded inside `Community` documents and messages lived in `CommunityMessage`, run the migration script from `server/`:

```bash
# Preview changes without modifying the database (PowerShell)
$env:DRY_RUN="1"; npm run migrate:communities

# Execute migration
npm run migrate:communities
```

---

## Testing

Run the backend unit test suite (`server/tests/contactController.test.js`, `server/tests/profileController.test.js`, `server/tests/statusController.test.js`):

```bash
cd server
npm test
```
