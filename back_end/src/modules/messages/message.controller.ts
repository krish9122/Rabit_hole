
import type { Request, Response } from "express";

import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import asyncHandlers from "../../utils/AsincHandler.js";
import { sendMessage } from "./message.service.js";

// Registered user message controller
export const sendRegisteredUserMessage = asyncHandlers(
  async (req: Request, res: Response) => {
    const userId = req.user?.id;
    const roomId = req.params.roomId;
    const { content } = req.body;

    if (!userId) {
      throw new ApiError(401, "Please login first");
    }

    if (!roomId || typeof roomId !== "string") {
      throw new ApiError(400, "Invalid room ID");
    }

    // Find the registered user's active membership in this room
    const member = await prisma.roomMember.findFirst({
      where: {
        roomId,
        userId,
        leftAt: null,
        identityType: "USER",
      },
      select: {
        id: true,
      },
    });

    if (!member) {
      throw new ApiError(403, "You are not an active member of this room");
    }

    const message = await sendMessage({
      roomId,
      senderMemberId: member.id,
      content,
    });

    return res.status(201).json(
      new ApiResponse(201, message, "Message sent successfully")
    );
  }
);

// Guest message controller
export const sendGuestMessage = asyncHandlers(
  async (req: Request, res: Response) => {
    const guest = req.guest;
    const roomId = req.params.roomId;
    const { content } = req.body;

    if (!guest) {
      throw new ApiError(401, "Guest authentication required");
    }

    if (!roomId || typeof roomId !== "string") {
      throw new ApiError(400, "Invalid room ID");
    }

    if (guest.roomId !== roomId) {
      throw new ApiError(403, "You are not a member of this room");
    }

    const message = await sendMessage({
      roomId,
      senderMemberId: guest.memberId,
      content,
    });

    return res.status(201).json(
      new ApiResponse(201, message, "Message sent successfully")
    );
  }
);
