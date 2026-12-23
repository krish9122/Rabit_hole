
import {Request, Response} from "express";
import { ApiError } from "../../utils/ApiError.js";
import {ApiResponse} from "../../utils/ApiResponse.js";
import asyncHandlers from "../../utils/AsincHandler.js";
import { joinRoom } from "./guest.service.js";
import { getGuestCookieName } from "../../utils/guest-cookie.js";

const loginGuestUser = asyncHandlers(async (req: Request, res: Response) => {
    const roomId = req.params.roomId;

if (typeof roomId !== "string") {
  throw new ApiError(400, "Invalid room ID");
}

    const { password, codename } = req.body;


       if (!roomId || !password || !codename) {
      throw new ApiError(400, "Room ID, password and codename are required");
    }

    const result = await joinRoom({
      roomId,
      password,
      codename,
    });

    const isProd = process.env.NODE_ENV === "production";
    const cookieName = getGuestCookieName(roomId);
    
    res.cookie(cookieName, result.guestToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      expires: result.room.expiresAt,
      path: "/",
    });

  res.status(200).json(
      new ApiResponse(
        200,
        {
          member: result.member,
          room: result.room,
        },
        "Joined room successfully"
      )
    );
  }
);

export { loginGuestUser };