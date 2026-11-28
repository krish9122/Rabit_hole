
import type { Request, Response, NextFunction } from "express";
import { createHash } from "node:crypto";

import { prisma } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";

const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    // Get session token from cookie
    const sessionToken = req.cookies?.sessionToken;

    if (!sessionToken) {
      throw new ApiError(401, "Please login first");
    }

    // Hash the token
    const tokenHash = createHash("sha256")
      .update(sessionToken)
      .digest("hex");

    // Find session in database
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      select: {
        revokedAt: true,
        expiresAt: true,
        user: {
          select: {
            id: true,
            accountId: true,
            createdAt: true,
          },
        },
      },
    });

    // Check session validity
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      throw new ApiError(401, "Invalid or expired session");
    }

    // Attach authenticated user to request
    req.user = session.user;

    next();
  } catch (error) {
    next(error);
  }
};

export { authMiddleware };
