import router from "express";
import { loginGuestUser } from "../modules/users/guestLogin.controller.js";

const guestRouter = router.Router();

guestRouter.post("/rooms/:roomId", loginGuestUser);
export { guestRouter };