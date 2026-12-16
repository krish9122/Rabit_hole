
import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { sendMessage } from "../modules/messages/message.service.js";
import { socketMessageSchema } from "./socket-message.validation.js";
import { prisma } from "../config/database.js";
import { checkMessageRateLimit } from "../utils/message-rate-limit.js";
import { isSocketSessionValid } from "./socket-session.validation.js";
import { runSocketWork } from "./socket-work.js";

// Validate incoming room IDs instead of trusting client data.
const joinRoomSchema = z.object({
  roomId: z.string().uuid(),
});

export const registerRoomHandlers = (io: Server) => {
  io.on("connection", (socket: Socket) => {

    //////////////////// JOIN ROOM ////////////////////////
    socket.on("join_room", (data, acknowledge) => runSocketWork(async () => {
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

        // 3. Verify that the socket's session is still valid.
        const isValidSession = await isSocketSessionValid(auth);

        if (!isValidSession) {
          acknowledge?.({
            success: false,
            message: "Your session is invalid or expired. Please reconnect.",
          });

          // Disconnect sockets with invalid sessions.
          socket.disconnect(true);
          return;
        }

        // 4. Guests can only join their authenticated room.
        if (auth.type === "GUEST" && auth.roomId !== roomId) {
          return acknowledge?.({
            success: false,
            message: "You are not authorized to join this room",
          });
        }

        // 5. Check that the requested room exists and is active.
        const room = await prisma.room.findUnique({
          where: { id: roomId },
          select: {
            id: true,
            name: true,
            status: true,
            expiresAt: true,
            ownerMemberId: true,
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

        // 6. Find membership using the authenticated identity type.
        const member = auth.type === "GUEST"
          ? await prisma.roomMember.findFirst({
              where: {
                id: auth.memberId,
                roomId,
                identityType: "GUEST",
                leftAt: null,
              },
              select: { id: true, codename: true, role: true },
            })
          : await prisma.roomMember.findFirst({
              where: {
                userId: auth.userId,
                roomId,
                identityType: "USER",
                leftAt: null,
              },
              select: { id: true, codename: true, role: true },
            });

        if (!member) {
          return acknowledge?.({
            success: false,
            message: "You are not an active member of this room",
          });
        }

        // 7. Join only after all authorization checks pass.
        await socket.join(`room:${roomId}`);

        // 8. Acknowledge successful authorization with latest room & member state.
        return acknowledge?.({
          success: true,
          message: "Successfully joined room",
          roomId,
          member,
          room,
        });

      } catch (error) {
        console.error("Room authorization error:", error);

        return acknowledge?.({
          success: false,
          message: "Unable to join room",
        });
      }
    }, () => acknowledge?.({
      success: false,
      message: "Server is shutting down",
    })));

    //////////////////// LEAVE ROOM ////////////////////////
    socket.on("leave_room", (data, acknowledge) => runSocketWork(async () => {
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
        const auth = socket.data.auth;

        // 2. Verify that the socket's session is still valid.
        const isValidSession = await isSocketSessionValid(auth);

        if (!isValidSession) {
          acknowledge?.({
            success: false,
            message: "Your session is invalid or expired. Please reconnect.",
          });

          // Disconnect sockets with invalid sessions.
          socket.disconnect(true);
          return;
        }

        // 3. Guests cannot manipulate another room's subscription.
        if (auth.type === "GUEST" && auth.roomId !== roomId) {
          return acknowledge?.({
            success: false,
            message: "You are not authorized to leave this room",
          });
        }

        const socketRoom = `room:${roomId}`;

        // 4. Verify that this socket joined the requested room.
        if (!socket.rooms.has(socketRoom)) {
          return acknowledge?.({
            success: false,
            message: "You have not joined this room",
          });
        }

        // 5. Remove this socket from live broadcasts only.
        // Database membership and guest session remain unchanged.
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
    }, () => acknowledge?.({
      success: false,
      message: "Server is shutting down",
    })));

    //////////////////// SEND MESSAGE ////////////////////////
    socket.on("send_message", (data, acknowledge) => runSocketWork(async () => {
      try {
        // 1. Validate the incoming message payload.
        const result = socketMessageSchema.safeParse(data);

        if (!result.success) {
          return acknowledge?.({
            success: false,
            message: "Invalid message data",
          });
        }

        const { roomId, content } = result.data;
        const auth = socket.data.auth;

        // 2. Verify that the socket's session is still valid.
        const isValidSession = await isSocketSessionValid(auth);

        if (!isValidSession) {
          acknowledge?.({
            success: false,
            message: "Your session is invalid or expired. Please reconnect.",
          });

          // Disconnect sockets with invalid sessions.
          socket.disconnect(true);
          return;
        }

        // 3. Guests can only send messages to their authenticated room.
        if (auth.type === "GUEST" && auth.roomId !== roomId) {
          return acknowledge?.({
            success: false,
            message: "You are not authorized to send messages to this room",
          });
        }

        // 4. Verify that the room still exists and is active.
const room = await prisma.room.findUnique({
  where: { id: roomId },
  select: {
    status: true,
    expiresAt: true,
  },
});

// 4. Reject messages if the room is missing, closed, or expired.
if (
  !room ||
  room.status !== "ACTIVE" ||
  room.expiresAt <= new Date()
) {
  // Remove this socket from the unavailable room.
  await socket.leave(`room:${roomId}`);

  return acknowledge?.({
    success: false,
    message: "Room is unavailable or expired",
  });
}

        // 5. Ensure this socket has joined the room.
        const socketRoom = `room:${roomId}`;

        if (!socket.rooms.has(socketRoom)) {
          return acknowledge?.({
            success: false,
            message: "Join the room before sending messages",
          });
        }

        // 6. Resolve the sender's membership from authenticated identity.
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

        // 7. Check the message rate limit before saving anything.
        const isAllowed = checkMessageRateLimit(member.id);

        if (!isAllowed) {
          return acknowledge?.({
            success: false,
            message: "You're sending messages too quickly. Please wait a moment.",
          });
        }

        // 8. Save the message before broadcasting it.
        const message = await sendMessage({
          roomId,
          senderMemberId: member.id,
          content,
        });

        // 9. Broadcast the saved message to other room participants.
        // The sender receives the saved message through the acknowledgement.
        socket.to(socketRoom).emit("new_message", message);

        // 10. Confirm successful delivery to the sender.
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
    }, () => acknowledge?.({
      success: false,
      message: "Server is shutting down",
    })));

  });
};
