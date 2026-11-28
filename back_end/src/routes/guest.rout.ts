import router from "express";
import { loginGuestUser } from "../modules/users/guestLogin.controller.js";
import { guestAuthMiddleware } from "../middleware/guest-auth.middleware.js"
import getGuestProfile from "../modules/users/guest-profile.js"

const guestRouter = router.Router();

guestRouter.post("/rooms/:roomId", loginGuestUser);
guestRouter.get(
  "/me",
  guestAuthMiddleware,
  getGuestProfile
);
export { guestRouter };