import router from "express";
import { loginGuestUser } from "../modules/users/guestLogin.controller.js";
import { guestAuthMiddleware } from "../middleware/guest-auth.middleware.js"
import getGuestProfile from "../modules/users/guest-profile.js"
import guestLeaveController from "../modules/users/guestLeave.controller.js"
import { validate } from "../middleware/validation.middleware.js";
import { extendRoomExpirationSchema } from "../modules/rooms/room.validation.js";
import GuestExpirationUpdate from "../modules/users/guestRoom.expiration.controller.js";

const guestRouter = router.Router();

guestRouter.post("/rooms/:roomId", loginGuestUser);

guestRouter.delete("/rooms/:roomId/leave", guestAuthMiddleware, guestLeaveController);

guestRouter.patch("/rooms/:roomId/extend-expiration",guestAuthMiddleware,validate(extendRoomExpirationSchema),GuestExpirationUpdate);

export { guestRouter };