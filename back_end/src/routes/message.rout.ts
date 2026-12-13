import {sendGuestMessage} from "../modules/messages/message.controller.js";
import {sendRegisteredUserMessage} from "../modules/messages/message.controller.js";
import {guestAuthMiddleware} from "../middleware/guest-auth.middleware.js";
import {authMiddleware} from "../middleware/auth.middleware.js";
import {Router} from "express";
import {validate} from "../middleware/validation.middleware.js";
import {sendMessageSchema} from "../modules/messages/message.validation.js";
import { getGuestMessageHistory } from "../modules/messages/messageHistory.controller.js";
import { getRegisteredUserMessageHistory } from "../modules/messages/messageHistory.controller.js";
import { roomIdSchema } from "../modules/rooms/room.validation.js";
import { validateParams } from "../middleware/validation.middleware.js";

const messageRouter = Router();

//registered User routs
messageRouter.post("/reg_users/:roomId/messages", validateParams(roomIdSchema), authMiddleware, validate(sendMessageSchema), sendRegisteredUserMessage);
messageRouter.get("/reg_users/rooms/:roomId/messages", validateParams(roomIdSchema), authMiddleware, getRegisteredUserMessageHistory);


//guest routs
messageRouter.post("/guests/:roomId/messages", validateParams(roomIdSchema), guestAuthMiddleware, validate(sendMessageSchema), sendGuestMessage);
messageRouter.get("/guest/rooms/:roomId/messages", validateParams(roomIdSchema), guestAuthMiddleware, getGuestMessageHistory);

export {messageRouter};
