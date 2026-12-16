
import cron from "node-cron";
import { cleanupExpiredRooms } from "./room-cleanup.service.js";

export interface RoomCleanupScheduler {
  stop: () => Promise<void>;
}

// Start the recurring room cleanup job.
export const startRoomCleanupScheduler = (): RoomCleanupScheduler => {
  let stopping = false;
  let cleanupInFlight: Promise<void> | null = null;
  let stopPromise: Promise<void> | null = null;

  const runCleanup = async (): Promise<void> => {
    if (stopping) return;

    // Keep an explicit guard in addition to node-cron's noOverlap option.
    if (cleanupInFlight) {
      console.warn("[Room Cleanup] Skipping overlapping execution.");
      return;
    }

    const cleanupTask = (async () => {
      const startedAt = Date.now();
      console.log("[Room Cleanup] Execution started:", new Date().toISOString());

      try {
        const deletedCount = await cleanupExpiredRooms();
        console.log(
          `[Room Cleanup] Completed in ${Date.now() - startedAt}ms. Deleted: ${deletedCount}`,
        );
      } catch (error) {
        console.error("[Room Cleanup] Failed:", error);
      }
    })();

    cleanupInFlight = cleanupTask;
    try {
      await cleanupTask;
    } finally {
      if (cleanupInFlight === cleanupTask) cleanupInFlight = null;
    }
  };

  const task = cron.schedule("* * * * *", runCleanup, {
    name: "expired-room-cleanup",
    noOverlap: true,
  });

  console.log("[Room Cleanup] Scheduler started.");

  return {
    stop: () => {
      if (stopPromise) return stopPromise;

      stopping = true;
      stopPromise = (async () => {
        await task.stop();
        await task.destroy();
        await cleanupInFlight;
        console.log("[Room Cleanup] Scheduler stopped.");
      })();

      return stopPromise;
    },
  };
};
