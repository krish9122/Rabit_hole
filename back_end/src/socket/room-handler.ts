import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { sendMessage } from "../modules/messages/message.service.js";
import { socketMessageSchema } from "./socket-message.validation.js";
import { prisma } from "../config/database.js";
import { checkMessageRateLimit } from "../utils/message-rate-limit.js";
import { isSocketSessionValid } from "./socket-session.validation.js";

// Validate incoming room IDs instead of trusting client data.
const joinRoomSchema = z.object({
  roomId: z.string().uuid(),
});


export const registerRoomHandlers = (io: Server) => { //here
  io.on("connection", (socket: Socket) => {

    ////////////////////join room////////////////////////
    socket.on("join_room", async (data, acknowledge) => {
      try {
        // 1. Validate the requested room ID.
        const result = joinRoomSchema.safeParse(data);

        if (!result.success) {
          return acknowledge?.({
            success: false,
            message: "Invalid room ID",
          });
        }

        const { roomId } = result.data;

        // 2. Read the identity verified by socket authentication.
        const auth = socket.data.auth;

        // 3. Verify that the socket's session has not expired or been revoked.
        const isValidSession = await isSocketSessionValid(auth);

        if (!isValidSession) {
          acknowledge?.({
            success: false,
            message: "Your session is invalid or expired. Please reconnect.",
          });

          // Terminate the socket so it cannot perform further operations.
          socket.disconnect(true);
          return;
        }

        // A guest can only request their own room.
        if (auth.type === "GUEST" && auth.roomId !== roomId) {
          return acknowledge?.({
            success: false,
            message: "You are not authorized to join this room",
          });
        }

        // 3. Check that the requested room exists and is active.
        const room = await prisma.room.findUnique({
          where: { id: roomId },
          select: {
            id: true,
            status: true,
            expiresAt: true,
          },
        });

        if (
          !room ||
          room.status !== "ACTIVE" ||
          room.expiresAt <= new Date()
        ) {
          return acknowledge?.({
            success: false,
            message: "Room is unavailable or expired",
          });
        }

        // 4. Verify the authenticated identity has active membership.
        const member = await prisma.roomMember.findFirst({
          where: {
            id: auth.type === "GUEST" ? auth.memberId : undefined,
            userId: auth.type === "USER" ? auth.userId : undefined,
            roomId,
            identityType: auth.type,
            leftAt: null,
          },
          select: { id: true },
        });

        if (!member) {
          return acknowledge?.({
            success: false,
            message: "You are not an active member of this room",
          });
        }

        // 5. Join only after all authorization checks pass.
        await socket.join(`room:${roomId}`);

        // 6. Acknowledge successful authorization to the client.
        return acknowledge?.({
          success: true,
          message: "Successfully joined room",
          roomId,
        });
      } catch (error) {
        console.error("Room authorization error:", error);

        return acknowledge?.({
          success: false,
          message: "Unable to join room",
        });
      }
    });

    ///////////////////////leave room////////////////////////
    socket.on("leave_room", async (data, acknowledge) => {
      try {
        // Validate the room ID received from the client.
        const result = joinRoomSchema.safeParse(data);

        if (!result.success) {
          return acknowledge?.({
            success: false,
            message: "Invalid room ID",
          });
        }

        const { roomId } = result.data;
        const auth = socket.data.auth;

        // Verify that the socket's session is still active.
        const isValidSession = await isSocketSessionValid(auth);

        if (!isValidSession) {
          acknowledge?.({
            success: false,
            message: "Your session is invalid or expired. Please reconnect.",
          });

          // Disconnect the socket because its authentication is no longer valid.
          socket.disconnect(true);
          return;
        }

        // Guests must not leave or manipulate another room's subscription.
        if (auth.type === "GUEST" && auth.roomId !== roomId) {
          return acknowledge?.({
            success: false,
            message: "You are not authorized to leave this room",
          });
        }

        const socketRoom = `room:${roomId}`;

        // Check whether this socket actually joined the requested room.
        if (!socket.rooms.has(socketRoom)) {
          return acknowledge?.({
            success: false,
            message: "You have not joined this room",
          });
        }

        // Remove this socket from live broadcasts only.
        // The database membership and guest session remain unchanged.
        await socket.leave(socketRoom);

        return acknowledge?.({
          success: true,
          message: "You have left the live room",
          roomId,
        });
      } catch (error) {
        console.error("Room leave error:", error);

        return acknowledge?.({
          success: false,
          message: "Unable to leave the live room",
        });
      }
    });

    //////////////////// send message ////////////////////////
    socket.on("send_message", async (data, acknowledge) => {
      try {
        // 1. Validate the incoming payload.
        const result = socketMessageSchema.safeParse(data);

        if (!result.success) {
          return acknowledge?.({
            success: false,
            message: "Invalid message data",
          });
        }

        const { roomId, content } = result.data;
        const auth = socket.data.auth;

        // Verify that the socket's session is still active.
        const isValidSession = await isSocketSessionValid(auth);

        if (!isValidSession) {
          acknowledge?.({
            success: false,
            message: "Your session is invalid or expired. Please reconnect.",
          });

          // Disconnect the socket to prevent further operations.
          socket.disconnect(true);
          return;
        }

        // 2. Guests can only send messages to their authenticated room.
        if (auth.type === "GUEST" && auth.roomId !== roomId) {
          return acknowledge?.({
            success: false,
            message: "You are not authorized to send messages to this room",
          });
        }

        // 3. Ensure this socket has joined the room.
        const socketRoom = `room:${roomId}`;

        if (!socket.rooms.has(socketRoom)) {
          return acknowledge?.({
            success: false,
            message: "Join the room before sending messages",
          });
        }

        // 4. Resolve the sender's membership from authenticated identity.
        // Never accept senderMemberId from the client.
        const member = auth.type === "GUEST"
          ? await prisma.roomMember.findFirst({
            where: {
              id: auth.memberId,
              roomId,
              identityType: "GUEST",
              leftAt: null,
            },
            select: { id: true },
          })
          : await prisma.roomMember.findFirst({
            where: {
              userId: auth.userId,
              roomId,
              identityType: "USER",
              leftAt: null,
            },
            select: { id: true },
          });

        if (!member) {
          return acknowledge?.({
            success: false,
            message: "You are not an active member of this room",
          });
        }

        // 5. Check the message rate limit before saving anything.
        const isAllowed = checkMessageRateLimit(member.id);

        if (!isAllowed) {
          return acknowledge?.({
            success: false,
            message: "You're sending messages too quickly. Please wait a moment.",
          });
        }

        // 6. Save the message before broadcasting it.
        const message = await sendMessage({
          roomId,
          senderMemberId: member.id,
          content,
        });

        // 6. Broadcast the saved message to other room participants.
        // The sender receives the saved message through the acknowledgement.
        socket.to(socketRoom).emit("new_message", message);

        // 7. Confirm successful delivery to the sender.
        return acknowledge?.({
          success: true,
          message: "Message sent successfully",
          data: message,
        });

      } catch (error) {
        console.error("Send message error:", error);

        return acknowledge?.({
          success: false,
          message: "Unable to send message",
        });
      }
    });

  });
};

