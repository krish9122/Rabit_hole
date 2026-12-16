# Manual Socket.IO session validation with Postman

This plan matches the current server event names and acknowledgements in `src/socket/room-handler.ts`. Use only a dedicated local test database and disposable users, rooms, and sessions. Do not point the API or SQL client at production or your normal development database.

## Postman setup

The repository includes a Postman Native Git Socket.IO collection at `postman/collections/Socket.IO Session Validation`. Open the repository in Postman Desktop Local View to see it. Postman supports Socket.IO requests, saved event messages, acknowledgement toggles, and event listeners. A Socket.IO collection is multi-protocol and cannot contain HTTP requests, so use the existing HTTP collection or a separate HTTP request for guest leave. [Postman Socket.IO requests](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/websocket/create-a-socketio-request), [Socket.IO event messages and acknowledgements](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/websocket/work-with-websocket-messages), [Socket.IO collections](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/websocket/save-websocket-requests)

Set local-only Postman collection variables (do not put real tokens in Initial/shared values, commit them, or export them):

| Variable | Value |
| --- | --- |
| `SOCKET_URL` | `http://localhost:3000` |
| `roomId` | UUID for the disposable room |
| `sessionToken` | Raw token from a disposable registered user's login cookie, local only |
| `observerSessionToken` | Raw session cookie for a second active room member, local only |
| `guestSessionToken` | Raw guest cookie from guest join, local only |
| `probeId` | Unique short value for each test run, such as a timestamp |

Start the API with `NODE_ENV=test`, `PORT=3000`, and a `DATABASE_URL` that points to the dedicated test database (for example, a local database named `rabbit_hole_test`). Confirm in SQL that `SELECT current_database();` returns that database before making any changes. Apply the project's migrations there, then create a disposable registered user, active room, and room membership using the API. Create the guest through `POST /v1/api/guest/rooms/:roomId` and copy the returned `guestSessionToken` cookie into the local variable. Keep the room owner and observer membership active for the broadcast test.

In Postman, open a Socket.IO request, use `http://localhost:3000`, and set the `Cookie` handshake header as shown in the collection. The server uses the default `/socket.io/` path and Socket.IO v4. Enable the message's **Ack** option for each client event. The saved collection messages already set `acknowledgement: true`. Postman documents the acknowledgement response in the received message stream; no custom callback code is required.

## Actual event contracts

All event payloads are one JSON argument. Select Ack for each emitted event.

| Event | Payload | Successful acknowledgement |
| --- | --- | --- |
| `join_room` | `{"roomId":"<room UUID>"}` | `{"success":true,"message":"Successfully joined room","roomId":"<room UUID>"}` |
| `send_message` | `{"roomId":"<room UUID>","content":"<unique probe>"}` | `{"success":true,"message":"Message sent successfully","data":{...}}` |
| `leave_room` | `{"roomId":"<room UUID>"}` | `{"success":true,"message":"You have left the live room","roomId":"<room UUID>"}` |

For a failed session check, all three handlers acknowledge `{"success":false,"message":"Your session is invalid or expired. Please reconnect."}` and then force-disconnect the socket. Expect Postman to show that acknowledgement followed by a disconnected state. `send_message` rejection occurs before message persistence or `new_message` broadcast.

## Tests

### 1. Valid registered-user session

1. Open **Registered User Socket** and connect with `Cookie: sessionToken={{sessionToken}}`.
2. Emit `join_room` with `{"roomId":"{{roomId}}"}` and Ack enabled.
3. Expect a successful Socket.IO connection and the successful `join_room` acknowledgement above.

### 2. Revoke a registered session while connected

1. Connect and successfully emit `join_room` as in Test 1.
2. Open a second Postman request using **Observer Socket** and a different active member's session. Emit `join_room` successfully. Ensure its `new_message` listener is on.
3. In SQL, identify the registered test session using the test account ID, not a raw cookie/token; revoke it with the update below.
4. Without disconnecting the sender, emit `send_message` with a unique content value, for example `SocketValidationProbe-revoke-20261214-01`.
5. Expect the invalid-session acknowledgement and sender disconnect. The observer must receive no `new_message` for the probe. The SQL count query below must return zero.

### 3. Expired registered-user session

