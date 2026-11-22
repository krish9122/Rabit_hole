
import { randomBytes, createHash } from "node:crypto";
import argon2 from "argon2";
import { prisma } from "../../config/database.js";

const generateAccountId = (): string => {
  return `RH-${randomBytes(16).toString("hex").toUpperCase()}`;
};

const generateRecoveryKey = (): string => {
  return `RH-${randomBytes(32).toString("base64url")}`;
};

const generateSessionToken = (): string => {
  return randomBytes(32).toString("base64url");
};

const hashSessionToken = (token: string): string => {
  return createHash("sha256").update(token).digest("hex");
};

export const registerUser = async (password: string) => {
  // 1. Generate credentials and session token
  const accountId = generateAccountId();
  const recoveryKey = generateRecoveryKey();
  const sessionToken = generateSessionToken();

  // 2. Hash sensitive values
  const [passwordHash, recoveryKeyHash] = await Promise.all([
    argon2.hash(password, { type: argon2.argon2id }),
    argon2.hash(recoveryKey, { type: argon2.argon2id }),
  ]);

  const tokenHash = hashSessionToken(sessionToken);

  // 3. Set session expiry (7 days)
  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

  // 4. Create user and session in one transaction
  const user = await prisma.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: {
        accountId,
        passwordHash,
        recoveryKeyHash,
      },
      select: {
        id: true,
        accountId: true,
        createdAt: true,
      },
    });

    await tx.session.create({
      data: {
        userId: newUser.id,
        tokenHash,
        expiresAt,
      },
    });

    return newUser;
  });

  // 5. Return token for the controller to set as a cookie
  return {
    user,
    recoveryKey,
    sessionToken,
  };
};
