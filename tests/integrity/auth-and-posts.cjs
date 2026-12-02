const { test } = require('node:test');
const assert = require('node:assert/strict');
const { state, request, alice, bob } = require('../support/api.cjs');

test('API rejects unauthenticated access', async () => {
    assert.equal((await request('GET', '/get-posts')).status, 403);
    assert.equal((await request('GET', '/user')).status, 403);
});

test('registration validates passwords and rejects duplicate accounts', async () => {
    assert.equal(
        (
            await request('POST', '/user/register', {
                ...alice,
                password: 'short',
            })
        ).status,
        400
    );
    const created = await request('POST', '/user/register', alice);
    assert.equal(created.status, 201);
    assert.equal(created.data.passwordHash, undefined);
    assert.equal(typeof created.data.id, 'string');
    assert.equal(created.data._id, undefined);
    assert.equal((await request('POST', '/user/register', alice)).status, 409);
    assert.equal((await request('POST', '/user/register', bob)).status, 201);
});

test('login and profile retrieval work without exposing credentials', async () => {
    assert.equal(
        (
            await request('POST', '/user/login', {
                email: alice.email,
                password: 'wrong',
            })
        ).status,
        401
    );
    const login = await request('POST', '/user/login', alice);
    assert.equal(login.status, 200);
    const tokens = (state.tokens = login.data);
    state.otherTokens = (await request('POST', '/user/login', bob)).data;
    const profile = await request('GET', '/user', null, tokens.accessToken);
    assert.equal(profile.status, 200);
    assert.equal(profile.data.email, alice.email);
    assert.equal(profile.data.passwordHash, undefined);
    assert.equal(profile.data.refreshToken, undefined);
});

test('refresh accepts the current token and rejects invalid tokens as HTTP 401', async () => {
    const { tokens } = state;
    const refreshed = await request('POST', '/user/refreshAccessToken', {
        refreshToken: tokens.refreshToken,
    });
    assert.equal(refreshed.status, 200);
    assert.equal(typeof refreshed.data.accessToken, 'string');
    assert.equal(
        (
            await request('POST', '/user/refreshAccessToken', {
                refreshToken: 'invalid',
            })
        ).status,
        401
    );
    assert.equal(
        (await request('POST', '/user/refreshAccessToken', {})).status,
        401
    );
});

test('post creation, listing, and literal search work', async () => {
    const { tokens } = state;
    assert.equal(
        (
            await request(
                'POST',
                '/create-post',
                {
                    title: 'Integrity post',
                    content: '<p>Hello <strong>world</strong></p>',
                },
                tokens.accessToken
            )
        ).status,
        201
    );
    const list = await request(
        'GET',
        '/get-posts?limit=10&page=1',
        null,
        tokens.accessToken
    );
    assert.equal(list.status, 200);
    assert.equal(list.data.totalPostsNumber, 1);
    assert.equal(list.data.posts[0].title, 'Integrity post');
    assert.match(list.data.posts[0].content, /world/);
    const postId = (state.postId = list.data.posts[0].id);
    assert.equal(typeof postId, 'string');
    assert.equal(list.data.posts[0]._id, undefined);
    assert(!JSON.stringify(list.data).includes('passwordHash'));
    const search = await request(
        'GET',
        '/get-posts?search=' + encodeURIComponent('.*'),
        null,
        tokens.accessToken
    );
    assert.equal(search.data.totalPostsNumber, 0);
});
