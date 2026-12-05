import router from "express";
import { loginGuestUser } from "../modules/users/guestLogin.controller.js";
import { guestAuthMiddleware } from "../middleware/guest-auth.middleware.js"
import getGuestProfile from "../modules/users/guest-profile.js"
import guestLeaveController from "../modules/users/guestLeave.controller.js"

const guestRouter = router.Router();

guestRouter.post("/rooms/:roomId", loginGuestUser);
guestRouter.get("/me",guestAuthMiddleware,getGuestProfile);
guestRouter.delete("/rooms/:roomId/leave", guestAuthMiddleware, guestLeaveController);
export { guestRouter };