1. Start with a disposable session that is not already expired. Connect and join the room first.
2. Set its `expiresAt` to a past time with the SQL below.
3. Emit `send_message` using a unique probe. Expect the invalid-session acknowledgement and disconnect, with no stored probe and no observer broadcast.

If instead you set expiration before connecting, `socketAuthMiddleware` rejects the handshake; Postman reports a connection error (`Invalid or expired session`) and no event acknowledgement exists because no socket was established.

### 4. Revoke a guest session

1. Connect using **Guest User Socket** with `Cookie: guestSessionToken={{guestSessionToken}}` and emit `join_room` for the guest's assigned room.
2. Find the guest session row by the test room ID and guest codename (never by raw token) and update `revokedAt` using SQL below.
3. Emit `send_message` with a unique probe. Expect the invalid-session acknowledgement and forced disconnect. Verify no message row and no `new_message` on the observer.

### 5. Permanently leave as a guest over HTTP

1. Connect the guest socket and join the room.
2. In a separate ordinary Postman HTTP request send `DELETE {{SOCKET_URL}}/v1/api/guest/rooms/{{roomId}}/leave` with `Cookie: guestSessionToken={{guestSessionToken}}`.
3. Expect HTTP 200. The guest leave operation sets `leftAt` and revokes the guest session.
4. Emit `send_message` on the still-open Socket.IO connection. Expect the invalid-session acknowledgement and forced disconnect, with no message saved or broadcast.

### 6a. Close a room after a registered user joins

1. Use a dedicated disposable room and an active registered member. Connect the member and successfully emit `join_room`.
2. Keep the socket and a second observer socket connected. Confirm the observer has joined the room and is listening for `new_message`.
3. Set the room status to `CLOSED` using the SQL below.
4. Emit `send_message` with unique content such as `SocketValidationProbe-closed-{{probeId}}` and Ack enabled.
5. Record the acknowledgement and socket status. Query `Message` for the exact probe and check the observer for `new_message`.

Current-code expectation: registered `isSocketSessionValid()` returns true because it only validates the session. `sendMessage()` then detects the closed room in its transaction and prevents persistence. `room-handler.ts` catches that error and acknowledges `{"success":false,"message":"Unable to send message"}`. The socket remains connected and remains in its Socket.IO room; no broadcast should be emitted because broadcasting follows successful persistence. This differs from session invalidation, which returns the invalid-session acknowledgement and disconnects.

### 6b. Expire a room after a registered user joins

Repeat Test 6a with a second disposable room, but set `expiresAt` to a past time instead of changing status. Use a fresh connection and probe. Current-code expectation is the same generic failure acknowledgement, no message row, no `new_message`, and the socket remains connected in the Socket.IO room.

`room-handler.ts` does not explicitly check `ACTIVE`/`expiresAt` in its `send_message` handler. The downstream `sendMessage()` service in `src/modules/messages/message.service.ts` does check both inside a database transaction before inserting the message. Therefore ordinary closed/expired-room attempts are rejected and are neither saved nor broadcast. The handler does not disconnect the registered socket or remove it from its Socket.IO room, and its generic acknowledgement hides the service's 410 reason. This is the behavior to record as a lifecycle/session-handling concern; do not interpret the still-open socket alone as successful message authorization.

For comparison, a guest's `isSocketSessionValid()` checks its associated room status and expiration, so a guest send after close/expiry receives the invalid-session acknowledgement and is disconnected.

## SQL for disposable test records

Run these only after verifying `current_database()` is your dedicated test database. Replace UUID and account/codename values with disposable test values. Session selection and updates use database IDs; raw session cookies and token hashes are never in the SQL.

Find a registered user's session by account ID:

```sql
SELECT s."id", s."expiresAt", s."revokedAt"
FROM "Session" AS s
JOIN "User" AS u ON u."id" = s."userId"
WHERE u."accountId" = '<disposable-account-id>'
ORDER BY s."createdAt" DESC;
```

Revoke it while keeping the socket open:

```sql
UPDATE "Session"
SET "revokedAt" = NOW()
WHERE "id" = '<session-uuid>'::uuid
RETURNING "id", "revokedAt";
```

Expire it while keeping the socket open:

