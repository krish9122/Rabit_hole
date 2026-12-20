
import { createHash } from "node:crypto";
import { parseCookie } from "cookie";
import type { Socket } from "socket.io";

import { prisma } from "../config/database.js";
import { runSocketWork } from "./socket-work.js";
import { getGuestCookieName } from "../utils/guest-cookie.js";

// Socket.IO middleware authenticates every incoming connection.
const authenticateSocket = async (
  socket: Socket,
  next: (err?: Error) => void
) => {
  try {
    // Step 1: Read cookies sent during the Socket.IO handshake.
    const cookieHeader = socket.handshake.headers.cookie;

    if (!cookieHeader) {
      return next(new Error("Authentication required"));
    }

    // Step 2: Parse the raw cookie header into individual cookies.
    const cookies = parseCookie(cookieHeader);

    // Registered users use one global session cookie.
    const sessionToken = cookies.sessionToken;

    // Step 3: Registered-user authentication.
    if (sessionToken) {
      // Hash the token because PostgreSQL stores only its hash.
      const tokenHash = createHash("sha256")
        .update(sessionToken)
        .digest("hex");

      // Find the registered user's session.
      const session = await prisma.session.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          revokedAt: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              accountId: true,
              createdAt: true,
            },
          },
        },
      });

      // Reject invalid, revoked, or expired sessions.
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt <= new Date()
      ) {
        return next(new Error("Invalid or expired session"));
      }

      // Attach the authenticated registered-user identity.
      socket.data.auth = {
        type: "USER",
        sessionId: session.id,
        userId: session.user.id,
      };

      return next();
    }

    // ==========================================
    // GUEST AUTHENTICATION
    // ==========================================

    // Step 4: Read the room ID supplied during the handshake.
    const roomId = socket.handshake.auth?.roomId;

    if (typeof roomId !== "string") {
      return next(new Error("Room ID is required for guest authentication"));
    }

    // Step 5: Generate the cookie name for this room.
    const guestCookieName = getGuestCookieName(roomId);

    // Read only this room's guest session cookie.
    const guestToken = cookies[guestCookieName];

    if (!guestToken) {
      return next(new Error("Guest authentication required"));
    }

    // Step 6: Hash the guest token before looking it up.
    const tokenHash = createHash("sha256")
      .update(guestToken)
      .digest("hex");

    // Find the guest session and its room membership.
    const session = await prisma.guestSession.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        member: {
          select: {
            id: true,
            roomId: true,
            codename: true,
            role: true,
            leftAt: true,
            room: {
              select: {
                status: true,
                expiresAt: true,
              },
            },
          },
        },
      },
    });

    // Step 7: Reject invalid, revoked, or expired guest sessions.
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      return next(new Error("Invalid or expired guest session"));
    }

    const member = session.member;

    // Step 8: Verify that the session belongs to the requested room.
    if (member.roomId !== roomId) {
      return next(new Error("You are not a member of this room"));
    }

    // Reject guests who have already left the room.
    if (member.leftAt) {
      return next(new Error("You are no longer a room member"));
    }

    // Reject connections to expired or inactive rooms.
    if (
      member.room.status !== "ACTIVE" ||
      member.room.expiresAt <= new Date()
    ) {
      return next(new Error("Room has expired"));
    }

    // Step 9: Attach the authenticated guest identity to the socket.
    socket.data.auth = {
      type: "GUEST",
      sessionId: session.id,
      memberId: member.id,
      roomId: member.roomId,
      codename: member.codename,
      role: member.role,
    };

    return next();

  } catch (error) {
    // Log unexpected errors without exposing database details to clients.
    console.error("Socket authentication error:", error);
    return next(new Error("Socket authentication failed"));
  }
};

export const socketAuthMiddleware = (
  socket: Socket,
  next: (err?: Error) => void,
): void => {
  void runSocketWork(
    () => authenticateSocket(socket, next),
    () => next(new Error("Server is shutting down")),
  );
};
