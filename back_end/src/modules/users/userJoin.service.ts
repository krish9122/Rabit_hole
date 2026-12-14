import argon2 from "argon2";
import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

interface UserJoinData {
  roomId: string;
  userId: string;
  password: string;
  codename: string;
}

const memberSelect = {
  id: true,
  roomId: true,
  codename: true,
  role: true,
  joinedAt: true,
} as const;

const isPrismaError = (error: unknown, code: string): boolean =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

export const userJoinRoom = async ({ roomId, userId, password, codename }: UserJoinData) => {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { id: true, name: true, passwordHash: true, status: true, expiresAt: true },
  });

  if (!room) throw new ApiError(404, "Room not found");
  if (room.status !== "ACTIVE" || room.expiresAt <= new Date()) {
    throw new ApiError(410, "Room has expired or is unavailable");
  }

  if (!(await argon2.verify(room.passwordHash, password))) {
    throw new ApiError(401, "Incorrect room password");
  }

  const existingMembership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    select: { ...memberSelect, leftAt: true },
  });

  if (existingMembership) {
    if (existingMembership.leftAt !== null) {
      throw new ApiError(409, "You have permanently left this room");
    }
    const { leftAt: _leftAt, ...member } = existingMembership;
    return { member, room: { id: room.id, name: room.name, expiresAt: room.expiresAt }, alreadyMember: true };
  }

  try {
    const member = await prisma.$transaction(async (tx) => {
      const currentRoom = await tx.room.findUnique({
        where: { id: roomId },
        select: { id: true, name: true, status: true, expiresAt: true },
      });
      if (!currentRoom) throw new ApiError(404, "Room not found");
      if (currentRoom.status !== "ACTIVE" || currentRoom.expiresAt <= new Date()) {
        throw new ApiError(410, "Room has expired or is unavailable");
      }

      const existing = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
        select: { ...memberSelect, leftAt: true },
      });
      if (existing) {
        if (existing.leftAt !== null) throw new ApiError(409, "You have permanently left this room");
        const { leftAt: _leftAt, ...member } = existing;
        return { member, alreadyMember: true };
      }

      const codenameOwner = await tx.roomMember.findUnique({
        where: { roomId_codename: { roomId, codename } },
        select: { id: true },
      });
      if (codenameOwner) throw new ApiError(409, "This codename is already taken");

      const member = await tx.roomMember.create({
        data: { roomId, userId, identityType: "USER", codename, role: "MEMBER" },
        select: memberSelect,
      });
      return { member, alreadyMember: false };
    });

    return {
      member: member.member,
      room: { id: room.id, name: room.name, expiresAt: room.expiresAt },
      alreadyMember: member.alreadyMember,
    };
  } catch (error) {
    if (isPrismaError(error, "P2002")) {
      const currentMembership = await prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
        select: { ...memberSelect, leftAt: true },
      });
      if (currentMembership) {
        if (currentMembership.leftAt !== null) throw new ApiError(409, "You have permanently left this room");
        const { leftAt: _leftAt, ...safeMember } = currentMembership;
        return {
          member: safeMember,
          room: { id: room.id, name: room.name, expiresAt: room.expiresAt },
          alreadyMember: true,
        };
      }
      throw new ApiError(409, "This codename is already taken");
    }
    throw error;
  }
};