```sql
UPDATE "Session"
SET "expiresAt" = NOW() - INTERVAL '1 minute'
WHERE "id" = '<session-uuid>'::uuid
RETURNING "id", "expiresAt";
```

Find a guest session via room and codename:

```sql
SELECT gs."id", gs."expiresAt", gs."revokedAt", rm."leftAt"
FROM "GuestSession" AS gs
JOIN "RoomMember" AS rm ON rm."id" = gs."memberId"
WHERE rm."roomId" = '<room-uuid>'::uuid
  AND rm."codename" = '<disposable-guest-codename>';
```

Revoke the guest session:

```sql
UPDATE "GuestSession"
SET "revokedAt" = NOW()
WHERE "id" = '<guest-session-uuid>'::uuid
RETURNING "id", "revokedAt";
```

After permanent guest leave, verify the historical membership and revoked session remain present:

```sql
SELECT rm."id" AS "memberId", rm."roomId", rm."codename", rm."leftAt",
       gs."id" AS "guestSessionId", gs."revokedAt"
FROM "RoomMember" AS rm
JOIN "GuestSession" AS gs ON gs."memberId" = rm."id"
WHERE rm."roomId" = '<room-uuid>'::uuid
  AND rm."codename" = '<disposable-guest-codename>';
```

Close or expire a disposable room (set `updatedAt` because Prisma marks it required):

```sql
UPDATE "Room"
SET "status" = 'CLOSED', "updatedAt" = NOW()
WHERE "id" = '<room-uuid>'::uuid
RETURNING "id", "status", "expiresAt";
```

```sql
UPDATE "Room"
SET "expiresAt" = NOW() - INTERVAL '1 minute', "updatedAt" = NOW()
WHERE "id" = '<room-uuid>'::uuid
RETURNING "id", "status", "expiresAt";
```

Verify a probe was not persisted; expect `0`:

```sql
SELECT COUNT(*)
FROM "Message"
WHERE "roomId" = '<room-uuid>'::uuid
  AND "content" = 'SocketValidationProbe-closed-<probe-id>';
```

For another test, change the literal content to that test's unique probe. To check that the guest's previous message history remains, query by the historical member id before any test cleanup deletes the room. Reset/recreate disposable rows between cases rather than reusing revoked/expired sessions.

## What Postman can and cannot establish

- Postman can connect, send events, show acknowledgement payloads, listen for `new_message`, and show a socket disconnect.
- A second connected observer is required to check whether `new_message` was broadcast. The sender does not receive its own broadcast because the server uses `socket.to(room)`.
- SQL is required to prove that no message was persisted and to safely revoke/expire disposable DB records.
- The guest leave HTTP operation must run in a separate HTTP request; Postman Native Git multi-protocol collections cannot mix HTTP and Socket.IO requests.
- Postman’s response pane can display ACKs, but its collection message schema does not provide automated assertions over those ACKs. For scripted timeout/assertion behavior, use the existing `src/test-socket.ts` client or the automated Vitest integration tests.

No manual Postman or database test was executed while preparing this plan.

## Execution record

These are prepared instructions, not executed tests. Fill in actual observations while running them in the dedicated test environment.

| Test | Execution status | Actual result | Expected result | Pass/fail | Security issue |
| --- | --- | --- | --- | --- | --- |
| 1. Valid registered session | Not executed | Not observed | Connect and `join_room` acknowledgement succeeds | Not run | None assessed |
| 2. Revoked registered session | Not executed | Not observed | Invalid-session acknowledgement, disconnect, no row or broadcast | Not run | None assessed |
| 3. Expired registered session | Not executed | Not observed | Invalid-session acknowledgement, disconnect, no row or broadcast | Not run | None assessed |
| 4. Revoked guest session | Not executed | Not observed | Invalid-session acknowledgement, disconnect, no row or broadcast | Not run | None assessed |
| 5. Guest permanently leaves | Not executed | Not observed | HTTP leave succeeds; subsequent socket send rejected and disconnected; history retained | Not run | None assessed |
| 6a. Registered room closed | Not executed | Not observed | Generic send failure; no row/broadcast; current code leaves socket connected | Not run | Connected socket remains subscribed after room closes |
| 6b. Registered room expired | Not executed | Not observed | Generic send failure; no row/broadcast; current code leaves socket connected | Not run | Connected socket remains subscribed after room expires |
