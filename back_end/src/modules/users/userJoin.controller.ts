import type { Request, Response } from "express";
import asyncHandler from "../../utils/AsincHandler.js";
import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { userJoinRoom } from "./userJoin.service.js";

const userJoinController = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.id;
  if (!userId) throw new ApiError(401, "Authentication required");

  const { roomId } = req.params;
  if (typeof roomId !== "string") throw new ApiError(400, "Invalid room ID");

  const { password, codename } = req.body;
  const result = await userJoinRoom({ roomId, userId, password, codename });
  const statusCode = result.alreadyMember ? 200 : 201;

  return res.status(statusCode).json(
    new ApiResponse(statusCode, { member: result.member, room: result.room },
      result.alreadyMember ? "Already a member of this room" : "Joined room successfully"),
  );
});

export default userJoinController;
