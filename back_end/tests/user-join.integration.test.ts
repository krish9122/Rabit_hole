import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import argon2 from "argon2";
import { Server } from "socket.io";
import { io as createSocketClient, type Socket as ClientSocket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/database.js";
import { createRoom } from "../src/modules/rooms/room.service.js";
import { userJoinRoom } from "../src/modules/users/userJoin.service.js";
import { registerRoomHandlers } from "../src/socket/room-handler.js";
import { setSocketServer } from "../src/socket/socket-instance.js";
import { socketAuthMiddleware } from "../src/socket/socket-auth.middleware.js";
import { getGuestCookieName } from "../src/utils/guest-cookie.js";

const roomPassword = "test-room-password";
const trustedOrigin = env.allowedOrigins[0];
const createdRoomIds: string[] = [];
const createdUserIds: string[] = [];
let httpServer: ReturnType<typeof createServer>;
let socketServer: Server;
let baseUrl: string;

interface TestUser {
  id: string;
  sessionToken: string;
  cookie: string;
}

const createTestUser = async (): Promise<TestUser> => {
  const sessionToken = randomBytes(32).toString("base64url");
  const user = await prisma.user.create({
    data: {
      accountId: `TEST-${randomBytes(12).toString("hex")}`,
      passwordHash: await argon2.hash("test-user-password"),
      recoveryKeyHash: await argon2.hash("test-recovery-key"),
      sessions: {
        create: {
          tokenHash: createHash("sha256").update(sessionToken).digest("hex"),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    },
    select: { id: true },
  });
  createdUserIds.push(user.id);
  return { id: user.id, sessionToken, cookie: `sessionToken=${sessionToken}` };
};

const createTestRoom = async (owner: TestUser, name = "Join Test Room") => {
  const result = await createRoom({
    userId: owner.id,
    name,
    password: roomPassword,
    codename: `Owner${randomBytes(3).toString("hex")}`,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  createdRoomIds.push(result.room.id);
  return result;
};

const requestJoin = (roomId: string, cookie: string | undefined, body: unknown) =>
  fetch(`${baseUrl}/v1/api/rooms/${roomId}/join`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: trustedOrigin,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });

const connectSocket = (cookie: string): Promise<ClientSocket> => new Promise((resolve, reject) => {
  const socket = createSocketClient(baseUrl, {
    extraHeaders: { cookie },
    transports: ["websocket"],
    forceNew: true,
  });
  socket.once("connect", () => resolve(socket));
  socket.once("connect_error", reject);
});

const emitAck = <T>(socket: ClientSocket, event: string, data: unknown): Promise<T> =>
  new Promise((resolve) => socket.emit(event, data, resolve));

beforeAll(async () => {
  if (!process.env.DATABASE_URL?.includes("rabbit_hole_test")) {
    throw new Error("Tests must run through npm run test:isolated against the isolated test database");
  }

  httpServer = createServer(app);
  socketServer = new Server(httpServer, { cors: { origin: "*" } });
  setSocketServer(socketServer);
  socketServer.use(socketAuthMiddleware);
  registerRoomHandlers(socketServer);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  if (createdRoomIds.length > 0) {
    await prisma.room.deleteMany({ where: { id: { in: createdRoomIds.splice(0) } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds.splice(0) } } });
  }
});

afterAll(async () => {
  socketServer?.close();
  if (httpServer?.listening) await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await prisma.$disconnect();
});

describe("registered user room joining service", () => {
  it("creates a safe USER/MEMBER record and preserves room ownership without a guest session", async () => {
    const owner = await createTestUser();
    const joiningUser = await createTestUser();
    const { room, member: ownerMember } = await createTestRoom(owner);

    const result = await userJoinRoom({
      roomId: room.id,
      userId: joiningUser.id,
      password: roomPassword,
      codename: "NightOwl",
    });

    expect(result.alreadyMember).toBe(false);
    expect(result.member).toMatchObject({ roomId: room.id, codename: "NightOwl", role: "MEMBER" });
    const stored = await prisma.roomMember.findUniqueOrThrow({ where: { id: result.member.id } });
    expect(stored.userId).toBe(joiningUser.id);
    expect(stored.identityType).toBe("USER");
    expect(stored.role).toBe("MEMBER");
    expect(await prisma.guestSession.count({ where: { memberId: stored.id } })).toBe(0);
    expect((await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).ownerMemberId).toBe(ownerMember.id);
  });

  it("returns 404 for a missing room and 401 for a bad password", async () => {
    const user = await createTestUser();
    await expect(userJoinRoom({ roomId: randomUUID(), userId: user.id, password: roomPassword, codename: "NightOwl" }))
      .rejects.toMatchObject({ statusCode: 404 });
    const { room } = await createTestRoom(await createTestUser());
    await expect(userJoinRoom({ roomId: room.id, userId: user.id, password: "incorrect", codename: "NightOwl" }))
      .rejects.toMatchObject({ statusCode: 401 });
  });

  it.each([
    { status: "ACTIVE" as const, expiresAt: new Date(Date.now() - 1_000), expected: 410 },
    { status: "CLOSED" as const, expiresAt: new Date(Date.now() + 60_000), expected: 410 },
  ])("rejects unavailable rooms with $expected", async ({ status, expiresAt, expected }) => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { room } = await createTestRoom(owner);
    await prisma.room.update({ where: { id: room.id }, data: { status, expiresAt } });
    await expect(userJoinRoom({ roomId: room.id, userId: member.id, password: roomPassword, codename: "NightOwl" }))
      .rejects.toMatchObject({ statusCode: expected });
  });

  it("returns the existing active membership without creating another row", async () => {
    const user = await createTestUser();
    const { room } = await createTestRoom(await createTestUser());
    const first = await userJoinRoom({ roomId: room.id, userId: user.id, password: roomPassword, codename: "NightOwl" });
    const second = await userJoinRoom({ roomId: room.id, userId: user.id, password: roomPassword, codename: "DifferentName" });
    expect(second.alreadyMember).toBe(true);
    expect(second.member.id).toBe(first.member.id);
    expect(await prisma.roomMember.count({ where: { roomId: room.id, userId: user.id } })).toBe(1);
  });

  it("rejects rejoining after permanent leave and never frees a reserved codename", async () => {
    const user = await createTestUser();
    const { room } = await createTestRoom(await createTestUser());
    const first = await userJoinRoom({ roomId: room.id, userId: user.id, password: roomPassword, codename: "NightOwl" });
    await prisma.roomMember.update({ where: { id: first.member.id }, data: { leftAt: new Date() } });
    await expect(userJoinRoom({ roomId: room.id, userId: user.id, password: roomPassword, codename: "NewName" }))
      .rejects.toMatchObject({ statusCode: 409 });
    const other = await createTestUser();
    await expect(userJoinRoom({ roomId: room.id, userId: other.id, password: roomPassword, codename: "NightOwl" }))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(await prisma.roomMember.count({ where: { roomId: room.id } })).toBe(2);
  });

  it("rejects a codename already used by another member", async () => {
    const { room } = await createTestRoom(await createTestUser());
    const one = await createTestUser();
    const two = await createTestUser();
    await userJoinRoom({ roomId: room.id, userId: one.id, password: roomPassword, codename: "NightOwl" });
    await expect(userJoinRoom({ roomId: room.id, userId: two.id, password: roomPassword, codename: "NightOwl" }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("safely resolves concurrent duplicate joins and concurrent codename claims", async () => {
    const { room } = await createTestRoom(await createTestUser());
    const sameUser = await createTestUser();
    const duplicateResults = await Promise.all([
      userJoinRoom({ roomId: room.id, userId: sameUser.id, password: roomPassword, codename: "ConcurrentOne" }),
      userJoinRoom({ roomId: room.id, userId: sameUser.id, password: roomPassword, codename: "ConcurrentTwo" }),
    ]);
    expect(duplicateResults.map(({ alreadyMember }) => alreadyMember).sort()).toEqual([false, true]);
    expect(await prisma.roomMember.count({ where: { roomId: room.id, userId: sameUser.id } })).toBe(1);

    const userA = await createTestUser();
    const userB = await createTestUser();
    const claims = await Promise.allSettled([
      userJoinRoom({ roomId: room.id, userId: userA.id, password: roomPassword, codename: "SharedCodename" }),
      userJoinRoom({ roomId: room.id, userId: userB.id, password: roomPassword, codename: "SharedCodename" }),
    ]);
    expect(claims.filter((claim) => claim.status === "fulfilled")).toHaveLength(1);
    expect(claims.filter((claim) => claim.status === "rejected")).toHaveLength(1);
    expect(await prisma.roomMember.count({ where: { roomId: room.id, codename: "SharedCodename" } })).toBe(1);
  });

  it("enforces both membership and codename uniqueness in PostgreSQL", async () => {
    const owner = await createTestUser();
    const user = await createTestUser();
    const { room } = await createTestRoom(owner);
    await prisma.roomMember.create({ data: { roomId: room.id, userId: user.id, identityType: "USER", codename: "UniqueOne" } });
    await expect(prisma.roomMember.create({ data: { roomId: room.id, userId: user.id, identityType: "USER", codename: "UniqueTwo" } }))
      .rejects.toMatchObject({ code: "P2002" });
    const anotherUser = await createTestUser();
    await expect(prisma.roomMember.create({ data: { roomId: room.id, userId: anotherUser.id, identityType: "USER", codename: "UniqueOne" } }))
      .rejects.toMatchObject({ code: "P2002" });
    expect(await prisma.roomMember.count({ where: { roomId: room.id } })).toBe(2);
  });
});

describe("registered room join HTTP API and regressions", () => {
  it("requires authentication, validates UUID/body, and returns safe 201 and idempotent 200 responses", async () => {
    const owner = await createTestUser();
    const joiningUser = await createTestUser();
    const { room } = await createTestRoom(owner);

    expect((await requestJoin(room.id, undefined, { password: roomPassword, codename: "NightOwl" })).status).toBe(401);
    expect((await requestJoin("not-a-uuid", joiningUser.cookie, { password: roomPassword, codename: "NightOwl" })).status).toBe(400);
    expect((await requestJoin(room.id, joiningUser.cookie, {})).status).toBe(400);
    expect((await requestJoin(room.id, joiningUser.cookie, { password: "", codename: "x" })).status).toBe(400);

    const firstResponse = await requestJoin(room.id, joiningUser.cookie, { password: roomPassword, codename: " NightOwl " });
    const firstBody = await firstResponse.json();
    expect(firstResponse.status).toBe(201);
    expect(firstBody.data.member.codename).toBe("NightOwl");
    expect(firstBody.data.member).not.toHaveProperty("userId");
    expect(firstBody.data.room).toMatchObject({ id: room.id, name: room.name });
    expect(JSON.stringify(firstBody)).not.toMatch(/passwordHash|sessionToken|tokenHash|recoveryKeyHash/);

    const secondResponse = await requestJoin(room.id, joiningUser.cookie, { password: roomPassword, codename: "OtherName" });
    expect(secondResponse.status).toBe(200);
    expect((await secondResponse.json()).data.member.id).toBe(firstBody.data.member.id);
  });

  it("rejects wrong passwords and does not leave a membership after the failed request", async () => {
    const owner = await createTestUser();
    const joiningUser = await createTestUser();
    const { room } = await createTestRoom(owner);
    expect((await requestJoin(room.id, joiningUser.cookie, { password: "wrong-password", codename: "NightOwl" })).status).toBe(401);
    expect(await prisma.roomMember.count({ where: { roomId: room.id, userId: joiningUser.id } })).toBe(0);
  });

  it("keeps guest joining and guest-session creation intact", async () => {
    const { room } = await createTestRoom(await createTestUser());
    const response = await fetch(`${baseUrl}/v1/api/guest/rooms/${room.id}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: trustedOrigin,
      },
      body: JSON.stringify({ password: roomPassword, codename: "GuestOwl" }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.member.identityType).toBeUndefined();
    const guestMember = await prisma.roomMember.findFirstOrThrow({ where: { roomId: room.id, codename: "GuestOwl" } });
    expect(guestMember.identityType).toBe("GUEST");
    expect(await prisma.guestSession.count({ where: { memberId: guestMember.id } })).toBe(1);
    expect(response.headers.get("set-cookie")).toContain(`${getGuestCookieName(room.id)}=`);
    expect(JSON.stringify(body)).not.toMatch(/tokenHash|passwordHash/);
  });

  it("still creates rooms for registered users with the creator as owner", async () => {
    const owner = await createTestUser();
    const response = await fetch(`${baseUrl}/v1/api/rooms`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: trustedOrigin,
        cookie: owner.cookie,
      },
      body: JSON.stringify({ name: "Created Through API", password: roomPassword, codename: "FirstOwner", expiresAt: new Date(Date.now() + 60_000).toISOString() }),
    });
    expect(response.status).toBe(201);
    const body = await response.json();
    createdRoomIds.push(body.data.room.id as string);
    expect(body.data.member.role).toBe("OWNER");
    expect((await prisma.room.findUniqueOrThrow({ where: { id: body.data.room.id } })).ownerMemberId).toBe(body.data.member.id);
  });

  it("authenticates the newly joined user in Socket.IO, joins the room, and exchanges messages", async () => {
    const owner = await createTestUser();
    const joiningUser = await createTestUser();
    const { room } = await createTestRoom(owner);
    const joinedResponse = await requestJoin(room.id, joiningUser.cookie, { password: roomPassword, codename: "SocketOwl" });
    expect(joinedResponse.status).toBe(201);

    const ownerSocket = await connectSocket(owner.cookie);
    const joiningSocket = await connectSocket(joiningUser.cookie);
    const ownerJoin = await emitAck<{ success: boolean }>(ownerSocket, "join_room", { roomId: room.id });
    const userJoin = await emitAck<{ success: boolean }>(joiningSocket, "join_room", { roomId: room.id });
    expect(ownerJoin.success).toBe(true);
    expect(userJoin.success).toBe(true);

    const incoming = new Promise<{ content: string }>((resolve) => ownerSocket.once("new_message", resolve));
    const sent = await emitAck<{ success: boolean; data: { content: string } }>(joiningSocket, "send_message", {
      roomId: room.id,
      content: "Hello from a registered joiner",
    });
    expect(sent.success).toBe(true);
    expect(sent.data.content).toBe("Hello from a registered joiner");
    expect((await incoming).content).toBe("Hello from a registered joiner");
    ownerSocket.disconnect();
    joiningSocket.disconnect();
  });
});
