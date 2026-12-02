const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request } = require('../support/api.cjs');

test('comments accept one character but never blank text', async () => {
    const { tokens, otherTokens } = state;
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
                `/react-to-post/${post.id}/comment`,
                { content: 'k' },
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
                { content: 'k'.repeat(500) },
                otherTokens.accessToken
            )
        ).status,
        200
    );
    for (const content of ['', '   ', '\n\t', 5, null, 'x'.repeat(501)]) {
        assert.equal(
            (
                await request(
                    'PATCH',
                    `/react-to-post/${post.id}/comment`,
                    { content },
                    otherTokens.accessToken
                )
            ).status,
            400,
            JSON.stringify(content)
        );
    }
});

test('the newest post and the newest comment come first', async () => {
    const { tokens, otherTokens } = state;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: 'Order older', content: '<p>first</p>' },
                tokens.accessToken
            )
        ).status,
        201
    );
    await wait(20);
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: 'Order newer', content: '<p>second</p>' },
                tokens.accessToken
            )
        ).status,
        201
    );
    const posts = (
        await request(
            'GET',
            '/get-posts?limit=10&page=1',
            null,
            tokens.accessToken
        )
    ).data.posts;
    assert(
        posts.findIndex((post) => post.title === 'Order newer') <
            posts.findIndex((post) => post.title === 'Order older')
    );

    const target = posts.find((post) => post.title === 'Order older');
    for (const content of [
        'first comment',
        'second comment',
        'third comment',
    ]) {
        assert.equal(
            (
                await request(
                    'PATCH',
                    `/react-to-post/${target.id}/comment`,
                    { content },
                    otherTokens.accessToken
                )
            ).status,
            200
        );
        await wait(20);
    }
    const listed = (
        await request(
            'GET',
            '/get-posts?limit=10&page=1',
            null,
            tokens.accessToken
        )
    ).data.posts.find((post) => post.id === target.id);
    assert.deepEqual(
        listed.comments.map((comment) => comment.content),
        ['third comment', 'second comment', 'first comment']
    );
    const single = (
        await request('GET', `/get-post/${target.id}`, null, tokens.accessToken)
    ).data.post;
    assert.deepEqual(
        single.comments.map((comment) => comment.content),
        ['third comment', 'second comment', 'first comment']
    );
});
