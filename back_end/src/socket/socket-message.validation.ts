import { z } from "zod";
// Validate the message payload received from the client.
export const socketMessageSchema = z.object({
  roomId: z.string().uuid(),
  content: z.string().trim().min(1).max(5000),
});