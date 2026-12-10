
import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

interface ExtendRoomExpirationData {
  roomId: string;
  memberId: string;
  expiresAt: Date;
}

export const extendRoomExpiration = async ({
  roomId,
  memberId,
  expiresAt,
}: ExtendRoomExpirationData) => {
  // Perform all checks and the update in one transaction.
  const updatedRoom = await prisma.$transaction(async (tx) => {
    // 1. Find the room and check whether it is still active.
    const room = await tx.room.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        ownerMemberId: true,
      },
    });

    if (!room) {
      throw new ApiError(404, "Room not found");
    }

    if (room.status !== "ACTIVE" || room.expiresAt <= new Date()) {
      throw new ApiError(410, "Room has expired or is unavailable");
    }

    // 2. Confirm that the requester is an active member of this room.
    const member = await tx.roomMember.findFirst({
      where: {
        id: memberId,
        roomId,
        leftAt: null,
      },
      select: {
        id: true,
      },
    });

    if (!member) {
      throw new ApiError(403, "You are not an active member of this room");
    }

    // 3. Only the current owner membership can extend expiration.
    if (!room.ownerMemberId || room.ownerMemberId !== member.id) {
      throw new ApiError(403, "Only the current room owner can extend expiration");
    }

    // 4. Prevent shortening the room's existing expiration.
    if (expiresAt <= room.expiresAt) {
      throw new ApiError(
        400,
        "New expiration must be later than the current expiration"
      );
    }

    // 5. Update the room's expiration.
    return await tx.room.update({
      where: { id: roomId },
      data: { expiresAt },
      select: {
        id: true,
        name: true,
        status: true,
        expiresAt: true,
        ownerMemberId: true,
        updatedAt: true,
      },
    });
  });

  return updatedRoom;
};
