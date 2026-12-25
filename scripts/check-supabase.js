// npm run check: the public key can read the todos row and cannot read members.
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be in the .env file.');
const read = async (path) => {
  const res = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key } });
  return { status: res.status, body: await res.json().catch(() => null) };
};

const todos = await read('todos?select=title&limit=1');
const ok = todos.status === 200 && todos.body?.length === 1;
console.log(ok ? `OK   todos: ${todos.body[0].title}` : `FAIL todos: HTTP ${todos.status} ${todos.body?.message ?? ''}`);
// Only the status and error code are printed here, never a row.
const members = await read('members?select=id&limit=1');
const shut = members.body?.code === '42501'; // permission denied
console.log(shut ? 'OK   members: the public key is refused' : `FAIL members: HTTP ${members.status}, expected permission denied`);
if (!ok || !shut) process.exitCode = 1;
