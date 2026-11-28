
import { createHash } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

import { prisma } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";
import asyncHandlers from "../utils/AsincHandler.js";

export const guestAuthMiddleware = asyncHandlers(
  async (req: Request, res: Response, next: NextFunction) => {

    // Step 1: Read guest token from cookie
    const guestToken = req.cookies?.guestSessionToken;

    if (!guestToken) {
      throw new ApiError(401, "Guest authentication required");
    }

    // Step 2: Hash the token
    const tokenHash = createHash("sha256")
      .update(guestToken)
      .digest("hex");

    // Step 3: Find the guest session
    const session = await prisma.guestSession.findUnique({
      where: {
        tokenHash,
      },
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

    // Step 4: Validate the session
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      throw new ApiError(401, "Invalid or expired guest session");
    }

    const member = session.member;

    // Step 5: Validate membership
    if (member.leftAt) {
      throw new ApiError(403, "You are no longer a room member");
    }

    // Step 6: Validate room
    if (
      member.room.status !== "ACTIVE" ||
      member.room.expiresAt <= new Date()
    ) {
      throw new ApiError(410, "Room has expired");
    }

    // Step 7: Verify requested room ID, if present
    const requestedRoomId = req.params.roomId;

    if (
      typeof requestedRoomId === "string" &&
      requestedRoomId !== member.roomId
    ) {
      throw new ApiError(403, "You are not a member of this room");
    }

    // Step 8: Attach authenticated guest information
    req.guest = {
      sessionId: session.id,
      memberId: member.id,
      roomId: member.roomId,
      codename: member.codename,
      role: member.role,
    };

    next();
  }
);
