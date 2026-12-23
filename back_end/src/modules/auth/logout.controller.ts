
import type { Request, Response } from "express";
import { getSocketServer } from "../../socket/socket-instance.js";
import asyncHandlers from "../../utils/AsincHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { logoutUser } from "./logout.service.js";

const logout = asyncHandlers(async (req: Request, res: Response) => {
  const sessionToken = req.cookies?.sessionToken;

  const sessionId = await logoutUser(sessionToken);

  // Disconnect sockets only when an active session was revoked.
if (sessionId) {
  const io = getSocketServer();

  // Find all currently connected sockets.
  const sockets = await io.fetchSockets();

  // Select sockets authenticated with this exact session.
  const socketIds = sockets
    .filter(
      (socket) =>
        socket.data.auth?.type === "USER" &&
        socket.data.auth.sessionId === sessionId
    )
    .map((socket) => socket.id);

  // Disconnect all matching sockets, including connections in other tabs.
  if (socketIds.length > 0) {
    io.in(socketIds).disconnectSockets(true);
  }
}

  const isProd = process.env.NODE_ENV === "production";

  res.clearCookie("sessionToken", {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  });

  return res.status(200).json(
    new ApiResponse(200, null, "Logout successful")
  );
});

export { logout };
