import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkspaces, getProjects, getInbox, createTask } from '../asana.js';

const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
const account = { token: 'fake-secret', workspace: { gid: '11', name: 'W' } };
const task = { title: 'T', notes: 'N' };

test('creates one assigned task in the chosen workspace', async () => {
  const calls = [];
  await createTask(account, task, { fetcher: async (url, init) => { calls.push([url, init]); return reply(201, { data: { gid: '5' } })(); } });
  assert.equal(calls.length, 1);
  const [url, init] = calls[0];
  assert.equal(url, 'https://app.asana.com/api/1.0/tasks');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer fake-secret');
  assert.deepEqual(JSON.parse(init.body), { data: { name: 'T', notes: 'N', assignee: 'me', workspace: '11' } });
});

test('reads every workspace', async () => {
  const workspaces = [{ gid: '1', name: 'A' }, { gid: '2', name: 'B' }];
  assert.deepEqual(await getWorkspaces('x', { fetcher: reply(200, { data: { gid: '9', workspaces } }) }), workspaces);
});

test('a refused task says why, without the token', async () => {
  const fails = (status, body, expected) => assert.rejects(createTask(account, task, { fetcher: reply(status, body) }),
    (e) => expected.test(e.message) && !e.message.includes('fake-secret') && !e.mayExist);
  await fails(401, {}, /did not accept/);
  await fails(400, { errors: [{ message: 'Bad workspace' }] }, /Bad workspace/);
});

test('a lost connection or server error warns the task may exist, with no retry', async () => {
  for (const make of [async () => { throw new TypeError('fake-secret'); }, reply(502, {})]) {
    let calls = 0;
    await assert.rejects(createTask(account, task, { fetcher: () => { calls++; return make(); } }),
      (e) => e.mayExist && /may already exist/.test(e.message) && !e.message.includes('fake-secret'));
    assert.equal(calls, 1);
  }
});

test('sends project and due date only when chosen', async () => {
  let body;
  const fetcher = async (url, init) => { body = JSON.parse(init.body).data; return reply(201, { data: { gid: '5' } })(); };
  await createTask(account, { ...task, project: '77', due: '2026-12-28' }, { fetcher });
  assert.deepEqual([body.projects, body.due_on], [['77'], '2026-12-28']);
  await createTask(account, { ...task, project: undefined, due: '' }, { fetcher });
  assert.ok(!('projects' in body) && !('due_on' in body));
});

test('lists projects past the first 100, active only, by name', async () => {
  const urls = [];
  const page = (from, n) => Array.from({ length: n }, (_, i) => ({ gid: String(from + i), name: `P${String(999 - from - i)}` }));
  const fetcher = async (url) => {
    urls.push(new URL(url).searchParams);
    return reply(200, urls.length === 1
      ? { data: page(0, 100), next_page: { offset: 'a+b=' } }
      : { data: page(100, 30), next_page: null })();
  };
  const list = await getProjects(account, { fetcher });
  assert.equal(list.length, 130);
  assert.equal(list[0].name, 'P870');
  assert.deepEqual(urls.map((u) => [u.get('workspace'), u.get('archived'), u.get('offset')]),
    [['11', 'false', null], ['11', 'false', 'a+b=']]);
});

test('the inbox counts open tasks with no project, across pages', async () => {
  const urls = [];
  const pages = [
    { data: { gid: '40' } },
    { data: [{ projects: [] }, { projects: [{ gid: '2' }] }, { projects: [], parent: { gid: '7' } }], next_page: { offset: 'abc' } },
    { data: [{ projects: [], parent: null }], next_page: null },
  ];
  const fetcher = async (url) => { urls.push(url); return reply(200, pages[urls.length - 1])(); };
  assert.deepEqual(await getInbox(account, { fetcher }), { list: '40', count: 2 });
  assert.match(urls[0], /\/users\/me\/user_task_list\?workspace=11$/);
  assert.match(urls[1], /\/user_task_lists\/40\/tasks\?completed_since=now/);
  assert.match(urls[2], /&offset=abc$/);
});
