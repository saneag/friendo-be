import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');
const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 10000 }),
});

// A deleted user keeps their rows, but nothing they wrote may be read or acted on.
const live = { deletedAt: null };
const byLiveAuthor = { creator: live };
const filters = {
    user: live,
    post: byLiveAuthor,
    comment: { ...byLiveAuthor, post: byLiveAuthor },
    reaction: { user: live, post: byLiveAuthor },
};
const uniqueReads = new Set(['findUnique', 'findUniqueOrThrow']);
const filteredReads = new Set([
    ...uniqueReads,
    'findFirst',
    'findFirstOrThrow',
    'findMany',
    'count',
    'aggregate',
    'groupBy',
]);

function hideDeleted(filter: object) {
    return {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async $allOperations({ operation, args, query }: any) {
            if (!filteredReads.has(operation)) return query(args);
            const where = args.where ?? {};
            // Unique lookups cannot be wrapped in AND, so the filter sits beside the key.
            args.where = uniqueReads.has(operation)
                ? { ...where, ...filter }
                : { AND: [where, filter] };
            return query(args);
        },
    };
}

export const prisma = client.$extends({
    query: {
        user: hideDeleted(filters.user),
        post: hideDeleted(filters.post),
        comment: hideDeleted(filters.comment),
        reaction: hideDeleted(filters.reaction),
    },
});
export default {
    async connect(): Promise<void> {
        await prisma.$connect();
        await prisma.$queryRaw`SELECT 1`;
        console.log('Connected to PostgreSQL');
    },
    disconnect: () => prisma.$disconnect(),
};
