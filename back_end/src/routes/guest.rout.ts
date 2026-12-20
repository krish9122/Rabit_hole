import router from "express";
import {guestLoginLimiter} from "../middleware/ratelimit.middleware.js";
import { loginGuestUser } from "../modules/users/guestLogin.controller.js";
import { guestAuthMiddleware } from "../middleware/guest-auth.middleware.js"
import getGuestProfile from "../modules/users/guest-profile.js"
import guestLeaveController from "../modules/users/guestLeave.controller.js"
import { validate } from "../middleware/validation.middleware.js";
import GuestExpirationUpdate from "../modules/users/guestRoom.expiration.controller.js";
import { extendRoomExpirationSchema, guestJoinSchema, roomIdSchema } from "../modules/rooms/room.validation.js";
import { validateParams } from "../middleware/validation.middleware.js";

const guestRouter = router.Router();

// Get the authenticated guest's profile for a specific room.
guestRouter.get("/rooms/:roomId/me", validateParams(roomIdSchema), guestAuthMiddleware, getGuestProfile);

// Allow a guest user to log in and receive a temporary token.
guestRouter.post("/rooms/:roomId", guestLoginLimiter, validateParams(roomIdSchema), validate(guestJoinSchema), loginGuestUser);

// Allow an authenticated guest to leave a room.
guestRouter.delete("/rooms/:roomId/leave", validateParams(roomIdSchema), guestAuthMiddleware, guestLeaveController);

guestRouter.patch("/rooms/:roomId/extend-expiration", validateParams(roomIdSchema), guestAuthMiddleware, validate(extendRoomExpirationSchema), GuestExpirationUpdate);


export { guestRouter };
