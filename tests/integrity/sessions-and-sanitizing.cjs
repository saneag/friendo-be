const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request } = require('../support/api.cjs');

test('email changes retain post ownership, live author data and valid sessions', async () => {
    const { tokens, postId } = state;
    assert.equal(
        (
            await request(
                'PATCH',
                '/user/updateUser',
                { email: 'changed@example.com' },
                tokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (await request('GET', '/user', null, tokens.accessToken)).data.email,
        'changed@example.com'
    );
    const myId = (await request('GET', '/user', null, tokens.accessToken)).data
        .id;
    assert.equal((await request('GET', `/user/${myId}`)).status, 403);
    assert.equal(
        (await request('GET', `/user/${myId}`, null, tokens.accessToken))
            .status,
        200
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/update-post/${postId}`,
                { title: 'After email change' },
                tokens.accessToken
            )
        ).status,
        200
    );
    const post = (
        await request('GET', `/get-post/${postId}`, null, tokens.accessToken)
    ).data.post;
    assert.equal(post.creator.email, 'changed@example.com');
    assert.equal(post.creator.id, myId);
    assert.equal(post.reactions[0].email, undefined);
    assert.equal((await request('GET', '/users')).status, 403);
    const users = (await request('GET', '/users', null, tokens.accessToken))
        .data.users;
    assert(
        users.every(
            (user) =>
                typeof user.id === 'string' &&
                !user.passwordHash &&
                !user.refreshToken
        )
    );
});

test('delete removes a post and logout revokes the refresh token', async () => {
    const { tokens, postId, prisma } = state;
    assert.equal(
        (
            await request(
                'DELETE',
                `/delete-post/${postId}`,
                null,
                tokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (await request('GET', `/get-post/${postId}`, null, tokens.accessToken))
            .status,
        404
    );
    assert.equal(await prisma.comment.count({ where: { postId } }), 0);
    assert.equal(await prisma.reaction.count({ where: { postId } }), 0);
    assert.equal(
        (
            await request('POST', '/user/logout', {
                refreshToken: tokens.refreshToken,
            })
        ).status,
        200
    );
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: tokens.refreshToken,
            })
        ).status,
        401
    );
});

test('post HTML is sanitized on the server before it is stored', async () => {
    const { tokens, prisma } = state;
    const evil =
        '<p onclick="alert(1)">Hi</p><script>alert(1)</script><img src=x onerror=alert(1)>' +
        '<a href="javascript:alert(1)">bad</a><a href="https://example.com/a">good</a>';
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: 'Sanitized post', content: evil },
                tokens.accessToken
            )
        ).status,
        201
    );
    const stored = await prisma.post.findFirst({
        where: { title: 'Sanitized post' },
    });
    assert(!/script|onerror|onclick|javascript:|<img/i.test(stored.content));
    const shown = (
        await request(
            'GET',
            '/get-posts?search=Sanitized',
            null,
            tokens.accessToken
        )
    ).data.posts[0].content;
    assert.equal(shown, '<p>Hi</p>bad<a href="https://example.com/a">good</a>');
});

test('rich posts keep their links and legacy posts still render', async () => {
    const { tokens, prisma } = state;
    const rich =
        '<ul><li><p>One</p></li></ul><p><a href="https://a.com/x">a</a> and <a href="https://b.com/y">b</a> <em>it</em></p>';
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: 'Rich post', content: rich },
                tokens.accessToken
            )
        ).status,
        201
    );
    const shown = (
        await request('GET', '/get-posts?search=Rich', null, tokens.accessToken)
    ).data.posts[0].content;
    assert.equal(shown, rich);
    const me = (await request('GET', '/user', null, tokens.accessToken)).data;
    await prisma.post.create({
        data: {
            title: 'Legacy post',
            content: '!@**bold** and //it//!@',
            creatorId: me.id,
        },
    });
    const legacy = (
        await request(
            'GET',
            '/get-posts?search=Legacy',
            null,
            tokens.accessToken
        )
    ).data.posts[0].content;
    assert.equal(legacy, '<p><strong>bold</strong> and <em>it</em></p>');
});
