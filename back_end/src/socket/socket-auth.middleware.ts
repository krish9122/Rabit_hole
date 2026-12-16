
import { createHash } from "node:crypto";
import { parseCookie } from "cookie";
import type { Socket } from "socket.io";

import { prisma } from "../config/database.js";
import { runSocketWork } from "./socket-work.js";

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

    const sessionToken = cookies.sessionToken;
    const guestToken = cookies.guestSessionToken;

    // Step 3: Ensure exactly one authentication method is provided.
    if (!sessionToken && !guestToken) {
      return next(new Error("Authentication required"));
    }

    if (sessionToken && guestToken) {
      return next(new Error("Multiple authentication cookies found"));
    }

    // ==========================================
    // REGISTERED USER AUTHENTICATION
    // ==========================================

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

      // Authentication succeeded.
      return next();
    }

    // ==========================================
    // GUEST AUTHENTICATION
    // ==========================================

    if (guestToken) {
      // Hash the guest token before looking it up.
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

      // Reject invalid, revoked, or expired guest sessions.
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt <= new Date()
      ) {
        return next(new Error("Invalid or expired guest session"));
      }

      const member = session.member;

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

      // Attach the authenticated guest identity to the socket.
      socket.data.auth = {
        type: "GUEST",
        sessionId: session.id,
        memberId: member.id,
        roomId: member.roomId,
        codename: member.codename,
        role: member.role,
      };

      // Authentication succeeded.
      return next();
    }

    // Safety fallback if neither authentication path succeeds.
    return next(new Error("Authentication failed"));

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
