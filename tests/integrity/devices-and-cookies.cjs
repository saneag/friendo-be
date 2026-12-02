const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request, alice, bob } = require('../support/api.cjs');

test('several devices can stay signed in and logout only ends one session', async () => {
    const { otherTokens } = state;
    const second = (await request('POST', '/user/login', bob)).data;
    const third = (await request('POST', '/user/login', bob)).data;
    assert.notEqual(second.refreshToken, third.refreshToken);
    for (const session of [otherTokens, second, third]) {
        assert.equal(
            (
                await request('POST', '/user/refreshAccessToken', {
                    refreshToken: session.refreshToken,
                })
            ).status,
            200
        );
    }
    assert.equal(
        (
            await request('POST', '/user/logout', {
                refreshToken: second.refreshToken,
            })
        ).status,
        200
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: second.refreshToken,
            })
        ).status,
        401
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: otherTokens.refreshToken,
            })
        ).status,
        200
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: third.refreshToken,
            })
        ).status,
        200
    );
    assert.equal(
        (await request('POST', '/user/logout', { refreshToken: 'not-a-token' }))
            .status,
        200
    );
});

test('tokens are HttpOnly cookies that never appear in response bodies', async () => {
    const { origin } = state;
    const carol = { ...alice, firstName: 'Carol', email: 'carol@example.com' };
    assert.equal((await request('POST', '/user/register', carol)).status, 201);
    const response = await fetch(origin + '/api/hf/user/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(carol),
    });
    const body = await response.text();
    assert(!/accessToken|refreshToken|eyJ/.test(body), body);
    const cookies = response.headers.getSetCookie();
    const access = cookies.find((line) => line.startsWith('accessToken='));
    const refresh = cookies.find((line) => line.startsWith('refreshToken='));
    for (const line of [access, refresh]) {
        assert.match(line, /HttpOnly/i);
        assert.match(line, /SameSite=Strict/i);
    }
    assert.match(access, /Path=\/api\/hf(;|$)/i);
    assert.match(refresh, /Path=\/api\/hf\/user(;|$)/i);
    assert.match(access, /Max-Age=900/i);
    assert.match(refresh, /Max-Age=1209600/i);

    // A browser authenticates with the cookie alone.
    const cookieHeader = cookies.map((line) => line.split(';')[0]).join('; ');
    const profile = await fetch(origin + '/api/hf/user', {
        headers: { Cookie: cookieHeader },
    });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).email, carol.email);
});

test('state-changing requests from another origin are refused and credentials stay on the frontend origin', async () => {
    const { origin } = state;
    const forbidden = await fetch(origin + '/api/hf/user/logout', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
        },
        body: '{}',
    });
    assert.equal(forbidden.status, 403);
    const allowed = await fetch(origin + '/api/hf/user/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: '{}',
    });
    assert.equal(allowed.status, 200);
    const preflight = await fetch(origin + '/api/hf/user/login', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(
        preflight.headers.get('access-control-allow-credentials'),
        'true'
    );
    const foreign = await fetch(origin + '/api/hf/user/login', {
        method: 'OPTIONS',
        headers: {
            Origin: 'https://evil.example',
            'Access-Control-Request-Method': 'POST',
        },
    });
    assert.notEqual(
        foreign.headers.get('access-control-allow-origin'),
        'https://evil.example'
    );
});

test('refresh tokens rotate, tolerate a short overlap and revoke every session when replayed', async () => {
    const { prisma } = state;
    const carol = { ...alice, email: 'carol@example.com' };
    const first = (await request('POST', '/user/login', carol)).data;
    const phone = (await request('POST', '/user/login', carol)).data;
    const refreshed = await request('POST', '/user/refreshAccessToken', {
        refreshToken: first.refreshToken,
    });
    assert.equal(refreshed.status, 200);
    assert.match(refreshed.setCookie.join('\n'), /refreshToken=.*HttpOnly/i);
    assert.notEqual(refreshed.data.refreshToken, first.refreshToken);
    // The retired token still works for a moment, which covers two tabs refreshing at once.
    const overlap = await request('POST', '/user/refreshAccessToken', {
        refreshToken: first.refreshToken,
    });
    assert.equal(overlap.status, 200);

    // Once the overlap has passed, replaying the retired token proves it was copied.
    const row = await prisma.user.findUnique({ where: { email: carol.email } });
    await prisma.session.updateMany({
        where: { userId: row.id, previousHash: { not: null } },
        data: { graceUntil: new Date(1000) },
    });
    const replay = await request('POST', '/user/refreshAccessToken', {
        refreshToken: first.refreshToken,
    });
    assert.equal(replay.status, 401);
    assert.match(replay.setCookie.join('\n'), /refreshToken=;/);
    assert.equal(await prisma.session.count({ where: { userId: row.id } }), 0);
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: phone.refreshToken,
            })
        ).status,
        401
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: overlap.data.refreshToken,
            })
        ).status,
        401
    );
});
