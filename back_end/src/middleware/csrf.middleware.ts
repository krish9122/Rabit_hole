
import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";

// HTTP methods that can modify application state.
const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Validate that the request originated from a trusted frontend.
export const csrfProtection = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  // Safe methods do not need CSRF origin validation.
  if (!unsafeMethods.has(req.method)) {
    return next();
  }

  // Prefer Origin; use Referer only when Origin is unavailable.
  const requestOrigin = req.get("origin");
  const referer = req.get("referer");

  let origin: string | null = null;

  try {
    if (requestOrigin) {
      // Origin must be a valid origin, not a URL containing a path.
      const parsedOrigin = new URL(requestOrigin);

      if (parsedOrigin.origin !== requestOrigin) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Invalid request origin.",
        });
      }

      origin = parsedOrigin.origin;
    } else if (referer) {
      // Extract the origin from the Referer URL.
      origin = new URL(referer).origin;
    }
  } catch {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Invalid request origin.",
    });
  }

  // Reject requests that provide neither Origin nor Referer.
  if (!origin) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Request origin is missing.",
    });
  }

  // Only allow requests from explicitly configured frontend origins.
  if (!env.allowedOrigins.includes(origin)) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Untrusted request origin.",
    });
  }

  return next();
};
