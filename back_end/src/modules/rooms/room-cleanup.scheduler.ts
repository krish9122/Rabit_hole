
import cron from "node-cron";
import { cleanupExpiredRooms } from "./room-cleanup.service.js";

// Start the recurring room cleanup job.
export const startRoomCleanupScheduler = () => {
  // Run the cleanup service once every minute.
  cron.schedule("* * * * *", async () => {
    try {
      const deletedCount = await cleanupExpiredRooms();

      // Log only when rooms were actually deleted.
      if (deletedCount > 0) {
        console.log(
          `[Room Cleanup] Deleted ${deletedCount} expired room(s).`
        );
      }
    } catch (error) {
      // Keep the scheduler alive if one cleanup attempt fails.
      console.error("[Room Cleanup] Failed to delete expired rooms:", error);
    }
  });

  console.log("[Room Cleanup] Scheduler started.");
};
