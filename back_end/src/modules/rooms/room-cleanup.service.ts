
import { prisma } from "../../config/database.js";

// Find and permanently delete all rooms whose expiration time has passed.
export const cleanupExpiredRooms = async () => {
  const result = await prisma.room.deleteMany({
    where: {
      // Include rooms that have expired exactly at the current time.
      expiresAt: {
        lte: new Date(),
      },
    },
  });

  // Return the number of deleted rooms for logging and monitoring.
  return result.count;
};
