
import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

interface LeaveRoomData {
  memberId: string;
  sessionId: string;
}

export const leaveRoom = async ({
  memberId,
  sessionId,
}: LeaveRoomData) => {

  const member = await prisma.$transaction(async (tx) => {

    // 1. Verify that the guest is still an active member.
    const existingMember = await tx.roomMember.findUnique({
      where: {
        id: memberId,
      },
      select: {
        id: true,
        leftAt: true,
      },
    });

    if (!existingMember || existingMember.leftAt) {
      throw new ApiError(404, "Active membership not found");
    }

    // 2. Mark the membership as left.
    const updatedMember = await tx.roomMember.update({
      where: {
        id: memberId,
      },
      data: {
        leftAt: new Date(),
      },
      select: {
        id: true,
        roomId: true,
        codename: true,
        leftAt: true,
      },
    });

    // 3. Revoke the guest session.
    await tx.guestSession.updateMany({
      where: {
        id: sessionId,
        memberId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return updatedMember;
  });

  return member;
};
