import { Router } from "express";

import { register } from "../modules/auth/auth.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { registerSchema } from "../modules/auth/auth.validation.js";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { getCurrentUser } from "../modules/auth/me.controller.js";
import { logout } from "../modules/auth/logout.controller.js";
import { login } from "../modules/auth/login.controller.js";
import {loginSchema} from "../modules/auth/login.validation.js"

const AuthRouter = Router();

AuthRouter.post("/register",validate(registerSchema),register);

AuthRouter.get("/me", authMiddleware, getCurrentUser);

AuthRouter.post("/logoutUser", authMiddleware, logout);

AuthRouter.post("/loginUser", validate(loginSchema), login);

export default AuthRouter;