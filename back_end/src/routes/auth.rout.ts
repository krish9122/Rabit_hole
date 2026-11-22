import { Router } from "express";

import { register } from "../modules/auth/auth.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { registerSchema } from "../modules/auth/auth.validation.js";
import router from "./helth.rout.js";

const AuthRouter = Router();

AuthRouter.post(
  "/register",
  validate(registerSchema),
  register
);

export default AuthRouter;