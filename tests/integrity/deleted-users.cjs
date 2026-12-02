const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request, alice } = require('../support/api.cjs');

test('a deleted user disappears with their posts and comments, and can be restored or purged', async () => {
    const { tokens, otherTokens, prisma } = state;
    const { run } = require('../../scripts/users.cjs');
    const dave = { ...alice, firstName: 'Dave', email: 'dave@example.com' };
    assert.equal((await request('POST', '/user/register', dave)).status, 201);
    const daveTokens = (await request('POST', '/user/login', dave)).data;
    const daveRow = await prisma.user.findUnique({
        where: { email: dave.email },
    });
    const alicePost = (
        await request(
            'POST',
            '/create-post',
            { title: 'Alice survives', content: '<p>stays</p>' },
            tokens.accessToken
        )
    ).data.post;
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: 'Dave only post', content: '<p>gone</p>' },
                daveTokens.accessToken
            )
        ).status,
        201
    );
    const davePost = (
        await request(
            'GET',
            '/get-posts?search=Dave only',
            null,
            tokens.accessToken
        )
    ).data.posts[0];
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${alicePost.id}/comment`,
                { content: 'dave was here' },
                daveTokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${alicePost.id}/like`,
                {},
                daveTokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${davePost.id}/comment`,
                { content: 'comment on dave' },
                otherTokens.accessToken
            )
        ).status,
        200
    );
    const alicePostNow = async () =>
        (
            await request(
                'GET',
                `/get-post/${alicePost.id}`,
                null,
                tokens.accessToken
            )
        ).data.post;
    const members = async () =>
        (await request('GET', '/sidebar', null, tokens.accessToken)).data.stats;
    const before = await members();
    assert.equal((await alicePostNow()).numberOfLikes, 1);

    await run(prisma, ['delete', dave.email]);
    assert.equal(
        await prisma.session.count({ where: { userId: daveRow.id } }),
        0
    );
    assert.equal(
        (
            await request(
                'GET',
                '/get-posts?search=Dave only',
                null,
                tokens.accessToken
            )
        ).data.posts.length,
        0
    );
    assert.equal(
        (
            await request(
                'GET',
                `/get-post/${davePost.id}`,
                null,
                tokens.accessToken
            )
        ).status,
        404
    );
    assert.equal(
        (await request('GET', `/user/${daveRow.id}`, null, tokens.accessToken))
            .status,
        404
    );
    const hidden = await alicePostNow();
    assert.equal(hidden.numberOfComments, 0);
    assert.equal(hidden.numberOfLikes, 0);
    const after = await members();
    assert.equal(after.members, before.members - 1);
    assert.equal(after.posts, before.posts - 1);
    assert.equal(after.comments, before.comments - 2);
    assert.equal((await request('POST', '/user/login', dave)).status, 401);
    assert.equal(
        (await request('GET', '/user', null, daveTokens.accessToken)).status,
        404
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${alicePost.id}/like`,
                {},
                daveTokens.accessToken
            )
        ).status,
        401
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: daveTokens.refreshToken,
            })
        ).status,
        401
    );
    assert.equal((await request('POST', '/user/register', dave)).status, 409);

    await run(prisma, ['restore', dave.email]);
    assert.equal(
        (
            await request(
                'GET',
                '/get-posts?search=Dave only',
                null,
                tokens.accessToken
            )
        ).data.posts.length,
        1
    );
    const restored = await alicePostNow();
    assert.equal(restored.numberOfComments, 1);
    assert.equal(restored.numberOfLikes, 1);
    assert.equal((await request('POST', '/user/login', dave)).status, 200);

    // Purging removes users deleted before the cutoff together with their posts, comments and reactions.
    await run(prisma, ['delete', dave.email]);
    assert.equal(
        await run(prisma, ['purge', '1']),
        'Permanently removed 0 user(s)'
    );
    assert.equal(
        await run(prisma, ['purge', '0']),
        'Permanently removed 1 user(s)'
    );
    for (const model of ['post', 'comment', 'reaction']) {
        const field = model === 'reaction' ? 'userId' : 'creatorId';
        assert.equal(
            await prisma[model].count({ where: { [field]: daveRow.id } }),
            0
        );
    }
    assert.equal((await alicePostNow()).numberOfComments, 0);
});
