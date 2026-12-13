import { Router } from "express";

import {authLimiter } from "../middleware/ratelimit.middleware.js";
import { register } from "../modules/auth/auth.controller.js";
import { validate, validateParams } from "../middleware/validation.middleware.js";
import { registerSchema } from "../modules/auth/auth.validation.js";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { getCurrentUser } from "../modules/auth/me.controller.js";
import { logout } from "../modules/auth/logout.controller.js";
import { login } from "../modules/auth/login.controller.js";
import {loginSchema} from "../modules/auth/login.validation.js"
import userLeaveController from "../modules/users/registereduserLeave.controller.js";
import { roomIdSchema } from "../modules/rooms/room.validation.js";

const AuthRouter = Router();

AuthRouter.post("/register",authLimiter,validate(registerSchema),register);

AuthRouter.get("/me", authMiddleware, getCurrentUser);

AuthRouter.post("/logoutUser", authMiddleware, logout);

AuthRouter.post("/loginUser", authLimiter, validate(loginSchema), login);

AuthRouter.patch("/rooms/:roomId/leave",authMiddleware,validateParams(roomIdSchema),
userLeaveController
);


export default AuthRouter;
