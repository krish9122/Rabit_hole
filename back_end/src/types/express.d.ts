import type { User } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      user?: Pick<User, "id" | "accountId" | "createdAt">;
      
      guest?: {
        sessionId: string;
        memberId: string;
        roomId: string;
        codename: string;
        role: "OWNER" | "MEMBER";
      };
    }

  }
}


export {};
