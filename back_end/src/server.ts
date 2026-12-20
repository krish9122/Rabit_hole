import { createServer, type Server as HttpServer } from "node:http";
import { Server as SocketServer } from "socket.io";

import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";
import { startRoomCleanupScheduler, type RoomCleanupScheduler } from "./modules/rooms/room-cleanup.scheduler.js";
import { registerRoomHandlers } from "./socket/room-handler.js";
import { setSocketServer } from "./socket/socket-instance.js";
import { socketAuthMiddleware } from "./socket/socket-auth.middleware.js";
import { stopAcceptingSocketWork, waitForSocketWork } from "./socket/socket-work.js";

const listen = (server: HttpServer, port: number): Promise<void> =>
  new Promise((resolve, reject) => {
    const onError = (error: Error): void => reject(error);
    server.once("error", onError);
    server.listen(port, () => {
      server.off("error", onError);
      resolve();
    });
  });

const closeSocketServer = (io: SocketServer): Promise<void> =>
  new Promise((resolve, reject) => {
    void io.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });

const startServer = async (): Promise<void> => {
  let httpServer: HttpServer | undefined;
  let io: SocketServer | undefined;
  let cleanupScheduler: RoomCleanupScheduler | undefined;
  let shutdownPromise: Promise<void> | null = null;

  try {
    await prisma.$connect();
    console.info("PostgreSQL connected successfully");

    httpServer = createServer(app);
    
    io = new SocketServer(httpServer, {
  cors: {
    origin: env.allowedOrigins,
    credentials: true,
  },

  // Validate the origin before admitting a Socket.IO connection.
  allowRequest: (req, callback) => {
    const origin = req.headers.origin;

    // Reject connections without an Origin header.
    if (!origin) {
      return callback("Origin header is missing", false);
    }

    // Reject connections from origins outside our trusted allowlist.
    if (!env.allowedOrigins.includes(origin)) {
      return callback("Origin not allowed", false);
    }

    // Allow connections from trusted frontend origins.
    return callback(null, true);
  },
});

    setSocketServer(io);
    io.use(socketAuthMiddleware);
    registerRoomHandlers(io);

    io.on("connection", (socket) => {
      console.info(`Socket connected: ${socket.id}`);
      socket.on("disconnect", (reason) => {
        console.info(`Socket disconnected: ${socket.id}, reason: ${reason}`);
      });
    });

    await listen(httpServer, env.PORT);
    console.info(`Rabbit Hole API listening on port ${env.PORT}`);

    cleanupScheduler = startRoomCleanupScheduler();

    const shutdown = (signal: string): Promise<void> => {
      if (shutdownPromise) return shutdownPromise;

      shutdownPromise = (async () => {
        console.info(`${signal} received; shutting down`);

        let shutdownError: unknown;

        // Stop future cleanup ticks and wait for an already-running cleanup.
        try {
          await cleanupScheduler?.stop();
        } catch (error) {
          shutdownError = error;
          console.error("Failed to stop room cleanup scheduler:", error);
        }

        // Reject new socket work, close all client sockets, then drain handlers.
        stopAcceptingSocketWork();
        try {
          if (io) await closeSocketServer(io);
        } catch (error) {
          shutdownError ??= error;
          console.error("Failed to close Socket.IO server:", error);
        }

        await waitForSocketWork();

        // io.close() also closes its attached HTTP server and waits for active
        // HTTP requests. Disconnect Prisma only after all database work drains.
        try {
          await prisma.$disconnect();
        } catch (error) {
          shutdownError ??= error;
          console.error("Failed to disconnect Prisma:", error);
        }

        if (shutdownError) throw shutdownError;
        console.info("Shutdown complete");
      })();

      return shutdownPromise;
    };

    process.once("SIGINT", () => {
      void shutdown("SIGINT").catch((error: unknown) => {
        console.error("Shutdown failed:", error);
        process.exitCode = 1;
      });
    });
    process.once("SIGTERM", () => {
      void shutdown("SIGTERM").catch((error: unknown) => {
        console.error("Shutdown failed:", error);
        process.exitCode = 1;
      });
    });
  } catch (error) {
    console.error("Failed to start Rabbit Hole server:", error);

    try {
      await cleanupScheduler?.stop();
    } catch (cleanupError) {
      console.error("Failed to stop room cleanup scheduler:", cleanupError);
    }

    stopAcceptingSocketWork();
    try {
      if (io) await closeSocketServer(io);
      else if (httpServer?.listening) {
        await new Promise<void>((resolve, reject) => {
          httpServer?.close((closeError) => {
            if (closeError) reject(closeError);
            else resolve();
          });
        });
      }
    } catch (closeError) {
      console.error("Failed to close server during startup cleanup:", closeError);
    }

    await waitForSocketWork();
    await prisma.$disconnect();
    process.exitCode = 1;
  }
};

void startServer();
