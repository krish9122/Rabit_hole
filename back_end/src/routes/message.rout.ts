import {sendGuestMessage} from "../modules/messages/message.controller.js";
import {sendRegisteredUserMessage} from "../modules/messages/message.controller.js";
import {guestAuthMiddleware} from "../middleware/guest-auth.middleware.js";
import {authMiddleware} from "../middleware/auth.middleware.js";
import {Router} from "express";
import {validate} from "../middleware/validation.middleware.js";
import {sendMessageSchema} from "../modules/messages/message.validation.js";

const messageRouter = Router();

messageRouter.post("/reg_users/:roomId/messages", authMiddleware, validate(sendMessageSchema), sendRegisteredUserMessage);
messageRouter.post("/guests/:roomId/messages", guestAuthMiddleware, validate(sendMessageSchema), sendGuestMessage);

export {messageRouter};