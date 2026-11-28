
import type { Request, Response } from "express";

import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { logoutUser } from "./logout.service.js";

const logout = asyncHandlers(async (req: Request, res: Response) => {
  const sessionToken = req.cookies?.sessionToken;

  await logoutUser(sessionToken);

  res.clearCookie("sessionToken", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });

  return res.status(200).json(
    new ApiResponse(200, null, "Logout successful")
  );
});

export { logout };
