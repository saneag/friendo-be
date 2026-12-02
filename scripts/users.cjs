require('dotenv/config');

const USAGE = `Usage:
  node scripts/users.cjs delete <email>     Hide the user, their posts and comments, and sign them out
  node scripts/users.cjs restore <email>    Bring a deleted user back with everything they wrote
  node scripts/users.cjs purge [days]       Permanently remove users deleted more than <days> ago (default 30)`;

async function run(prisma, [command, argument]) {
    if (command === 'delete' || command === 'restore') {
        if (!argument) throw new Error(USAGE);
        const user = await prisma.user.findUnique({
            where: { email: argument },
        });
        if (!user) throw new Error(`No user with email ${argument}`);
        if (command === 'delete') {
            await prisma.$transaction([
                prisma.user.update({
                    where: { id: user.id },
                    data: { deletedAt: new Date() },
                }),
                prisma.session.deleteMany({ where: { userId: user.id } }),
                prisma.passwordResetToken.deleteMany({
                    where: { userId: user.id },
                }),
            ]);
            return `Deleted ${argument}`;
        }
        await prisma.user.update({
            where: { id: user.id },
            data: { deletedAt: null },
        });
        return `Restored ${argument}`;
    }
    if (command === 'purge') {
        const days = argument === undefined ? 30 : Number(argument);
        if (!Number.isFinite(days) || days < 0) throw new Error(USAGE);
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        // Posts, comments and reactions of these users are removed by the database cascade.
        const { count } = await prisma.user.deleteMany({
            where: { deletedAt: { lt: cutoff } },
        });
        return `Permanently removed ${count} user(s)`;
    }
    throw new Error(USAGE);
}

async function main() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
    const { PrismaClient } = require('../build/generated/prisma/client.js');
    const { PrismaPg } = require('@prisma/adapter-pg');
    const prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
    try {
        console.log(await run(prisma, process.argv.slice(2)));
    } finally {
        await prisma.$disconnect();
    }
}

if (require.main === module) {
    main().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { run };
