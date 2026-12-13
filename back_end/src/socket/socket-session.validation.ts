
import type { SocketData } from "socket.io";
import { prisma } from "../config/database.js";

// Reuse the authentication type already defined in socket.d.ts.
type SocketAuth = SocketData["auth"];

// Check whether the session associated with a socket is still valid.
export const isSocketSessionValid = async (
  auth: SocketAuth
): Promise<boolean> => {
  // Registered users and guests have separate session tables.
  if (auth.type === "USER") {
    const session = await prisma.session.findUnique({
      where: { id: auth.sessionId },
      select: {
        revokedAt: true,
        expiresAt: true,
      },
    });

    // Reject missing, revoked, or expired registered-user sessions.
    return !!session &&
      !session.revokedAt &&
      session.expiresAt > new Date();
  }

  const session = await prisma.guestSession.findUnique({
    where: { id: auth.sessionId },
    select: {
      revokedAt: true,
      expiresAt: true,
    },
  });

  // Reject missing, revoked, or expired guest sessions.
  return !!session &&
    !session.revokedAt &&
    session.expiresAt > new Date();
};
