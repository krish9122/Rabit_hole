
import type { Request, Response } from "express";

import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { ApiError } from "../../utils/ApiError.js";
import { leaveRoom } from "./guestLeave.service.js";
import { getGuestCookieName } from "../../utils/guest-cookie.js";

const guestLeaveController = asyncHandlers(
  async (req: Request, res: Response) => {

    const guest = req.guest;

    if (!guest) {
      throw new ApiError(401, "Guest authentication required");
    }

    // Leave the room and revoke the guest session.
    const member = await leaveRoom({
      memberId: guest.memberId,
      sessionId: guest.sessionId,
    });

    //getting the roomId from the route parameters
    const roomId = req.params.roomId;

    if (typeof roomId !== "string") {
      throw new ApiError(400, "Invalid room ID");
    }

    const isProd = process.env.NODE_ENV === "production";

    // Clear the guest session cookie.
    // Clear only the guest cookie belonging to this room.
    res.clearCookie(getGuestCookieName(roomId), {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      path: "/",
    });

    return res.status(200).json(
      new ApiResponse(
        200,
        { member },
        "You have successfully left the room"
      )
    );
  }
);

export default guestLeaveController;
