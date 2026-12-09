/*
  Warnings:

  - You are about to drop the column `ownerId` on the `Room` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[ownerMemberId]` on the table `Room` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "Room" DROP CONSTRAINT "Room_ownerId_fkey";

-- DropIndex
DROP INDEX "Room_ownerId_idx";

-- AlterTable
ALTER TABLE "Room" DROP COLUMN "ownerId",
ADD COLUMN     "ownerMemberId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "Room_ownerMemberId_key" ON "Room"("ownerMemberId");

-- CreateIndex
CREATE INDEX "Room_ownerMemberId_idx" ON "Room"("ownerMemberId");

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "RoomMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
