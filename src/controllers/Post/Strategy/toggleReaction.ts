import { prisma } from '../../../db';
import { ReactionType } from '../../../generated/prisma/client';
export async function toggleReaction(
    postId: string,
    userId: string,
    type: ReactionType
): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
        // Serialize toggles, including concurrent requests and deletion of the post.
        const posts = await tx.$queryRaw<
            { id: string }[]
        >`SELECT p.id FROM posts p
            JOIN users u ON u.id = p."creatorId" AND u."deletedAt" IS NULL
            WHERE p.id = ${postId} FOR UPDATE OF p`;
        if (!posts.length) return false;
        const where = { postId_userId: { postId, userId } };
        const existing = await tx.reaction.findUnique({ where });
        if (existing?.type === type) await tx.reaction.delete({ where });
        else
            await tx.reaction.upsert({
                where,
                create: { postId, userId, type },
                update: { type },
            });
        return true;
    });
}
