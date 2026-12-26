import { splitText, dailyNoteLink, newNoteLink, calendarLink, localStamp, dueDate } from './links.js?v=5';
import { parseEvent } from './parse-event.js?v=5';
import { getWorkspaces, getProjects, createTask } from './asana.js?v=5';
import { addRecent } from './recent.js?v=5';

const $ = (id) => document.getElementById(id);
const box = $('text');
const form = $('event-form');
const taskForm = $('task-form');
const say = (message) => { $('status').textContent = message; };

const load = (id) => JSON.parse(localStorage.getItem(`account.${id}`) ?? 'null');
const store = (id, account) => localStorage.setItem(`account.${id}`, JSON.stringify(account));

function open(url) {
  const link = document.createElement('a');
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
}

function hasText() {
  if (box.value.trim()) return true;
  say('Type something first.');
  box.focus();
  return false;
}

// Unsent text survives closing the app.
function setText(text) {
  box.value = text;
  localStorage.setItem('draft', text);
}
box.addEventListener('input', () => localStorage.setItem('draft', box.value));

// Recent: the app cannot tell whether NotePlan or Calendar really saved
// something, so the text can always be put back.

const recent = () => JSON.parse(localStorage.getItem('recent') ?? '[]');

function remember(kind) {
  if (!box.value.trim()) return;
  const entry = { kind, text: box.value, at: Date.now() };
  localStorage.setItem('recent', JSON.stringify(addRecent(recent(), entry)));
  showRecent();
}

function showRecent() {
  const list = recent();
  $('recent').hidden = !list.length;
  $('recent-list').replaceChildren(...list.map((entry) => {
    const item = document.createElement('li');
    const words = document.createElement('div');
    const title = document.createElement('div');
    const detail = document.createElement('small');
    const back = document.createElement('button');
    title.textContent = splitText(entry.text).title;
    title.className = 'title';
    const when = new Date(entry.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    detail.textContent = `${entry.kind} \u00b7 ${when}`;
    words.append(title, detail);
    back.type = 'button';
    back.className = 'quiet';
    back.textContent = 'Put back';
    back.setAttribute('aria-label', `Put back ${title.textContent}`);
    back.addEventListener('click', () => {
      if (box.value !== entry.text) remember('Not sent');
      setText(entry.text);
      closeForms();
      say('');
      box.focus();
    });
    item.append(words, back);
    return item;
  }));
}

function closeForms() {
  form.hidden = true;
  closeOptions();
}

// Moves the text to Recent and empties the box.
function finish(kind, message) {
  remember(kind);
  setText('');
  closeForms();
  say(message);
}

// Sending

const LABELS = { work: 'Work', life: 'Life' };
let sending = false;

function accountFor(id) {
  const account = load(id);
  if (!account) {
    $('settings').open = true;
    say(`Add your ${LABELS[id]} token in Settings first.`);
  }
  return account;
}

async function sendTask(id) {
  if (sending || !hasText()) return;
  const account = accountFor(id);
  if (!account) return;
  const label = LABELS[id];
  // Options apply only while this account's options are open.
  const chosen = optionsFor === id ? readOptions() : {};
  if (!chosen) return;
  const buttons = document.querySelectorAll('button');
  sending = true;
  box.readOnly = true;
  buttons.forEach((b) => { b.disabled = true; });
  say('Sending\u2026');
  try {
    await createTask(account, { ...splitText(box.value), project: chosen.project?.gid, due: chosen.due });
    finish(`${label} task`, `${label} task created in ${chosen.project?.name ?? account.workspace.name}${chosen.dueText ?? ''}.`);
  } catch (error) {
    say(error.message);
  } finally {
    sending = false;
    box.readOnly = false;
    buttons.forEach((b) => { b.disabled = false; });
  }
}

for (const id of Object.keys(LABELS)) {
  $(id).addEventListener('click', () => sendTask(id));
  $(`${id}-options`).addEventListener('click', () => {
    if (optionsFor === id) closeOptions();
    else openOptions(id);
  });
}

// Task options: project and due date for one task.

let optionsFor = null;
let project = null;

function openOptions(id) {
  const account = accountFor(id);
  if (!account) return;
  closeForms();
  optionsFor = id;
  $('task-heading').textContent = `${LABELS[id]} task options`;
  taskForm.hidden = false;
  say('');
  showProjects();
  if (!savedProjects(id)) updateProjects();
  taskForm.scrollIntoView({ block: 'nearest' });
}

function closeOptions() {
  optionsFor = null;
  project = null;
  taskForm.reset();
  taskForm.hidden = true;
  $('due-date').hidden = true;
}

const savedProjects = (id) => JSON.parse(localStorage.getItem(`projects.${id}`) ?? 'null');

function showProjects() {
  const words = $('project-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const all = savedProjects(optionsFor) ?? [];
  const matches = all.filter((p) => words.every((w) => p.name.toLowerCase().includes(w)));
  // The current choice stays in view even when the search leaves it out.
  if (project && !matches.some((p) => p.gid === project.gid)) matches.unshift(project);
  $('projects').replaceChildren(...[null, ...matches].map((p) => {
    const row = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'project';
    radio.checked = p?.gid === project?.gid;
    radio.addEventListener('change', () => { project = p; });
    row.append(radio, p ? p.name : 'My Tasks (no project)');
    return row;
  }));
}

async function updateProjects() {
  const id = optionsFor;
  const account = load(id);
  const state = (message) => { if (optionsFor === id) $('projects-state').textContent = message; };
  state('Loading projects\u2026');
  $('projects-refresh').disabled = true;
  try {
    const list = await getProjects(account);
    if (load(id)?.token !== account.token) return; // the token changed meanwhile
    localStorage.setItem(`projects.${id}`, JSON.stringify(list));
    if (optionsFor === id) {
      if (project && !list.some((p) => p.gid === project.gid)) project = null;
      showProjects();
    }
    state(list.length ? '' : 'No projects found.');
  } catch (error) {
    state(error.message);
  } finally {
    $('projects-refresh').disabled = false;
  }
}

// The chosen project and due date, or null when a date still has to be picked.
function readOptions() {
  const choice = taskForm.elements.due.value;
  const due = dueDate(choice, $('due-date').value, new Date());
  if (choice === 'pick' && !due) {
    say('Pick a due date first.');
    return null;
  }
  const day = due && new Date(`${due}T12:00`).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return { project, due, dueText: due ? `, due ${day}` : '' };
}

taskForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendTask(optionsFor);
});
taskForm.addEventListener('change', () => {
  $('due-date').hidden = taskForm.elements.due.value !== 'pick';
});
$('project-search').addEventListener('input', showProjects);
$('project-search').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') event.preventDefault(); // searching must not send
});
$('projects-refresh').addEventListener('click', updateProjects);
$('task-cancel').addEventListener('click', closeOptions);

