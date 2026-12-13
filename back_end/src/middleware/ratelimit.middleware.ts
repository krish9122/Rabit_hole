import rateLimit from "express-rate-limit";

// General limiter for ordinary API requests.
export const generalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1-minute window
  limit: 100, // Maximum 100 requests per window
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

// Stricter limiter for authentication endpoints.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15-minute window
  limit: 5, // Maximum 5 requests per window
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Try again later.",
  },
});

// Limiter for guest room login attempts.
export const guestLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15-minute window
  limit: 10, // Maximum 10 requests per window
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many guest login attempts. Try again later.",
  },
});