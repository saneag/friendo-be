-- AlterTable
ALTER TABLE "users" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);

-- Removing a user for good also removes their posts and comments.
ALTER TABLE "posts" DROP CONSTRAINT "posts_creatorId_fkey";
ALTER TABLE "posts" ADD CONSTRAINT "posts_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "comments" DROP CONSTRAINT "comments_creatorId_fkey";
ALTER TABLE "comments" ADD CONSTRAINT "comments_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
