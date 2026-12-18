
import cors from "cors";
import express from "express";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import {generalLimiter} from "./middleware/ratelimit.middleware.js";

import { csrfProtection } from "./middleware/csrf.middleware.js";
import AuthRouter from "./routes/auth.rout.js";
import { env } from "./config/env.js";
import helmet from "helmet";
import { errorHandler } from "./middleware/error-handler.js";
import { notFound } from "./middleware/not-found.js";
import { guestRouter } from "./routes/guest.rout.js";
import RoomRouter from "./routes/room.rout.js";
import { messageRouter } from "./routes/message.rout.js";
import HealthRouter from "./routes/helth.rout.js";

// Create the Express application.
export const app = express();

// Apply standard HTTP security headers.
app.use(helmet());
// Hide Express technology information from response headers.
app.disable("x-powered-by");

// Configure CORS and allow authenticated browser requests.
app.use(
  cors({
   origin: env.allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Parse incoming JSON request bodies.
app.use(express.json({ limit: "1mb" }));

// Parse cookies before authentication middleware uses them.
app.use(cookieParser());

// Log incoming HTTP requests.
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

// Apply CSRF protection to all API endpoints.
app.use("/v1/api", csrfProtection);

// Apply the general rate limiter to all API endpoints.
app.use("/v1/api", generalLimiter);

// Register authentication routes.
app.use("/v1/api/auth", AuthRouter);

// Register health routes.
app.use("/v1/api", HealthRouter);

// Register room and guest routes.
app.use("/v1/api/rooms", RoomRouter);
app.use("/v1/api/guest", guestRouter);

// Register messaging routes.
app.use("/v1/api/rooms", messageRouter);
// Handle unknown routes.
app.use(notFound);

// Handle application errors centrally.
app.use(errorHandler);