$('daily').addEventListener('click', () => {
  if (!hasText()) return;
  open(dailyNoteLink(box.value));
  finish('Daily note', 'Handed to NotePlan. If it isn\u2019t in today\u2019s note, use Put back.');
});

$('new').addEventListener('click', () => {
  if (!hasText()) return;
  open(newNoteLink(box.value));
  finish('New note', 'Handed to NotePlan. If it isn\u2019t in your + folder, use Put back.');
});

// Event: read the text, show what was found, then hand it over.

const field = form.elements;
let eventNotes = '';

$('event').addEventListener('click', () => {
  if (!hasText()) return;
  closeForms();
  const event = parseEvent(box.value);
  const [date, time] = localStamp(event.start).split(' ');
  field.title.value = event.title;
  field.date.value = date;
  field.time.value = time;
  field.minutes.value = event.minutes;
  field.location.value = event.location;
  eventNotes = event.notes;
  form.hidden = false;
  say('');
  form.scrollIntoView({ block: 'nearest' });
});

form.addEventListener('submit', (submit) => {
  submit.preventDefault();
  open(calendarLink({
    title: field.title.value.trim(),
    start: new Date(`${field.date.value}T${field.time.value}`),
    minutes: Number(field.minutes.value),
    location: field.location.value.trim(),
    notes: eventNotes,
  }));
  finish('Event', 'Handed to Apple Calendar. If it isn\u2019t there, use Put back.');
});

$('event-cancel').addEventListener('click', () => { form.hidden = true; });

// Refresh: start over with an empty box and the newest version of the app.
$('refresh').addEventListener('click', () => {
  finish('Not sent', '');
  if (navigator.onLine) location.reload();
});

// Settings

function addAccount(id, label) {
  const card = $('account').content.cloneNode(true).querySelector('form');
  const [state, input, choice, save, remove] =
    ['.state', 'input', 'select', '.save', '.remove'].map((s) => card.querySelector(s));
  let pending = null; // a token waiting for a workspace choice
  card.querySelector('h2').textContent = label;
  input.setAttribute('aria-label', `${label} Asana token`);
  choice.setAttribute('aria-label', `${label} workspace`);

  function show(message) {
    const account = load(id);
    state.textContent = message ?? (account ? `Connected to ${account.workspace.name}.` : 'No token yet.');
    remove.hidden = !account;
    input.disabled = !!pending;
    choice.hidden = !pending;
    save.textContent = pending ? 'Use this workspace' : 'Test and save';
  }

  function connect(token, workspace) {
    localStorage.removeItem(`projects.${id}`);
    if (optionsFor === id) closeOptions();
    store(id, { token, workspace });
    pending = null;
    input.value = '';
    show();
  }

  card.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) {
      connect(pending.token, pending.workspaces[choice.selectedIndex]);
      return;
    }
    const token = input.value.trim();
    if (!token) { show('Paste a token first.'); return; }
    save.disabled = remove.disabled = true;
    show('Testing\u2026');
    try {
      const workspaces = await getWorkspaces(token);
      if (!workspaces.length) {
        show('This account has no workspace.');
      } else if (workspaces.length === 1) {
        connect(token, workspaces[0]);
      } else {
        pending = { token, workspaces };
        choice.replaceChildren(...workspaces.map((w) => new Option(w.name)));
        show('Which workspace should tasks go to?');
      }
    } catch (error) {
      show(error.message);
    } finally {
      save.disabled = remove.disabled = false;
    }
  });

  remove.addEventListener('click', () => {
    localStorage.removeItem(`account.${id}`);
    localStorage.removeItem(`projects.${id}`);
    if (optionsFor === id) closeOptions();
    pending = null;
    show();
  });

  show();
  $('accounts').append(card);
}

box.value = localStorage.getItem('draft') ?? '';
showRecent();
for (const [id, label] of Object.entries(LABELS)) addAccount(id, label);
