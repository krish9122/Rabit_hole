
import zod from "zod";

export const loginSchema = zod.object({
  accountId: zod
    .string()
    .trim()
    .toUpperCase()
    .regex(/^RH-[A-F0-9]{32}$/, "Invalid account ID format"),

  password: zod
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters"),
});
