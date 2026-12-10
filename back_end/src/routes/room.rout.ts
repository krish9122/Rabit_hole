import { Router } from "express";
import createRoomController from "../modules/rooms/room.controller.js";
import {validate} from "../middleware/validation.middleware.js";
import {authMiddleware} from "../middleware/auth.middleware.js";
import { createRoomSchema } from "../modules/rooms/room.validation.js";
import { extendRoomExpirationSchema } from "../modules/rooms/room.validation.js";
import ExpirationUpdate from "../modules/rooms/room-expiration.controller.js";


const RoomRouter = Router();

RoomRouter.post("/room", authMiddleware, validate(createRoomSchema), createRoomController);

RoomRouter.put("/room/:roomId/expiration",authMiddleware, validate(extendRoomExpirationSchema), ExpirationUpdate,ExpirationUpdate);

export default RoomRouter;