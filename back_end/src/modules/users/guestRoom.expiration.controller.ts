
import type { Request, Response } from "express";

import { extendRoomExpiration } from "../rooms/room-expiration.service.js";
import { ApiError } from "../../utils/ApiError.js";
import asyncHandler from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

const GuestExpirationUpdate = asyncHandler(
  async (req: Request, res: Response) => {
    const { roomId } = req.params;
    const { expiresAt } = req.body;

    if (typeof roomId !== "string") {
      throw new ApiError(400, "Room ID is required");
    }

    // Get the authenticated guest's membership ID.
    const memberId = req.guest?.memberId;

    if (!memberId) {
      throw new ApiError(401, "Guest authentication required");
    }

    // Reuse the shared service to verify ownership and update expiration.
    const updatedRoomExpiration = await extendRoomExpiration({
      roomId,
      memberId,
      expiresAt: new Date(expiresAt),
    });

    // Return the updated room information.
    res.status(200).json(
      new ApiResponse(
        200,
        { updatedRoomExpiration },
        "Room expiration extended successfully"
      )
    );
  }
);

export default GuestExpirationUpdate;
