
import type { Request, Response } from "express";

import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { ApiError } from "../../utils/ApiError.js";
import { leaveRoom } from "./guestLeave.service.js";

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

    // Clear the guest session cookie.
    res.clearCookie("guestSessionToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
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
