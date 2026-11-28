
import { randomBytes, createHash } from "node:crypto";
import argon2 from "argon2";

import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

export const loginUser = async (
  accountId: string,
  password: string
) => {

  // Find user using account ID
  const user = await prisma.user.findUnique({
    where: { accountId },
    select: {
      id: true,
      accountId: true,
      createdAt: true,
      passwordHash: true,
    },
  });

  // Check if user exists
  if (!user) {
    throw new ApiError(401, "Invalid account ID or password");
  }

  // Verify password
  const isPasswordValid = await argon2.verify(
    user.passwordHash,
    password
  );

  if (!isPasswordValid) {
    throw new ApiError(401, "Invalid account ID or password");
  }

  // Generate session token
  const sessionToken = randomBytes(32).toString("base64url");

  // Hash session token
  const tokenHash = createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  // Set session expiry to 7 days
  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

  // Save session in database
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  return {
    user: {
      id: user.id,
      accountId: user.accountId,
      createdAt: user.createdAt,
    },
    sessionToken,
  };
};

