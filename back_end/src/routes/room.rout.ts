import { Router } from "express";
import createRoomController from "../modules/rooms/room.controller.js";
import { validate, validateParams } from "../middleware/validation.middleware.js";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { createRoomSchema, extendRoomExpirationSchema, roomIdSchema, userJoinSchema } from "../modules/rooms/room.validation.js";
import ExpirationUpdate from "../modules/rooms/room-expiration.controller.js";
import leaveRoomController from "../modules/users/registereduserLeave.controller.js";
import userJoinController from "../modules/rooms/userJoin.controller.js";


const RoomRouter = Router();

// Allow an authenticated user to create a new room.
RoomRouter.post("/", authMiddleware, validate(createRoomSchema), createRoomController);

// Allow an authenticated user to permanently leave a room.
RoomRouter.patch("/:roomId/leave", authMiddleware, validateParams(roomIdSchema), leaveRoomController);

// Allow an authenticated user to join an active room.
RoomRouter.post("/:roomId/join", authMiddleware, validateParams(roomIdSchema), validate(userJoinSchema), userJoinController);

// Allow an authenticated user to extend the expiration of a room they own.
RoomRouter.patch("/:roomId/extend-expiration", authMiddleware, validateParams(roomIdSchema), validate(extendRoomExpirationSchema), ExpirationUpdate);


export default RoomRouter;
