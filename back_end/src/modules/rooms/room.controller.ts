import {createRoom} from "./room.service.js";
import { Request, Response } from "express";
import { ApiResponse } from "../../utils/ApiResponse.js";
import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiError } from "../../utils/ApiError.js";

const createRoomController = asyncHandlers(async (req: Request, res: Response) => {

   const userId = req.user?.id;

if (!userId) {
    throw new ApiError(401, "Authentication required");
}

    const { name, password, codename, expiresAt } = req.body;

    const { room, member } = await createRoom({
        userId,
        name,
        password,
        codename,
        expiresAt,
    });

    return res.status(201).json(
        new ApiResponse(
            201,
            { room, member },
            "Room created successfully",
        )
    );
});
export default createRoomController;
