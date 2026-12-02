const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request, upload } = require('../support/api.cjs');

test('post fields with the wrong type, size or origin are rejected', async () => {
    const { tokens } = state;
    for (const content of [
        42,
        ['<p>x</p>'],
        { a: 1 },
        '<p></p>',
        '<script>alert(1)</script>',
        '<p>' + 'a'.repeat(1001) + '</p>',
    ]) {
        assert.equal(
            (
                await request(
                    'POST',
                    '/create-post',
                    { title: 'Bad content', content },
                    tokens.accessToken
                )
            ).status,
            400,
            JSON.stringify(content).slice(0, 40)
        );
    }
    for (const image of [
        'https://evil.example/x.png',
        'javascript:alert(1)',
        'uploads/postImage/../../index.js',
        'uploads/userAvatar/x.png',
        'uploads/postImage/missing.png',
        42,
    ]) {
        assert.equal(
            (
                await request(
                    'POST',
                    '/create-post-with-image',
                    { title: 'Bad image', content: '<p>x</p>', image },
                    tokens.accessToken
                )
            ).status,
            400,
            String(image)
        );
    }
    const post = (
        await request('GET', '/get-posts?search=Rich', null, tokens.accessToken)
    ).data.posts[0];
    assert.equal(
        (
            await request(
                'PATCH',
                `/update-post/${post.id}`,
                { image: 'javascript:alert(1)' },
                tokens.accessToken
            )
        ).status,
        400
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/update-post/${post.id}`,
                { content: { x: 1 } },
                tokens.accessToken
            )
        ).status,
        400
    );
    assert.equal(
        (
            await request(
                'PATCH',
                '/user/updateUser',
                { avatarUrl: 'https://evil.example/a.png' },
                tokens.accessToken
            )
        ).status,
        400
    );
});

test('uploads must be real images and can only be deleted by their owner', async () => {
    const { tokens, otherTokens, origin, png } = state;
    assert.equal(
        (
            await upload(
                '/post/postImage',
                'postImage',
                Buffer.from('<html><script>alert(1)</script></html>'),
                'image/png',
                tokens.accessToken
            )
        ).status,
        400
    );
    assert.equal(
        (
            await upload(
                '/post/postImage',
                'postImage',
                png,
                'image/jpeg',
                tokens.accessToken
            )
        ).status,
        400
    );
    const mine = await upload(
        '/post/postImage',
        'postImage',
        png,
        'image/png',
        tokens.accessToken
    );
    assert.equal(mine.status, 200);
    const fileName = mine.data.url.split('/').pop();
    assert.equal(
        (
            await request(
                'DELETE',
                '/post/postImage/' + fileName,
                null,
                otherTokens.accessToken
            )
        ).status,
        403
    );
    assert.equal((await fetch(origin + '/' + mine.data.url)).status, 200);
    assert.equal(
        (
            await request(
                'DELETE',
                '/post/postImage/' + fileName,
                null,
                tokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (
            await request(
                'DELETE',
                '/post/postImage/' + fileName,
                null,
                tokens.accessToken
            )
        ).status,
        404
    );
    assert.equal(
        (
            await request(
                'DELETE',
                '/post/postImage/..%2Findex.js',
                null,
                tokens.accessToken
            )
        ).status,
        400
    );
});
