
import type { Request, Response } from "express";

import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { registerUser } from "./auth.service.js";

const register = asyncHandlers(async (req: Request, res: Response) => {

  // Get password from request body
  const { password } = req.body;

  // Register user and create session
  const result = await registerUser(password);

  const user = result.user;
  const recoveryKey = result.recoveryKey;
  const sessionToken = result.sessionToken;

  const isProd = process.env.NODE_ENV === "production";

  // Store session token in browser cookie
  res.cookie("sessionToken", sessionToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
    //7 days in milliseconds
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  // Send response to frontend
  const response = new ApiResponse(
    201,
    { user, recoveryKey },
    "Registration successful"
  );

  return res.status(201).json(response);
});

export { register };
