
import { prisma } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";

interface GetMessageHistoryData {
  roomId: string;
  memberId: string;
  cursor?: string | undefined;
  limit?: number | undefined;
}

export const getMessageHistory = async ({
  roomId,
  memberId,
  cursor,
  limit = 30,
}: GetMessageHistoryData) => {
  // Confirm that the requested room exists and can still accept requests.
  const room = await prisma.room.findUnique({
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

  if (room.status !== "ACTIVE" || room.expiresAt <= new Date()) {
    throw new ApiError(410, "Room has expired or is unavailable");
  }

  // History is visible only to active members of the requested room.
  const member = await prisma.roomMember.findFirst({
    where: {
      id: memberId,
      roomId,
      leftAt: null,
    },
    select: { id: true },
  });

  if (!member) {
    throw new ApiError(403, "You are not an active member of this room");
  }

  // Keep every page within the supported range of 1 to 50 messages.
  const pageSize = Math.min(Math.max(limit, 1), 50);

  // Fetch one extra record to determine whether a following page exists.
  const messages = await prisma.message.findMany({
    where: { roomId },
    take: pageSize + 1,
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      content: true,
      type: true,
      createdAt: true,
      editedAt: true,
      deletedAt: true,
      sender: {
        select: {
          id: true,
          codename: true,
        },
      },
    },
  });

  const hasMore = messages.length > pageSize;

  if (hasMore) {
    // Exclude the look-ahead record from the current page.
    messages.pop();
  }

  return {
    // The database query runs newest-first for cursor pagination.
    messages: messages.reverse(),
    hasMore,
    // Use the oldest returned message as the cursor for the next page.
    nextCursor: hasMore
      ? messages[messages.length - 1]?.id ?? null
      : null,
  };
};
