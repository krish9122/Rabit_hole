import router from "express";
import { login } from "../modules/auth/login.controller.js";
import {loginSchema} from "../modules/auth/login.validation.js"
import { validate } from "../middleware/validation.middleware.js";

const loginRouter = router.Router();

loginRouter.post("/loginUser", validate(loginSchema), login);

export default loginRouter;