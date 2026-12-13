# WhatsUp

WhatsUp is a responsive, WhatsApp-style messaging app built with
React, Express, MongoDB, and Socket.IO.

## Features

- Email-verified account registration, sign-in, and OTP-based password reset
- Optional phone number on new accounts (stored as a contact detail; not used for SMS OTP)
- Password show/hide control
- Text status updates with 24-hour expiry, viewer lists, deletion, and emoji reactions
- Standalone group chats with member management and realtime messaging
- Communities with groups, member management, and realtime group messaging
- Community group-specific add/join/leave controls, member lists, and profile-picture previews
- Search registered users, save/remove contacts, and filter to saved contacts
- Editable profile name, bio, phone number, and profile photo with photo viewing/removal
- Persistent one-to-one text conversations
- Realtime message delivery, online presence, and read receipts
- Responsive desktop and mobile layouts

Photo/video/file messaging, message deletion and reactions, and voice/video
calls are not implemented yet. MongoDB GridFS is the planned
storage for media uploads.

## API

- `GET /api/health`
- `POST /api/auth/register/request-code` with `{ "email": "..." }`
- `POST /api/auth/register` with `{ "name": "...", "email": "...", "phoneNumber": "+15551234567", "password": "...", "code": "123456" }` (`phoneNumber` is optional)
- `POST /api/auth/login` with `{ "email": "...", "password": "..." }`
- `POST /api/auth/password/request-reset` with `{ "email": "..." }`
- `POST /api/auth/password/reset` with `{ "email": "...", "code": "123456", "password": "..." }`
- `GET /api/auth/me` (Bearer token required)
- `PUT /api/profile` with `{ "name": "...", "phoneNumber": "...", "bio": "...", "profilePicture": "data:image/jpeg;base64,..." }` (Bearer token required; email remains read-only)
- `GET /api/users?search=...` and `GET /api/chats` (Bearer token required)
- `GET /api/contacts`, `POST /api/contacts` with `{ "userId": "..." }`, and `DELETE /api/contacts/:userId` (Bearer token required)
- `GET /api/chats/:userId/messages?limit=50&before=...`
- `POST /api/chats/:userId/messages` with `{ "text": "..." }`
- `GET /api/statuses`, `POST /api/statuses` with `{ "text": "..." }`, `POST /api/statuses/:statusId/view`, `PUT /api/statuses/:statusId/reaction` with `{ "emoji": "❤️" }` (or `null` to remove it), and `DELETE /api/statuses/:statusId` (Bearer token required)
- `GET/POST /api/groups` (create with `{ "name": "...", "description": "...", "memberIds": [] }`)
- `POST /api/groups/:groupId/members`, `DELETE /api/groups/:groupId/members/:memberId`, `POST /api/groups/:groupId/leave`, and `DELETE /api/groups/:groupId`
- `GET/POST /api/groups/:groupId/messages`
- `GET /api/communities` and `POST /api/communities` with `{ "name": "...", "description": "...", "groupName": "...", "memberIds": [] }` (Bearer token required)
- `POST /api/communities/:communityId/members` with `{ "memberIds": [] }`
- `POST /api/communities/:communityId/groups` with `{ "name": "..." }`
- `POST /api/communities/:communityId/groups/:groupId/members` with `{ "memberIds": [] }`
- `DELETE /api/communities/:communityId/groups/:groupId/members/:memberId`, `POST /api/communities/:communityId/groups/:groupId/join`, and `POST /api/communities/:communityId/groups/:groupId/leave`
- `GET/POST /api/communities/:communityId/groups/:groupId/messages`

All status, group, and community endpoints require a Bearer token. Status owners
can see their viewer list and delete their own active statuses; other users can
toggle one emoji reaction per status. Group creators are admins and can add or
remove members; admins can delete a group, while any member can leave. Members
can read and send messages in standalone group chats. Direct and group chat
messages, status changes, and community membership changes are delivered to
authenticated Socket.IO clients.
Community owners and group creators can add people to a specific group and
remove its members. Community members can view group/community member lists,
open profile-picture previews, and join or leave a group without leaving the
community.

## Configure and run

Set `MONGO_URI` and `JWT_SECRET` in `server/.env`. `PORT` is optional and
defaults to `5000`. `MONGODB_DNS_SERVERS` is optional; set it only if Node.js
cannot resolve your MongoDB Atlas SRV record with the system DNS defaults.

Email verification and password reset require SMTP settings: `SMTP_HOST`,
`SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS`. `SMTP_SECURE` and `SMTP_FROM` are
optional. If `server/.env` does not exist, copy `server/.env.example` to create
it. If it already exists, preserve its database/JWT values and add the SMTP
settings there. For Gmail, use a newly generated app password rather than your
regular account password. Keep `.env` private. Without SMTP configuration, the
server returns a clear configuration error when an email code is requested.

Install dependencies once in each folder:

```powershell
Set-Location 'C:\Users\reddi\whatsapp-clone\server'
npm install

Set-Location 'C:\Users\reddi\whatsapp-clone\client'
npm install
```

Run the backend and frontend in separate terminals:

```powershell
Set-Location 'C:\Users\reddi\whatsapp-clone\server'
npm run dev
```

```powershell
Set-Location 'C:\Users\reddi\whatsapp-clone\client'
npm run dev
```

Open the Vite URL printed in the client terminal (usually
`http://localhost:5173`).
