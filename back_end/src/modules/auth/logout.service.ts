
import { createHash } from "node:crypto";
import { prisma } from "../../config/database.js";

export const logoutUser = async (sessionToken: string) => {
  const tokenHash = createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  await prisma.session.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
};
