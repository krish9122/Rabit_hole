# 🐇 Rabbit Hole — Backend

TypeScript/Express 5 & Socket.IO 4 backend for **Rabbit Hole**—ephemeral, real-time, password-protected chat rooms with dual identity support (Registered Users & Anonymous Guests), PostgreSQL persistence via Prisma 7, and automated room expiration cleanup.

---

## ✨ Key Features

- **Dual Identity Authentication**
  - **Registered Users:** Account registration (`accountId`, password, recovery key), login/logout, and revocable `Session` records via HTTP-only cookies.
  - **Guest Access:** Room-scoped `GuestSession` authentication using a room ID, room password, and temporary codename.
- **Real-Time WebSockets (Socket.IO)**
  - Authenticated Socket.IO connections (`socket-auth.middleware.ts`), session re-validation (`isSocketSessionValid`), room membership checks, and per-user message rate limiting.
- **Ephemeral Rooms & Scheduled Cleanup**
  - Password-protected rooms with `expiresAt` timestamps (`ACTIVE`, `EXPIRED`, `CLOSED`).
  - Owner-only expiration extension for both registered users and guests.
  - Recurring `node-cron` scheduler (`* * * * *`) with overlap protection and graceful shutdown.
- **Automatic Ownership Transfer**
  - When a room owner leaves, ownership transfers to another active member (`ownership_transferred`) or closes the room (`room_closed`) if no active members remain.
- **Security Pipeline**
  - `argon2` hashing, `helmet` headers, strict `CORS_ORIGIN` allowlist, Origin/Referer `csrfProtection`, `zod` request/param validation, and tiered `express-rate-limit` limiters.

---

## 🏗️ Backend Architecture

```mermaid
flowchart LR
  REQ["HTTP / Socket.IO Request"] --> SEC["Helmet + CORS + CSRF Origin Check + Rate Limiter"]
  SEC --> ROUTES["/v1/api Routers (auth, rooms, guest, messages, health)"]
  SEC --> WS["Socket.IO (room-handler)"]
  ROUTES --> MODULES["Domain Modules (auth, rooms, users, messages)"]
  WS --> MODULES
  MODULES --> PRISMA["Prisma 7 (@prisma/adapter-pg)"]
  PRISMA --> PG[("PostgreSQL")]
  CRON["node-cron Room Cleanup (* * * * *)"] --> PRISMA
```

---

## ⏳ Room Lifecycle & Ownership Transfer

```mermaid
flowchart TD
  A["Room Created (status: ACTIVE)"] --> B{"Event"}
  B -->|"Owner extends expiration"| C["Update expiresAt (remains ACTIVE)"]
  B -->|"expiresAt reached"| D["node-cron Cleanup (* * * * *)"]
  D --> E["Expired Rooms Purged"]
  B -->|"Owner leaves room"| F{"Other active members?"}
  F -->|"Yes"| G["Transfer ownership & emit 'ownership_transferred'"]
  G --> A
  F -->|"No"| H["Close room (CLOSED) & emit 'room_closed'"]
```

---

## 📁 Directory Structure

```text
back_end/
├── prisma/
│   └── schema.prisma            # User, Session, Room, RoomMember, GuestSession, Message
├── src/
│   ├── config/
│   │   ├── database.ts          # Prisma client & PostgreSQL pool setup
│   │   └── env.ts               # Zod-validated environment configuration
│   ├── middleware/              # auth, guest-auth, csrf, ratelimit, validation, error-handler, not-found
│   ├── modules/
│   │   ├── auth/                # Register, login, logout, /me
│   │   ├── rooms/               # Room creation, expiration extension, cron cleanup scheduler
│   │   ├── users/               # Guest login/profile, user & guest join/leave + ownership transfer
│   │   └── messages/            # Message persistence & history (registered + guest)
│   ├── routes/                  # Express routers mounted under /v1/api
│   ├── socket/                  # Socket.IO auth, session validation, rate limits, & room handlers
│   ├── app.ts                   # Express app & middleware registration
│   └── server.ts                # HTTP + Socket.IO bootstrap & graceful shutdown
└── tests/                       # Vitest unit & isolated integration suites
```

---

## 🗄️ Database Schema

Defined in `prisma/schema.prisma`:

- **`User`** — Registered accounts (`accountId`, `passwordHash`, `recoveryKeyHash`).
- **`Session`** — Revocable, expiring sessions for registered users.
- **`Room`** — Password-protected rooms with `status` (`ACTIVE` | `EXPIRED` | `CLOSED`), `expiresAt`, creator, and `ownerMember`.
- **`RoomMember`** — Links a `USER` or `GUEST` to a room with a unique `codename`, `role` (`OWNER` | `MEMBER`), and `leftAt`.
- **`GuestSession`** — Room-scoped, revocable sessions for guest members.
- **`Message`** — Persisted messages (up to 5,000 characters) tied to `Room` and `RoomMember`.

---

## 🚀 Setup & Running Locally

### Prerequisites

- **Node.js** 20+ and **npm**
- **PostgreSQL** running locally or remotely

### Installation & Configuration

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and configure:

   ```env
   NODE_ENV=development
   PORT=3000
   DATABASE_URL=postgresql://<user>:<password>@localhost:5432/<database_name>?schema=public
   CORS_ORIGIN=http://localhost:5173
   ```

   *(Comma-separated origins are supported in `CORS_ORIGIN`.)*

3. Generate the Prisma client and apply migrations:

   ```bash
   npm run db:generate
   npm run db:migrate
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

   Verify health at `GET http://localhost:3000/v1/api/health`.

---

## 🔌 API & Socket.IO Reference

All HTTP endpoints are mounted under **`/v1/api`**. State-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) require a trusted `Origin` or `Referer` matching `CORS_ORIGIN`.

- **Health:** `GET /v1/api/health`
- **Auth (`/v1/api/auth`):** `POST /register`, `POST /loginUser`, `POST /logoutUser`, `GET /me`, `PATCH /rooms/:roomId/leave`
- **Rooms (`/v1/api/rooms`):** `POST /`, `POST /:roomId/join`, `PATCH /:roomId/leave`, `PATCH /:roomId/extend-expiration`
- **Guest (`/v1/api/guest`):** `POST /rooms/:roomId`, `GET /rooms/:roomId/me`, `DELETE /rooms/:roomId/leave`, `PATCH /rooms/:roomId/extend-expiration`
- **Messages (`/v1/api/rooms`):**
  - Registered: `POST /reg_users/:roomId/messages`, `GET /reg_users/rooms/:roomId/messages`
  - Guest: `POST /guests/:roomId/messages`, `GET /guest/rooms/:roomId/messages`
- **Socket.IO Events:**
  - Client → Server: `join_room`, `leave_room`, `send_message`
  - Server → Client: `new_message`, `ownership_transferred`, `room_closed`

---

## 📜 Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start dev server with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm start` | Run compiled production server |
| `npm test` | Run Vitest test suite |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:isolated` | Run isolated integration tests |
| `npm run typecheck:test` | Type-check test files (`tsconfig.test.json`) |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:validate` | Validate Prisma schema |
| `npm run db:migrate` | Create/apply development migrations |
