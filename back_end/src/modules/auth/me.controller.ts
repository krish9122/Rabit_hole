import type { Request, Response } from "express";
import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

const getCurrentUser = asyncHandlers(
    async (req: Request, res: Response) => {
        const user = req.user;

        if (!user) {
            return res.status(401).json(
                new ApiResponse(401, null, "Please login first")
            );
        }

        return res.status(200).json(
            new ApiResponse(200, user, "User fetched successfully")
        );
    }
);

export { getCurrentUser };
