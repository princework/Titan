// Signs a test in and returns the cookie.
process.env.DEMO_USER = 'tester';
process.env.DEMO_PASSWORD = 'test-only-password';
export const signIn = async (url) =>
  (
    await fetch(`${url}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'tester', password: 'test-only-password' }),
    })
  ).headers
    .get('set-cookie')
    .split(';')[0];
