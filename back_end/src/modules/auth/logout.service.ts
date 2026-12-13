import { createHash } from "node:crypto";
import { prisma } from "../../config/database.js";

export const logoutUser = async (sessionToken: string) => {
  // Hash the raw session token before querying the database.
  const tokenHash = createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  // Find the session associated with this token.
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      revokedAt: true,
    },
  });

  // Return null if the session doesn't exist or was already revoked.
  if (!session || session.revokedAt) {
    return null;
  }

  // Revoke the active session.
  await prisma.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });

  // Return the ID so the controller can disconnect its sockets.
  return session.id;
};