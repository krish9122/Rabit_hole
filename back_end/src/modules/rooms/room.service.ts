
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

  // Hash the room password before opening the transaction.
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
  });

  // Create the room and its initial owner membership atomically.
  const result = await prisma.$transaction(async (tx) => {
    // Step 1: Create the room without an owner membership.
    const room = await tx.room.create({
      data: {
        name,
        passwordHash,
        creatorId: userId,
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

    // Step 2: Create the creator's membership as the initial owner.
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

    // Step 3: Link the room to its owner membership.
    const updatedRoom = await tx.room.update({
      where: { id: room.id },
      data: {
        ownerMemberId: member.id,
      },
      select: {
        id: true,
        name: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        ownerMemberId: true,
      },
    });

    // Step 4: Return both records after all operations succeed.
    return { room: updatedRoom, member };
  });

  return result;
};
