const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
    buildPasswordResetEmail,
} = require('../build/utils/emailTemplate.js');

const build = (firstName = 'Ana') =>
    buildPasswordResetEmail({
        firstName,
        link: 'https://friendo.example.com/reset-password?token=abc&x=1',
        expiresInMinutes: 30,
        webUrl: 'https://friendo.example.com/',
    });

test('password reset html has button link, logo and preheader', () => {
    const { html, subject } = build();
    assert.equal(subject, 'Reset your Friendo password');
    assert.ok(
        html.includes(
            'href="https://friendo.example.com/reset-password?token=abc&amp;x=1"'
        )
    );
    assert.ok(
        html.includes('https://friendo.example.com/assets/logo_bg.png')
    );
    assert.ok(html.includes('display:none;max-height:0'));
});

test('password reset escapes user input in html only', () => {
    const { html, text } = build('<img src=x onerror=1>');
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;img src=x onerror=1&gt;'));
    assert.ok(text.includes('<img src=x onerror=1>'));
});

test('password reset text fallback contains the link', () => {
    assert.ok(
        build().text.includes(
            'https://friendo.example.com/reset-password?token=abc&x=1'
        )
    );
});
