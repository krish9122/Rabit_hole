
import type { Request, Response } from "express";

import { prisma } from "../../config/database.js";
import { extendRoomExpiration } from "./room-expiration.service.js";
import { ApiError } from "../../utils/ApiError.js";
import asyncHandler from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

const ExpirationUpdate = asyncHandler(
  async (req: Request, res: Response) => {
    const { roomId } = req.params;
    const { expiresAt } = req.body;

    if (typeof roomId !== "string") {
      throw new ApiError(400, "Room ID is required");
    }

    const userId = req.user?.id;
    if (!userId) {
      throw new ApiError(401, "User authentication required");
    }

    // Find the authenticated user's active membership.
    const member = await prisma.roomMember.findFirst({
      where: {
        roomId,
        userId,
        identityType: "USER",
        leftAt: null,
      },
      select: { id: true },
    });

    if (!member) {
      throw new ApiError(403, "You are not an active member of this room");
    }

    // Use the membership ID obtained from the database, not the client.
    const updatedRoomExpiration = await extendRoomExpiration({
      roomId,
      memberId: member.id,
      expiresAt: new Date(expiresAt),
    });

    res.status(200).json(
      new ApiResponse(
        200,
        { updatedRoomExpiration },
        "Room expiration extended successfully"
      )
    );
  }
);

export default ExpirationUpdate;
