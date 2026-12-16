# Rabbit Hole Frontend Integration Guide

This document describes the backend contract available to the Rabbit Hole frontend. The current `front_end` directory is empty, so it documents backend capabilities rather than claiming which endpoints the frontend already uses.

## Base URL and browser credentials

The API is mounted under `/v1/api`. For local development, the backend origin is usually `http://localhost:3000`.

Authentication is cookie-based:

- Registered user: `sessionToken`
- Guest: `guestSessionToken`

Both cookies are `HttpOnly`; frontend JavaScript cannot read them. The browser stores them from login/join responses and sends them on credentialed requests. Use `credentials: "include"` with `fetch`, or `withCredentials: true` with Axios:

```ts
const response = await fetch(`${API_BASE}/v1/api/auth/me`, {
  credentials: "include",
});
```

For Socket.IO, connect to the same backend origin and enable credentials:

```ts
const socket = io(API_BASE, { withCredentials: true });
```

The browser supplies the cookie during the Socket.IO handshake. Do not try to read or manually copy the `HttpOnly` cookie in frontend code. The server uses the default `/socket.io/` path.

The backend enables credentialed CORS. Its `CORS_ORIGIN` setting must include the frontend origin; it defaults to `http://localhost:5173`. Cookies use `SameSite=Lax`; in production, deploy the frontend and API in a cookie-compatible site arrangement. The cookie is `Secure` in production.

## HTTP response and error format

Most successful responses use this envelope:

```json
{
  "statusCode": 200,
  "data": {},
  "message": "success",
  "success": true
}
```

