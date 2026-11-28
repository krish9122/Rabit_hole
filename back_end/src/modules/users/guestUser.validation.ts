
import zod from "zod";

export const joinRoomSchema = zod.object({
  codename: zod
    .string()
    .trim()
    .min(3, "Codename must contain at least 3 characters")
    .max(30, "Codename cannot exceed 30 characters"),

  password: zod
    .string()
    .min(1, "Room password is required")
    .max(128, "Password cannot exceed 128 characters"),
});
