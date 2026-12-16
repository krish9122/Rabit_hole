
import { prisma } from "../../config/database.js";
import { getOptionalSocketServer } from "../../socket/socket-instance.js";
import { ApiError } from "../../utils/ApiError.js";

interface LeaveRoomData {
  memberId: string;
  sessionId: string;
}

export const leaveRoom = async ({
  memberId,
  sessionId,
}: LeaveRoomData) => {

  const result = await prisma.$transaction(async (tx) => {

    // 1. Verify that the guest is still an active member.

    const existingMember = await tx.roomMember.findUnique({
      where: {
        id: memberId,
      },
      select: {
        id: true,
        roomId: true,
        leftAt: true,
        room: {
          select: {
            id: true,
            ownerMemberId: true,
            status: true,
          },
        },
      },
    });


    if (!existingMember || existingMember.leftAt) {
      throw new ApiError(404, "Active membership not found");
    }


    // Check whether the guest leaving is the current room owner.
    const isCurrentOwner = existingMember.id === existingMember.room.ownerMemberId;

    // Initially, there is no next owner.
    // The next owner will either be a membership record or null.
    let nextOwner: { id: string; codename: string } | null = null;

    // Find a replacement only if the current owner is leaving.
    if (isCurrentOwner) {
      nextOwner = await tx.roomMember.findFirst({
        where: {
          roomId: existingMember.roomId,
          id: { not: memberId }, // Exclude the departing owner.
          leftAt: null,          // Only active members are eligible.
        },
        orderBy: {
          joinedAt: "asc",       // Select the earliest remaining member.
        },
        select: {
          id: true,
          codename: true,
        },
      });
    }

    let roomClosed = false;

// If the guest leaving is the current owner, handle ownership transfer or room closure.
if (isCurrentOwner) {
  // Check whether another active member is available.
  if (nextOwner) {

    // Give ownership to the next eligible member.
    await tx.room.update({
      where: {
        id: existingMember.roomId,
      },
      data: {
        ownerMemberId: nextOwner.id,
      },
    });

    // Change the previous owner's role to MEMBER.
    await tx.roomMember.update({
      where: {
        id: memberId,
      },
      data: {
        role: "MEMBER",
      },
    });

    // Change the new owner's role to OWNER.
    await tx.roomMember.update({
      where: {
        id: nextOwner.id,
      },
      data: {
        role: "OWNER",
      },
    });

  } else {
    roomClosed = true;

    // No active members remain, so close the room.
    await tx.room.update({
      where: {
        id: existingMember.roomId,
      },
      data: {
        ownerMemberId: null,
        status: "CLOSED",
      },
    });
  }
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
    // Revoke the active guest session.
const revokedSession = await tx.guestSession.updateMany({
  where: {
    id: sessionId,
    memberId,
    revokedAt: null,
  },
  data: {
    revokedAt: new Date(),
  },
});

// Roll back the transaction if the expected session wasn't revoked.
if (revokedSession.count !== 1) {
  throw new ApiError(401, "Guest session is invalid or already revoked");
}

    return {
      updatedMember,
      transferredTo: nextOwner,
      roomClosed,
    };
  });

  const io = getOptionalSocketServer();
  if (io) {
    const roomId = result.updatedMember.roomId;
    if (result.transferredTo) {
      io.to(`room:${roomId}`).emit("ownership_transferred", {
        roomId,
        previousOwnerMemberId: result.updatedMember.id,
        newOwnerMemberId: result.transferredTo.id,
        newOwnerCodename: result.transferredTo.codename,
      });
    } else if (result.roomClosed) {
      io.to(`room:${roomId}`).emit("room_closed", { roomId });
    }
  }

  return result.updatedMember;
};
