import type { Server } from "socket.io";

// Store the existing Socket.IO server instance.
let io: Server | null = null;

// Make the server instance available to other modules.
export const setSocketServer = (server: Server): void => {
  io = server;
};

// Retrieve the existing Socket.IO server instance.
export const getSocketServer = (): Server => {
  if (!io) {
    throw new Error("Socket.IO server has not been initialized");
  }

  return io;
};

// Retrieve the Socket.IO server instance if initialized (safe in isolated unit tests).
export const getOptionalSocketServer = (): Server | null => io;