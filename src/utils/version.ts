import { execSync } from 'child_process';

const git = (args: string): string | null => {
    try {
        return execSync(`git ${args}`, {
            stdio: ['ignore', 'pipe', 'ignore'],
        })
            .toString()
            .trim();
    } catch {
        return null;
    }
};

// Docker builds have no .git folder, so deploys pass these values as build args.
export const getVersion = () => {
    const envCommit = process.env.GIT_COMMIT;
    const commit =
        envCommit && envCommit !== 'unknown'
            ? envCommit
            : (git('rev-parse --short HEAD') ?? 'unknown');
    const dirty = !envCommit && Boolean(git('status --porcelain'));

    return {
        commit: dirty ? `${commit}-dirty` : commit,
        builtAt: process.env.BUILT_AT || null,
        environment: process.env.NODE_ENV || 'development',
    };
};
