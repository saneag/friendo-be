const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request } = require('../support/api.cjs');

test('feed pagination, case-insensitive filters and SQL wildcards are literal', async () => {
    const { tokens } = state;
    const special = "Literal %_ quote ' test";
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: special, content: '<p>Search content</p>' },
                tokens.accessToken
            )
        ).status,
        201
    );
    for (const search of ['%_', "quote '", 'LITERAL']) {
        const result = await request(
            'GET',
            '/get-posts?search=' + encodeURIComponent(search),
            null,
            tokens.accessToken
        );
        assert.equal(result.status, 200);
        assert.equal(result.data.totalPostsNumber, 1);
        assert.equal(result.data.posts[0].title, special);
    }
    const creator = await request(
        'GET',
        '/get-posts?search=ALICE&email=ALICE%40EXAMPLE.COM',
        null,
        tokens.accessToken
    );
    assert.equal(creator.status, 200);
    assert.equal(creator.data.totalPostsNumber, 3);
    const first = (
        await request(
            'GET',
            '/get-posts?limit=1&page=1',
            null,
            tokens.accessToken
        )
    ).data;
    const second = (
        await request(
            'GET',
            '/get-posts?limit=1&page=2',
            null,
            tokens.accessToken
        )
    ).data;
    assert.equal(first.posts.length, 1);
    assert.equal(second.posts.length, 1);
    assert.notEqual(first.posts[0].id, second.posts[0].id);
    assert.equal(first.totalPostsNumber, 3);
    assert(
        new Date(first.posts[0].createdAt) >=
            new Date(second.posts[0].createdAt)
    );
    const clamped = await request(
        'GET',
        '/get-posts?limit=-1&page=0',
        null,
        tokens.accessToken
    );
    assert.equal(clamped.data.posts.length, 1);
    assert.equal(
        (await request('GET', '/get-posts?email=%25', null, tokens.accessToken))
            .data.totalPostsNumber,
        0
    );
});

test('validation and missing resources return errors without writing records', async () => {
    const { tokens, postId } = state;
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                { title: 'x', content: 'hello' },
                tokens.accessToken
            )
        ).status,
        400
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/update-post/${postId}`,
                { title: 'x' },
                tokens.accessToken
            )
        ).status,
        400
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${postId}/comment`,
                { content: '' },
                tokens.accessToken
            )
        ).status,
        400
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/missing/like`,
                {},
                tokens.accessToken
            )
        ).status,
        404
    );
    assert.equal(
        (await request('GET', '/get-post/missing', null, tokens.accessToken))
            .status,
        404
    );
    assert.equal(
        (
            await request(
                'PATCH',
                '/user/updateUser',
                { firstName: '!' },
                tokens.accessToken
            )
        ).status,
        400
    );
});

test('reaction switching, toggling and concurrent requests preserve one reaction per user', async () => {
    const { tokens, postId, prisma } = state;
    const react = (type) =>
        request(
            'PATCH',
            `/react-to-post/${postId}/${type}`,
            {},
            tokens.accessToken
        );
    const read = async () =>
        (await request('GET', `/get-post/${postId}`, null, tokens.accessToken))
            .data.post;
    assert.equal((await react('dislike')).status, 200);
    assert.equal((await read()).numberOfLikes, 0);
    assert.equal((await read()).numberOfDislikes, 1);
    await react('dislike');
    assert.equal((await read()).numberOfDislikes, 0);
    await react('like');
    const results = await Promise.all(
        Array.from({ length: 8 }, () => react('like'))
    );
    assert(results.every((result) => result.status === 200));
    assert.equal((await read()).numberOfLikes, 1);
    assert.equal(await prisma.reaction.count({ where: { postId } }), 1);
});
