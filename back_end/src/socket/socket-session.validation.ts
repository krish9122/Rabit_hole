
import type { Socket } from "socket.io";
import { prisma } from "../config/database.js";

// Reuse the authentication type from your existing Socket.IO declaration.
type SocketAuth = Socket["data"]["auth"];

export const isSocketSessionValid = async (
  auth: SocketAuth
): Promise<boolean> => {
  try {
    // Validate registered-user sessions.
    if (auth.type === "USER") {
      const session = await prisma.session.findUnique({
        where: { id: auth.sessionId },
        select: {
          revokedAt: true,
          expiresAt: true,
        },
      });

      // Reject missing, revoked, or expired sessions.
      return (
        !!session &&
        !session.revokedAt &&
        session.expiresAt > new Date()
      );
    }

    // Validate guest sessions and their associated room membership.
    const session = await prisma.guestSession.findUnique({
      where: { id: auth.sessionId },
      select: {
        revokedAt: true,
        expiresAt: true,

        // Retrieve the guest's room membership.
        member: {
          select: {
            leftAt: true,
            roomId: true,

            // Retrieve the current room status and expiration.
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

    // Reject missing, revoked, or expired guest sessions.
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      return false;
    }

    // Reject guests who have permanently left the room.
    if (session.member.leftAt !== null) {
      return false;
    }

    // Reject guests whose room is closed or expired.
    if (
      session.member.room.status !== "ACTIVE" ||
      session.member.room.expiresAt <= new Date()
    ) {
      return false;
    }

    // All guest session and room checks passed.
    return true;

  } catch (error) {
    // Log database or unexpected validation errors.
    console.error("Socket session validation failed:", error);

    // Fail closed: never authorize when validity cannot be verified.
    return false;
  }
};
