
//Now TypeScript understands that socket.data.auth has two possible shapes.
import type { RoomRole } from "@prisma/client";

// Extend Socket.IO's built-in data type with our authenticated identities.
declare module "socket.io" {
  interface SocketData {
    auth:
      | {
          // Registered-user identity.
          type: "USER";
          sessionId: string;
          userId: string;
        }
      | {
          // Guest identity.
          type: "GUEST";
          sessionId: string;
          memberId: string;
          roomId: string;
          codename: string;
          role: RoomRole;
        };
  }
}