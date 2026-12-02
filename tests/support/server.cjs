const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const { PrismaClient } = require('../../build/generated/prisma/client.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const sharp = require('sharp');

const { state } = require('./api.cjs');

let postgres;
let databaseDir;
let output = '';

async function startServer() {
    // Uploads are decoded and re-encoded, so the fixtures must be real images.
    state.png = await sharp({
        create: { width: 2, height: 2, channels: 3, background: '#336699' },
    })
        .png()
        .toBuffer();
    // Random noise does not compress, which keeps this image above 1 MB.
    state.largePng = await sharp(randomBytes(700 * 700 * 3), {
        raw: { width: 700, height: 700, channels: 3 },
    })
        .png()
        .toBuffer();
    assert(state.largePng.length > 1_000_000);
    // A fresh temporary database; this never connects to the deployment database.
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const dbSocket = net.createServer();
    dbSocket.listen(0, '127.0.0.1');
    await once(dbSocket, 'listening');
    const dbPort = dbSocket.address().port;
    await new Promise((resolve) => dbSocket.close(resolve));
    databaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'social-api-test-'));
    postgres = new EmbeddedPostgres({
        databaseDir,
        user: 'postgres',
        password: 'test-only-password',
        port: dbPort,
        persistent: true,
        autoRehydrateSymlinks: true,
        initdbFlags: ['--encoding=UTF8', '--locale=C'],
        onLog() {},
        onError() {},
    });
    await postgres.initialise();
    await postgres.start();
    await postgres.createDatabase('integrity');
    const databaseUrl = `postgresql://postgres:test-only-password@127.0.0.1:${dbPort}/integrity`;
    execFileSync(
        process.execPath,
        [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
        {
            env: { ...process.env, DATABASE_URL: databaseUrl },
            stdio: 'pipe',
        }
    );
    state.prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: databaseUrl }),
    });
    const socket = net.createServer();
    socket.listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    await new Promise((resolve) => socket.close(resolve));
    state.origin = `http://127.0.0.1:${port}`;
    state.server = spawn(process.execPath, ['build/index.js'], {
        cwd: path.resolve(__dirname, '../..'),
        env: {
            ...process.env,
            PORT: String(port),
            DATABASE_URL: databaseUrl,
            JWTSECRET: randomBytes(32).toString('hex'),
            JWTREFRESHSECRET: randomBytes(32).toString('hex'),
            FRONTEND_ORIGIN: state.origin,
            LOGIN_RATE_LIMIT: '6',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
    });
    state.server.stdout.on('data', (data) => {
        output += data;
    });
    state.server.stderr.on('data', (data) => {
        output += data;
    });
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(
            () => reject(new Error('API startup timeout: ' + output)),
            15000
        );
        state.server.on('error', (error) => {
            clearTimeout(timeout);
            reject(error);
        });
        state.server.on('exit', (code) => {
            clearTimeout(timeout);
            reject(new Error(`API exited (${code}): ${output}`));
        });
        state.server.stdout.on('data', () => {
            if (output.includes('Server running')) {
                clearTimeout(timeout);
                resolve();
            }
        });
    });
}

async function stopServer() {
    if (state.server && state.server.exitCode === null) {
        const stopped = once(state.server, 'exit');
        state.server.kill();
        await stopped;
    }
    if (state.prisma) await state.prisma.$disconnect();
    if (postgres) await postgres.stop();
    if (databaseDir) {
        assert.equal(
            path.dirname(path.resolve(databaseDir)),
            path.resolve(os.tmpdir())
        );
        fs.rmSync(databaseDir, {
            recursive: true,
            force: true,
            maxRetries: 20,
            retryDelay: 100,
        });
    }
}

module.exports = { startServer, stopServer };
