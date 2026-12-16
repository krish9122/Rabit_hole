
import { prisma } from "../../config/database.js";
import { getOptionalSocketServer } from "../../socket/socket-instance.js";
import { ApiError } from "../../utils/ApiError.js";

interface UserLeaveRoomData {
  userId: string;
  roomId: string;
}

export const userLeaveRoom = async ({
  userId,
  roomId,
}: UserLeaveRoomData) => {
  const result = await prisma.$transaction(async (tx) => {

    // 1. Find the registered user's active membership in this room.
    const existingMember = await tx.roomMember.findFirst({
      where: {
        userId,
        roomId,
        identityType: "USER",
        leftAt: null,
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

    // 2. Reject the request if no active membership exists.
    if (!existingMember) {
      throw new ApiError(404, "Active room membership not found");
    }

    // Check whether the registered user leaving is the current room owner.
    const isCurrentOwner =
      existingMember.id === existingMember.room.ownerMemberId;

    // Initially, there is no replacement owner.
    let nextOwner: { id: string; codename: string } | null = null;

    // Find a replacement only if the current owner is leaving.
    if (isCurrentOwner) {
      nextOwner = await tx.roomMember.findFirst({
        where: {
          roomId: existingMember.roomId,
          id: { not: existingMember.id }, // Exclude the departing owner.
          leftAt: null,                   // Only active members are eligible.
        },
        orderBy: {
          joinedAt: "asc",                // Earliest remaining member gets ownership.
        },
        select: {
          id: true,
          codename: true,
        },
      });
    }

    let roomClosed = false;

    // Handle ownership transfer only when the current owner is leaving.
    if (isCurrentOwner) {
      if (nextOwner) {

        // Update the room to point to the new owner's membership.
        await tx.room.update({
          where: {
            id: existingMember.roomId,
          },
          data: {
            ownerMemberId: nextOwner.id,
          },
        });

        // Change the departing owner's role to MEMBER.
        await tx.roomMember.update({
          where: {
            id: existingMember.id,
          },
          data: {
            role: "MEMBER",
          },
        });

        // Promote the successor to OWNER.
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

    // 3. Mark the registered user's membership as left.
    const updatedMember = await tx.roomMember.update({
      where: {
        id: existingMember.id,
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

    // Do not revoke the registered user's account session.
    return {
      updatedMember,
      transferredTo: nextOwner,
      roomClosed,
    };
  });

  const io = getOptionalSocketServer();
  if (io) {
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
