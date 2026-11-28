
import argon2 from "argon2";
import { prisma } from "../../config/database.js";

interface CreateRoomData {
  userId: string;
  name: string;
  password: string;
  codename: string;
  expiresAt: string;
}

export const createRoom = async (data: CreateRoomData) => {
  const {
    userId,
    name,
    password,
    codename,
    expiresAt,
  } = data;

  // 1. Hash the room password before opening the transaction.
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
  });

  // 2. Create the room and its owner membership atomically.
  const result = await prisma.$transaction(async (tx) => {
    const room = await tx.room.create({
      data: {
        name,
        passwordHash,
        creatorId: userId,
        ownerId: userId,
        expiresAt: new Date(expiresAt),
      },
      select: {
        id: true,
        name: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    const member = await tx.roomMember.create({
      data: {
        roomId: room.id,
        userId,
        identityType: "USER",
        codename,
        role: "OWNER",
      },
      select: {
        id: true,
        codename: true,
        role: true,
        joinedAt: true,
      },
    });

    return { room, member };
  });

  return result;
};
