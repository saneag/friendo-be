const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { state, request, alice, bob } = require('../support/api.cjs');

test('only the author can update or delete a post', async () => {
    const { tokens, otherTokens, postId } = state;
    assert.equal(
        (
            await request(
                'PATCH',
                `/update-post/${postId}`,
                { title: 'Stolen' },
                otherTokens.accessToken
            )
        ).status,
        403
    );
    assert.equal(
        (
            await request(
                'DELETE',
                `/delete-post/${postId}`,
                null,
                otherTokens.accessToken
            )
        ).status,
        403
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/update-post/${postId}`,
                { title: 'Updated post' },
                tokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (await request('GET', `/get-post/${postId}`, null, tokens.accessToken))
            .data.post.title,
        'Updated post'
    );
});

test('reactions and comments use the authenticated identity', async () => {
    const { tokens, postId } = state;
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${postId}/like`,
                { email: bob.email },
                tokens.accessToken
            )
        ).status,
        200
    );
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${postId}/comment`,
                { email: bob.email, content: 'Hello comment' },
                tokens.accessToken
            )
        ).status,
        200
    );
    const post = (
        await request('GET', `/get-post/${postId}`, null, tokens.accessToken)
    ).data.post;
    assert.equal(post.numberOfLikes, 1);
    assert.equal(post.numberOfComments, 1);
    assert.equal(post.reactions[0].email, undefined);
    assert.equal(post.comments[0].creator.email, alice.email);
    assert.equal(
        (
            await request(
                'PATCH',
                `/react-to-post/${postId}/invalid`,
                {},
                tokens.accessToken
            )
        ).status,
        400
    );
});

test('avatar upload, profile update, image retrieval, and deletion work', async () => {
    const { tokens, origin, png } = state;
    const form = new FormData();
    form.set('avatar', new Blob([png], { type: 'image/png' }), 'avatar.png');
    const upload = await request(
        'POST',
        '/user/userAvatar',
        form,
        tokens.accessToken
    );
    assert.equal(upload.status, 200);
    assert.match(upload.data.url, /^uploads\/userAvatar\/.*\.png$/);
    const image = await fetch(origin + '/' + upload.data.url);
    assert.equal(image.status, 200);
    // The server stores a re-encoded copy, so compare the decoded picture rather than the bytes.
    const served = Buffer.from(await image.arrayBuffer());
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.deepEqual(
        await sharp(served).raw().toBuffer(),
        await sharp(png).raw().toBuffer()
    );
    assert.match(image.headers.get('content-security-policy'), /sandbox/);
    const updated = await request(
        'PATCH',
        '/user/updateUser',
        {
            ...alice,
            avatarUrl: upload.data.url,
            description: 'Updated biography',
        },
        tokens.accessToken
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.data.description, 'Updated biography');
    assert.equal(updated.data.avatarUrl, upload.data.url);
    assert.equal(
        (
            await request(
                'DELETE',
                '/user/userAvatar/' + upload.data.url.split('/').pop(),
                null,
                tokens.accessToken
            )
        ).status,
        200
    );
    assert.equal((await fetch(origin + '/' + upload.data.url)).status, 404);
});

test('post images upload and can be attached and removed', async () => {
    const { tokens, origin, largePng } = state;
    const form = new FormData();
    form.set(
        'postImage',
        new Blob([largePng], { type: 'image/png' }),
        'post.png'
    );
    const upload = await request(
        'POST',
        '/post/postImage',
        form,
        tokens.accessToken
    );
    assert.equal(upload.status, 200);
    assert.equal(
        (
            await request(
                'POST',
                '/create-post-with-image',
                {
                    title: 'Image post',
                    content: '<p>Photo</p>',
                    image: upload.data.url,
                },
                tokens.accessToken
            )
        ).status,
        201
    );
    assert.equal((await fetch(origin + '/' + upload.data.url)).status, 200);
    assert.equal(
        (
            await request(
                'DELETE',
                '/post/postImage/' + upload.data.url.split('/').pop(),
                null,
                tokens.accessToken
            )
        ).status,
        200
    );
});
