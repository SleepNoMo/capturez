// Talks to Asana. Error text never includes the token.
const BASE = 'https://app.asana.com/api/1.0';

export class AsanaError extends Error {
  constructor(message, mayExist = false) { super(message); this.mayExist = mayExist; }
}

async function call(path, token, { body, fetcher = fetch, timeout = 20000 } = {}) {
  const creating = body !== undefined;
  const headers = { Authorization: `Bearer ${token}` };
  if (creating) headers['Content-Type'] = 'application/json';
  const lost = () => new AsanaError(creating
    ? 'The connection dropped. The task may already exist, so check Asana before sending again.'
    : 'Could not reach Asana. Check your connection.', creating);

  let response;
  let data;
  try {
    response = await fetcher(BASE + path, {
      method: creating ? 'POST' : 'GET',
      headers,
      body: creating ? JSON.stringify({ data: body }) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
  } catch { throw lost(); }
  try { data = await response.json(); } catch { data = null; }

  if (response.status === 401) throw new AsanaError('Asana did not accept this token. Replace it in Settings.');
  if (response.status === 429) throw new AsanaError('Asana is limiting requests. Wait a minute, then try again.');
  if (response.status >= 500) throw creating ? lost() : new AsanaError('Asana is having trouble. Try again later.');
  if (!response.ok) throw new AsanaError(`Asana refused: ${data?.errors?.[0]?.message ?? `error ${response.status}`}`);
  if (!data?.data) throw lost();
  return data.data;
}

export async function getWorkspaces(token, options) {
  const me = await call('/users/me?opt_fields=workspaces.name', token, options);
  return (me.workspaces ?? []).map(({ gid, name }) => ({ gid, name }));
}

export async function createTask({ token, workspace }, { title, notes }, options) {
  return call('/tasks', token, {
    ...options,
    body: { name: title, notes, assignee: 'me', workspace: workspace.gid },
  });
}
