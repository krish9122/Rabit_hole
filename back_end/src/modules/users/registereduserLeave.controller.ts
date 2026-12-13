
import type { Request, Response } from "express";

import asyncHandler from "../../utils/AsincHandler.js";
import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { userLeaveRoom } from "./registeredUserLeave.Service.js";

const userLeaveController = asyncHandler(
  async (req: Request, res: Response) => {

    // Get the authenticated user's ID.
    const userId = req.user?.id;

    if (!userId) {
      throw new ApiError(401, "User authentication required");
    }

    // Get the room ID from the route parameters.
    const { roomId } = req.params;

    if (typeof roomId !== "string") {
      throw new ApiError(400, "Room ID is required");
    }

    // Execute the permanent room-leave operation.
    const member = await userLeaveRoom({
      userId,
      roomId,
    });

    // Return the updated membership information.
    res.status(200).json(
      new ApiResponse(
        200,
        { member },
        "You have successfully left the room"
      )
    );
  }
);

export default userLeaveController;
