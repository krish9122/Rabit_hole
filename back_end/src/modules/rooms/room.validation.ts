
import zod from "zod";

export const createRoomSchema = zod.object({
  name: zod
    .string()
    .trim()
    .min(1, "Room name is required")
    .max(80, "Room name cannot exceed 80 characters"),

  password: zod
    .string()
    .min(8, "Room password must be at least 8 characters")
    .max(128, "Room password cannot exceed 128 characters"),

  codename: zod
    .string()
    .trim()
    .min(3, "Codename must be at least 3 characters")
    .max(30, "Codename cannot exceed 30 characters"),

    //here
  expiresAt: zod
    .string()
    .refine(
      (value) => !Number.isNaN(Date.parse(value)),
      "Invalid expiration date"
    )
    .refine(
      (value) => new Date(value).getTime() > Date.now(),
      "Expiration must be in the future"
    ),
});

// Validate the room ID and requested new expiration date.
export const extendRoomExpirationSchema = zod.object({
  expiresAt: zod.coerce.date({
    error: "A valid expiration date is required",
  }).refine(
    (date) => date > new Date(),
    "New expiration must be in the future"
  ),
});

export const roomIdSchema = zod.object({
  roomId: zod.string().uuid("Invalid room ID"),
});

export const guestJoinSchema = zod.object({
  password: zod.string().min(1, "Room password is required").max(128),
  codename: zod.string().trim().min(3).max(30),
});

export const userJoinSchema = guestJoinSchema;