Application errors commonly use:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    { "field": "codename", "message": "..." }
  ],
  "data": null
}
```

Unexpected errors may instead use:

```json
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Internal server error"
  }
}
```

Check the HTTP status as well as the response body. Common statuses include 400 (invalid input), 401 (missing/invalid authentication or incorrect credentials), 403 (not an active member or not the owner), 404 (room or active membership not found), 409 (codename conflict or permanently left room), and 410 (room unavailable or expired).

## HTTP endpoints

All paths are relative to `/v1/api`.

### Registered-user authentication

| Method and path | Purpose | Request body | Success |
| --- | --- | --- | --- |
| `POST /auth/register` | Create an account and establish a session | `{ "password": "..." }` | HTTP 201; sets `sessionToken`; `data.user` and `data.recoveryKey` |
| `POST /auth/loginUser` | Log in | `{ "accountId": "RH-...", "password": "..." }` | HTTP 200; sets `sessionToken`; `data.user` |
| `GET /auth/me` | Restore/check registered login | None | HTTP 200; `data` is the user profile |
| `POST /auth/logoutUser` | Revoke the session, clear cookie, disconnect sockets using that session | None | HTTP 200; `data: null` |

Registration returns the recovery key once. The account ID format is `RH-` followed by 32 hexadecimal characters. Login trims and uppercases the supplied account ID.

### Rooms and registered users

| Method and path | Purpose | Request body | Success |
| --- | --- | --- | --- |
| `POST /rooms` | Create a room | `{ "name": "...", "password": "...", "codename": "...", "expiresAt": "ISO-8601" }` | HTTP 201; `data.room`, `data.member` |
| `POST /rooms/:roomId/join` | Join a room as a registered user | `{ "password": "...", "codename": "..." }` | HTTP 201 for a new membership; 200 for existing active membership; `data.member`, `data.room` |
| `PATCH /rooms/:roomId/leave` | Permanently leave a room | None | HTTP 200; `data.member` |
| `PATCH /rooms/:roomId/extend-expiration` | Extend expiry; current room owner only | `{ "expiresAt": "ISO-8601" }` | HTTP 200; `data.updatedRoomExpiration` |

There is a duplicate registered leave route at `PATCH /auth/rooms/:roomId/leave`. Prefer `/rooms/:roomId/leave` for frontend use.

Creating a room gives its creator the `OWNER` role. A registered user joining another user's room always gets `MEMBER`. Rejoining while already an active member returns that existing membership. A permanently departed member cannot rejoin the same room. A previously used codename remains reserved while the room exists.

When the current owner permanently leaves, ownership transfers to the oldest active remaining member. If none remain, the room is closed. Leaving does not revoke the registered user's account session.

### Guest endpoints

| Method and path | Purpose | Request body | Success |
| --- | --- | --- | --- |
| `POST /guest/rooms/:roomId` | Join a room as a guest | `{ "password": "...", "codename": "..." }` | HTTP 200; sets `guestSessionToken`; `data.member`, `data.room` |
| `GET /guest/me` | Restore/check guest session | None | HTTP 200; `data` is the guest profile |
| `DELETE /guest/rooms/:roomId/leave` | Permanently leave as guest | None | HTTP 200; `data.member`; clears guest cookie |
| `PATCH /guest/rooms/:roomId/extend-expiration` | Guest owner extends expiry | `{ "expiresAt": "ISO-8601" }` | HTTP 200; `data.updatedRoomExpiration` |

Guest join creates a guest membership and session. Its token is set only as an `HttpOnly` cookie, not returned in JSON. Permanent guest leave marks the membership as departed and revokes the guest session. Guest codenames remain reserved for the room's lifetime.

### Messages and history

| Method and path | Purpose | Request body/query | Success |
| --- | --- | --- | --- |
| `POST /rooms/reg_users/:roomId/messages` | Send a message over HTTP as a registered user | Body: `{ "content": "..." }` | HTTP 201; message object in `data` |
| `GET /rooms/reg_users/rooms/:roomId/messages` | Fetch history as registered user | Query: `cursor`, `limit` | HTTP 200; `data.messages`, `data.hasMore`, `data.nextCursor` |
| `POST /rooms/guests/:roomId/messages` | Send a message over HTTP as a guest | Body: `{ "content": "..." }` | HTTP 201; message object in `data` |
| `GET /rooms/guest/rooms/:roomId/messages` | Fetch history as guest | Query: `cursor`, `limit` | HTTP 200; `data.messages`, `data.hasMore`, `data.nextCursor` |

Messages must contain 1–5000 non-whitespace characters after trimming. History `limit` defaults to 30 and must be between 1 and 50. Pages are returned oldest-to-newest within each page. When `hasMore` is true, pass `nextCursor` as `cursor` to retrieve the next older page. History is available only to active members of an active, unexpired room.

The `Message` shape returned by send/history includes fields such as `id`, `content`, `type`, timestamps, and sender information (`id`/`codename` in history; `codename` in send responses). Message type is currently `TEXT`.

### Health

| Method and path | Purpose | Success |
| --- | --- | --- |
| `GET /health` | Check API availability | HTTP 200 with `{ "success": true, "message": "Rabbit Hole API is running" }` |

## Validation rules

- All `roomId` path parameters are UUIDs.
- Account registration password: 8–128 characters.
- Room name: trimmed, 1–80 characters.
- Room creation password: 8–128 characters.
- Join password: 1–128 characters.
- Codename: trimmed, 3–30 characters.
- Room expiry: a valid date/time in the future.
- Message content: trimmed, 1–5000 characters.
- History limit: integer 1–50; default 30.

## Socket.IO contract

Connect to `API_BASE` using the browser's credentialed cookie handshake. Registered users authenticate with `sessionToken`; guests authenticate with `guestSessionToken`.

All client events below accept one JSON object and an acknowledgement callback.

### `join_room`

Payload:

```json
{ "roomId": "<room UUID>" }
```

Success acknowledgement:

```json
{
  "success": true,
  "message": "Successfully joined room",
  "roomId": "<room UUID>"
}
```

The user must have an active membership. Guests can join only the room attached to their guest session.

### `send_message`

Payload:

```json
{ "roomId": "<room UUID>", "content": "Hello" }
```

Success acknowledgement:

```json
{
  "success": true,
  "message": "Message sent successfully",
  "data": {
    "id": "<message UUID>",
    "roomId": "<room UUID>",
    "senderMemberId": "<member UUID>",
    "content": "Hello",
    "type": "TEXT",
    "createdAt": "<timestamp>",
    "sender": { "codename": "NightOwl" }
  }
}
```

Other room participants receive a `new_message` event with the saved message. The sender receives the message through its acknowledgement, not its own broadcast. The server limits sending to five messages per member per ten seconds.

### `leave_room`

Payload:

```json
{ "roomId": "<room UUID>" }
```

Success acknowledgement:

```json
{
  "success": true,
  "message": "You have left the live room",
  "roomId": "<room UUID>"
}
```

This leaves the live Socket.IO room only. It does not permanently remove the database membership; use the HTTP leave endpoint for that.

### Socket failure behavior

- Invalid payloads receive an acknowledgement with `success: false` and an explanatory `message`.
- Invalid/revoked/expired sessions receive `Your session is invalid or expired. Please reconnect.` and the socket is disconnected.
- An unavailable room during `send_message` receives `Room is unavailable or expired`; that socket leaves the unavailable room but stays connected.
- A user who is not an active member is rejected.

## Frontend data values

- Room role: `OWNER` or `MEMBER`.
- Identity type: `USER` or `GUEST`.
- Room status: `ACTIVE`, `EXPIRED`, or `CLOSED`.
- Message type: currently `TEXT`.
- Date values are ISO-8601 timestamps; display them in the user's local timezone.

## Backend capabilities not currently exposed

There is no route to list/browse rooms, fetch room details by ID, list a user's memberships, or restore room state by ID. The UI must keep the room ID returned by create/join or obtain it through an invite/link flow. There is no private-chat API. Expired rooms are deleted by background cleanup, after which their message history is also unavailable.

## Route source files

- Mounts and global middleware: `src/app.ts`
- Authentication: `src/routes/auth.rout.ts`
- Rooms: `src/routes/room.rout.ts`
- Guests: `src/routes/guest.rout.ts`
- Messaging/history: `src/routes/message.rout.ts`
- Health: `src/routes/helth.rout.ts`
- HTTP validation: `src/modules/rooms/room.validation.ts`, `src/modules/auth/auth.validation.ts`, `src/modules/auth/login.validation.ts`, `src/modules/messages/message.validation.ts`
- Socket events: `src/socket/room-handler.ts`
