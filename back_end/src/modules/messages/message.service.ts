
import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

interface SendMessageData {
  roomId: string;
  senderMemberId: string;
  content: string;
}

export const sendMessage = async ({
  roomId,
  senderMemberId,
  content,
}: SendMessageData) => {
  // 1. Validate message content
  const trimmedContent = content.trim();

  if (!trimmedContent) {
    throw new ApiError(400, "Message cannot be empty");
  }

  if (trimmedContent.length > 5000) {
    throw new ApiError(400, "Message cannot exceed 5000 characters");
  }

  // 2. Perform checks and save the message
  const message = await prisma.$transaction(async (tx) => {
    // Check whether the room exists and is active
    const room = await tx.room.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
      },
    });

    if (!room) {
      throw new ApiError(404, "Room not found");
    }

    if (
      room.status !== "ACTIVE" ||
      room.expiresAt <= new Date()
    ) {
      throw new ApiError(410, "Room has expired or is unavailable");
    }

    // Verify that the sender is an active member of this room
    const member = await tx.roomMember.findFirst({
      where: {
        id: senderMemberId,
        roomId,
        leftAt: null,
      },
      select: {
        id: true,
        codename: true,
        role: true,
      },
    });

    if (!member) {
      throw new ApiError(403, "You are not an active member of this room");
    }

    // 3. Store the message in PostgreSQL
    return await tx.message.create({
      data: {
        roomId,
        senderMemberId: member.id,
        content: trimmedContent,
        type: "TEXT",
      },
      select: {
        id: true,
        roomId: true,
        senderMemberId: true,
        content: true,
        type: true,
        createdAt: true,
        sender: {
          select: {
            codename: true,
          },
        },
      },
    });
  });

  return message;
};
