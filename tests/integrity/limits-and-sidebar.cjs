const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request, bob } = require('../support/api.cjs');

test('refresh tokens are stored hashed and credentials are rate limited', async () => {
    const { otherTokens, prisma } = state;
    const row = await prisma.user.findUnique({ where: { email: bob.email } });
    const sessions = await prisma.session.findMany({
        where: { userId: row.id },
    });
    assert(
        sessions.length > 0 &&
            sessions.every((session) =>
                /^[0-9a-f]{64}$/.test(session.tokenHash)
            )
    );
    assert(
        !sessions.some(
            (session) => session.tokenHash === otherTokens.refreshToken
        )
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: otherTokens.refreshToken,
            })
        ).status,
        200
    );
    const statuses = [];
    for (let attempt = 0; attempt < 12; attempt++) {
        statuses.push(
            (
                await request('POST', '/user/login', {
                    email: bob.email,
                    password: 'wrong-password',
                })
            ).status
        );
    }
    assert(statuses.includes(429), statuses.join(','));
});

test('the sidebar needs login and only shows activity on your own posts', async () => {
    const { tokens, otherTokens } = state;
    assert.equal((await request('GET', '/sidebar')).status, 403);
    const created = await request(
        'POST',
        '/create-post',
        { title: 'Sidebar post', content: '<p>Hello sidebar</p>' },
        tokens.accessToken
    );
    assert.equal(created.status, 201);
    const post = (
        await request(
            'GET',
            '/get-posts?search=Sidebar',
            null,
            tokens.accessToken
        )
    ).data.posts[0];
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${post.id}/like`,
                {},
                otherTokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${post.id}/comment`,
                { content: 'x'.repeat(150) },
                otherTokens.accessToken
            )
        ).status,
        200
    );

    const owner = await request('GET', '/sidebar', null, tokens.accessToken);
    assert.equal(owner.status, 200);
    assert(
        owner.data.stats.members >= 2 &&
            owner.data.stats.posts >= 1 &&
            owner.data.stats.comments >= 1
    );
    const trending = owner.data.trending.find((item) => item.id === post.id);
    assert.equal(trending.likes, 1);
    assert.equal(trending.title, 'Sidebar post');
    assert.equal(owner.data.activity.length, 1);
    assert.equal(owner.data.activity[0].postId, post.id);
    assert.equal(owner.data.activity[0].author, 'Bobby Tester');
    assert.equal(owner.data.activity[0].snippet.length, 91);
    assert(
        !JSON.stringify(owner.data).match(
            /@example\.com|passwordHash|refreshToken/
        )
    );

    // The commenter is not told about their own comment.
    const commenter = await request(
        'GET',
        '/sidebar',
        null,
        otherTokens.accessToken
    );
    assert.equal(commenter.status, 200);
    assert.equal(commenter.data.activity.length, 0);
});
