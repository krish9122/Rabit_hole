import { Router } from "express";
import createRoomController from "../modules/rooms/room.controller.js";
import {validate} from "../middleware/validation.middleware.js";
import {authMiddleware} from "../middleware/auth.middleware.js";
import { createRoomSchema } from "../modules/rooms/room.validation.js";

const RoomRouter = Router();

RoomRouter.post("/room", authMiddleware, validate(createRoomSchema), createRoomController);

export default RoomRouter;