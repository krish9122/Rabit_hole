
import type { Request, Response } from "express";

import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import asyncHandlers from "../../utils/AsincHandler.js";

import { getMessageHistory } from "./messageHistory.service.js";

// Registered user message history
export const getRegisteredUserMessageHistory = asyncHandlers(
  async (req: Request, res: Response) => {
    const userId = req.user?.id;
    const roomId = req.params.roomId;
    const { cursor, limit } = req.query;

    if (!userId) {
      throw new ApiError(401, "Please login first");
    }

    if (typeof roomId !== "string") {
      throw new ApiError(400, "Invalid room ID");
    }

    if (cursor !== undefined && typeof cursor !== "string") {
      throw new ApiError(400, "Invalid cursor");
    }

    const parsedLimit = limit === undefined ? 30 : Number(limit);

    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 50
    ) {
      throw new ApiError(400, "Limit must be between 1 and 50");
    }

    const member = await prisma.roomMember.findFirst({
      where: {
        roomId,
        userId,
        leftAt: null,
        identityType: "USER",
      },
      select: { id: true },
    });

    if (!member) {
      throw new ApiError(403, "You are not an active member of this room");
    }

    const result = await getMessageHistory({
      roomId,
      memberId: member.id,
      cursor,
      limit: parsedLimit,
    });

    res.status(200).json(
      new ApiResponse(200, result, "Message history retrieved successfully")
    );
  }
);

// Guest message history
export const getGuestMessageHistory = asyncHandlers(
  async (req: Request, res: Response) => {
    const guest = req.guest;
    const roomId = req.params.roomId;
    const { cursor, limit } = req.query;

    if (!guest) {
      throw new ApiError(401, "Guest authentication required");
    }

    if (typeof roomId !== "string" || guest.roomId !== roomId) {
      throw new ApiError(403, "You are not a member of this room");
    }

    if (cursor !== undefined && typeof cursor !== "string") {
      throw new ApiError(400, "Invalid cursor");
    }

    const parsedLimit = limit === undefined ? 30 : Number(limit);

    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 50
    ) {
      throw new ApiError(400, "Limit must be between 1 and 50");
    }

    const result = await getMessageHistory({
      roomId,
      memberId: guest.memberId,
      cursor,
      limit: parsedLimit,
    });

    res.status(200).json(
      new ApiResponse(200, result, "Message history retrieved successfully")
    );
  }
);
