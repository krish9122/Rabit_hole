import { loginUser } from "./login.RegisteredUser.js";
import { Request, Response } from "express";
import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

const login = asyncHandlers(async (req: Request, res: Response) => {
    // Get accountId and password from request body
    const { accountId, password } = req.body;

    const { user, sessionToken } = await loginUser(accountId, password);

    const isProd = process.env.NODE_ENV === "production";

    // Store session token in browser cookie
    return res.cookie("sessionToken", sessionToken, {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? "none" : "lax",
        path: "/",
        //7 days in milliseconds
        maxAge: 7 * 24 * 60 * 60 * 1000,
    })
        .status(200)
        .json(new ApiResponse(200, { user }, "Login successful"));


});

export { login };