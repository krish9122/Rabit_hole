
import { randomBytes, createHash } from "node:crypto";
import argon2 from "argon2";

import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

interface JoinRoomData {
  roomId: string;
  password: string;
  codename: string;
}

// Generate a secure guest session token
const generateGuestToken = (): string => {
  return randomBytes(32).toString("base64url");
};

// Hash the guest session token
const hashToken = (token: string): string => {
  return createHash("sha256").update(token).digest("hex");
};

export const joinRoom = async (data: JoinRoomData) => {
  const { roomId, password, codename } = data;

  // 1. Validate input
  if (!roomId || !password || !codename) {
    throw new ApiError(400, "All fields are required");
  }

  // 2. Find the room
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: {
      id: true,
      name: true,
      passwordHash: true,
      status: true,
      expiresAt: true,
    },
  });

  if (!room) {
    throw new ApiError(404, "Room not found");
  }

  // 3. Check room status and expiration
  if (room.status !== "ACTIVE" || room.expiresAt <= new Date()) {
    throw new ApiError(410, "Room has expired or is unavailable");
  }

  // 4. Verify room password
  const isPasswordValid = await argon2.verify(
    room.passwordHash,
    password
  );

  if (!isPasswordValid) {
    throw new ApiError(401, "Incorrect room password");
  }

  // 5. Check whether codename is already taken
  const existingMember = await prisma.roomMember.findUnique({
    where: {
      roomId_codename: {
        roomId,
        codename,
      },
    },
  });

  if (existingMember) {
    throw new ApiError(409, "This codename is already taken");
  }

  // 6. Generate guest session token
  const guestToken = generateGuestToken();
  const tokenHash = hashToken(guestToken);

  // 7. Create guest membership and session together
  try {
    const member = await prisma.$transaction(async (tx) => {
      const newMember = await tx.roomMember.create({
        data: {
          roomId,
          userId:null,
          identityType: "GUEST",
          codename,
          role: "MEMBER",
        },
        select: {
          id: true,
          roomId: true,
          codename: true,
          role: true,
          joinedAt: true,
        },
      });

      await tx.guestSession.create({
        data: {
          memberId: newMember.id,
          tokenHash,
          expiresAt: room.expiresAt,
        },
      });

      return newMember;
    });

    // 8. Return safe member details and original token
    return {
      member,
      room: {
        id: room.id,
        name: room.name,
        expiresAt: room.expiresAt,
      },
      guestToken,
    };
  } catch (error) {
    // Handle duplicate codename, including concurrent join requests
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new ApiError(409, "This codename is already taken");
    }

    throw error;
  }
};
