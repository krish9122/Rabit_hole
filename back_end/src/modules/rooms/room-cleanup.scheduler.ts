
import cron from "node-cron";
import { cleanupExpiredRooms } from "./room-cleanup.service.js";

// Start the recurring room cleanup job.
export const startRoomCleanupScheduler = () => {
  // Run the cleanup service once every minute.
cron.schedule("* * * * *", async () => {
  // Record when the cleanup actually starts.
  const startedAt = Date.now();

  console.log("[Room Cleanup] Execution started:", new Date().toISOString());

  try {
    const deletedCount = await cleanupExpiredRooms();

    // Measure how long the database cleanup took.
    const duration = Date.now() - startedAt;

    console.log(
      `[Room Cleanup] Completed in ${duration}ms. Deleted: ${deletedCount}`
    );
  } catch (error) {
    console.error("[Room Cleanup] Failed:", error);
  }
});

  console.log("[Room Cleanup] Scheduler started.");
};
