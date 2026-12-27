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
  return data;
}

export async function getWorkspaces(token, options) {
  const { data } = await call('/users/me?opt_fields=workspaces.name', token, options);
  return (data.workspaces ?? []).map(({ gid, name }) => ({ gid, name }));
}

// Every active project in the account's workspace, across all pages, by name.
export async function getProjects({ token, workspace }, options) {
  const projects = [];
  let offset = '';
  do {
    const page = await call(`/projects?workspace=${encodeURIComponent(workspace.gid)}` +
      '&archived=false&opt_fields=name&limit=100' +
      (offset && `&offset=${encodeURIComponent(offset)}`), token, options);
    projects.push(...page.data.map(({ gid, name }) => ({ gid, name })));
    offset = page.next_page?.offset ?? '';
  } while (offset);
  return projects.sort((a, b) => a.name.localeCompare(b.name));
}

const isInbox = (section) => /^inbox$/i.test(section?.name?.trim() ?? '');

// How many open tasks wait in the INBOX section of My Tasks, the list's id for
// its link, and the section's id for new tasks. Without an INBOX section, the
// count is of the tasks that have no project.
export async function getInbox({ token, workspace }, options) {
  const list = (await call(`/users/me/user_task_list?workspace=${encodeURIComponent(workspace.gid)}`, token, options)).data.gid;
  const sections = (await call(`/projects/${encodeURIComponent(list)}/sections?opt_fields=name&limit=100`, token, options)).data;
  const section = sections.find(isInbox)?.gid ?? '';
  let count = 0;
  let offset = '';
  do {
    const page = await call(`/user_task_lists/${encodeURIComponent(list)}/tasks` +
      '?completed_since=now&opt_fields=assignee_section,projects,parent&limit=100' +
      (offset && `&offset=${encodeURIComponent(offset)}`), token, options);
    count += page.data.filter((task) => (section
      ? task.assignee_section?.gid === section
      : !task.projects?.length && !task.parent)).length;
    offset = page.next_page?.offset ?? '';
  } while (offset);
  return { list, section, count };
}

export async function createTask({ token, workspace }, { title, notes, project, section, due }, options) {
  const body = { name: title, notes, assignee: 'me', workspace: workspace.gid };
  if (section) body.assignee_section = section;
  if (project) body.projects = [project];
  if (due) body.due_on = due;
  return (await call('/tasks', token, { ...options, body })).data;
}
