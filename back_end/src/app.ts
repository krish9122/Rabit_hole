import cors from "cors";
import express from "express";
import morgan from "morgan";

import AuthRouter from "./routes/auth.rout.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFound } from "./middleware/not-found.js";
import { guestRouter } from "./routes/guest.rout.js";
import cookieParser from "cookie-parser";
import RoomRouter from "./routes/room.rout.js";
import { messageRouter } from "./routes/message.rout.js";

export const app = express();
app.use(cookieParser());

app.disable("x-powered-by");

// 1. CORS
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
  })
);

// 2. Request body parser
app.use(express.json({ limit: "1mb" }));

// 3. HTTP request logger
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

// 4. Routes
app.use("/v1/api/auth", AuthRouter);
app.use("/v1/api/login", AuthRouter);
app.use("/v1/api/logout", AuthRouter);
app.use("/v1/api/createRoom", RoomRouter);
app.use("/v1/api/guest", guestRouter);
app.use("/v1/api/leaveRoom", guestRouter);
app.use("/v1/api/rooms", messageRouter);

// 5. Handle unknown routes
app.use(notFound);

// 6. Central error handler
app.use(errorHandler);