const { test } = require('node:test');
const assert = require('node:assert/strict');

test('getVersion reads the build metadata from the environment', () => {
    process.env.GIT_COMMIT = 'abc1234';
    process.env.BUILT_AT = '2026-01-02T03:04:05Z';
    process.env.NODE_ENV = 'test';
    delete require.cache[require.resolve('../build/utils/version.js')];
    const { getVersion } = require('../build/utils/version.js');

    assert.deepEqual(getVersion(), {
        commit: 'abc1234',
        builtAt: '2026-01-02T03:04:05Z',
        environment: 'test',
    });
});
