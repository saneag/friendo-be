// Tests share one running API and the data earlier tests create, so state lives here.
const state = {};
const alice = {
    firstName: 'Alice',
    lastName: 'Tester',
    email: 'alice@example.com',
    password: 'TestPassword123!',
};
const bob = { ...alice, firstName: 'Bobby', email: 'bob@example.com' };

async function request(method, route, body, accessToken) {
    const headers = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (body && !(body instanceof FormData))
        headers['Content-Type'] = 'application/json';
    const response = await fetch(state.origin + '/api/hf' + route, {
        method,
        headers,
        body:
            body instanceof FormData
                ? body
                : body
                  ? JSON.stringify(body)
                  : undefined,
        signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        data = text;
    }
    // Auth tokens arrive only as cookies; expose them on `data` so tests can send them as headers.
    const setCookie = response.headers.getSetCookie();
    const cookies = {};
    for (const line of setCookie) {
        const pair = line.split(';')[0];
        const separator = pair.indexOf('=');
        cookies[pair.slice(0, separator)] = pair.slice(separator + 1);
    }
    if (data && typeof data === 'object') {
        for (const name of ['accessToken', 'refreshToken'])
            if (cookies[name]) data = { ...data, [name]: cookies[name] };
    }
    return { status: response.status, data, cookies, setCookie };
}

const upload = async (route, field, buffer, type, accessToken) => {
    const form = new FormData();
    form.set(field, new Blob([buffer], { type }), 'file.png');
    return request('POST', route, form, accessToken);
};

module.exports = { state, alice, bob, request, upload };
