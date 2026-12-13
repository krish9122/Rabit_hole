
import { app } from "./app.js";
import { prisma } from "./config/database.js";
import { env } from "./config/env.js";
import { Server } from "socket.io";
import { createServer } from "node:http";
import { socketAuthMiddleware } from "./socket/socket-auth.middleware.js";
import { registerRoomHandlers } from "./socket/room-handler.js";
import { startRoomCleanupScheduler } from "./modules/rooms/room-cleanup.scheduler.js";
import { setSocketServer } from "./socket/socket-instance.js";

const startServer = async (): Promise<void> => {
  try {
    // Step 1: Connect to PostgreSQL
    await prisma.$connect();

    console.info("PostgreSQL connected successfully");

   // Create an HTTP server using the existing Express application.
const server = createServer(app);

// Attach Socket.IO to the same HTTP server.
const io = new Server(server, {
  cors: {
    origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    credentials: true,
  },
});

//Store the Socket.IO server instance for later use
setSocketServer(io);  

// Authenticate every socket before allowing its connection.
io.use(socketAuthMiddleware);

// Register all room-related event handlers for connected sockets.
registerRoomHandlers(io);

// Step 2: Start the room cleanup scheduler.
startRoomCleanupScheduler();

// Start the shared HTTP server.
server.listen(env.PORT, () => {
  console.info(`Rabbit Hole API listening on port ${env.PORT}`);
});

    // Step 3: Graceful shutdown
    const shutdown = (signal: string): void => {
      console.info(`${signal} received; shutting down`);

      server.close(() => {
        void prisma.$disconnect().finally(() => {
          process.exit(0);
        });
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    // Verify that clients can establish Socket.IO connections.
io.on("connection", (socket) => {
  console.info(`Socket connected: ${socket.id}`);

  socket.on("disconnect", (reason) => {
    console.info(`Socket disconnected: ${socket.id}, reason: ${reason}`);
  });
});

  } 

  
  catch (error) {
    console.error("Failed to start Rabbit Hole server:", error);

    await prisma.$disconnect();
    process.exit(1);
  }
};



void startServer(); 