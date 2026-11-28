
import type { Request, Response } from "express";

import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { ApiError } from "../../utils/ApiError.js";

const getGuestProfile = asyncHandlers(
  async (req: Request, res: Response) => {
    const guest = req.guest;

    if (!guest) {
      throw new ApiError(401, "Guest authentication required");
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        guest,
        "Guest authenticated successfully"
      )
    );
  }
);

export default getGuestProfile;
