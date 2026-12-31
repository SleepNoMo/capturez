import { splitText, dailyNoteLink, newNoteLink, calendarLink, reminderLink, inboxLink, localStamp, dueDate, dayFromNow } from './links.js?v=12';
import { parseEvent } from './parse-event.js?v=12';
import { getWorkspaces, getProjects, getInbox, createTask } from './asana.js?v=12';
import { addRecent } from './recent.js?v=12';

const $ = (id) => document.getElementById(id);
const box = $('text');
const form = $('event-form');
const taskForm = $('task-form');
const dailyForm = $('daily-form');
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
  closeDaily();
}

// Moves the text to Recent and empties the box.
function finish(kind, message) {
  remember(kind);
  setText('');
  closeForms();
  say(message);
}

// Closing: on a computer the window closes after a capture, unless Keep open is
// on. A browser allows that only while the window has a single page in its
// history, so nothing here may add one. Phones have no window to close.

const closes = navigator.maxTouchPoints === 0;
$('keep').hidden = !closes;
$('keep-open').checked = localStorage.getItem('keepOpen') === 'yes';
$('keep-open').addEventListener('change', () => {
  localStorage.setItem('keepOpen', $('keep-open').checked ? 'yes' : 'no');
  box.focus();
});

// Coming back to the window puts the cursor in the box, ready for a thought.
if (closes) {
  window.addEventListener('focus', () => {
    if (document.activeElement === document.body) box.focus({ preventScroll: true });
  });
}

// Waits a moment so the message can be read. Typing again cancels the close.
function closeSoon() {
  if (!closes || $('keep-open').checked) return;
  setTimeout(() => { if (!box.value && !$('keep-open').checked) window.close(); }, 700);
}

// NotePlan and Shortcuts give no answer, so the window waits until one of them
// comes to the front. If neither does, it stays open with its message showing.
function closeAfterHandoff() {
  const left = () => { stop(); closeSoon(); };
  const stop = () => {
    window.removeEventListener('blur', left);
    clearTimeout(limit);
  };
  const limit = setTimeout(stop, 10000);
  window.addEventListener('blur', left);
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
    await createTask(account, { ...splitText(box.value), project: chosen.project?.gid, section: savedInbox(id)?.section, due: chosen.due });
    finish(`${label} task`, `${label} task created in ${chosen.project?.name ?? inboxName(id)}${chosen.dueText ?? ''}.`);
    countInbox(id);
    closeSoon();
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

// Inboxes: where captures wait. Asana can be counted; NotePlan and Calendar
// give a web page no way to count, so those are links only.

const savedInbox = (id) => JSON.parse(localStorage.getItem(`inbox.${id}`) ?? 'null');
const inboxName = (id) => (savedInbox(id)?.section ? 'your INBOX' : 'My Tasks');
const showAccount = {}; // redraws an account's line in Settings

function showInbox(id) {
  const link = $(`inbox-${id}`);
  const saved = load(id) && savedInbox(id);
  link.firstElementChild.textContent = saved ? saved.count : '\u2013';
  link.href = inboxLink(id, saved ?? {}) || '#settings';
  link.target = saved ? '_blank' : '';
  link.rel = 'noopener';
  link.title = saved
    ? `${saved.count} open in ${saved.section ? 'INBOX' : 'My Tasks with no project'}, as of ${new Date(saved.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
    : load(id) ? 'Not counted yet' : `Add your ${LABELS[id]} token in Settings`;
}

async function countInbox(id) {
  const account = load(id);
  if (!account) { showInbox(id); return; }
  try {
    const inbox = await getInbox(account);
    if (load(id)?.token !== account.token) return; // the token changed meanwhile
    localStorage.setItem(`inbox.${id}`, JSON.stringify({ ...inbox, at: Date.now() }));
  } catch { /* the last count stays, and its time is in the tooltip */ }
  showInbox(id);
  showAccount[id]?.();
}

const countInboxes = () => { if (navigator.onLine) Object.keys(LABELS).forEach(countInbox); };

for (const id of Object.keys(LABELS)) {
  showInbox(id);
  $(`inbox-${id}`).addEventListener('click', (event) => {
    if (savedInbox(id)) return;
    event.preventDefault(); // a jump within the page would add to the history
    if (!load(id)) $('settings').open = true;
    $('settings').scrollIntoView({ block: 'nearest' });
  });
}
for (const kind of ['daily', 'new', 'event']) {
  $(`inbox-${kind}`).href = inboxLink(kind, { touch: navigator.maxTouchPoints > 0 });
}
countInboxes();
document.addEventListener('visibilitychange', () => { if (!document.hidden) countInboxes(); });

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
    row.append(radio, p ? p.name : 'No project');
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

// Daily note: today, unless its options are open with another day chosen.

let dailyOpened = ''; // the day the options were opened, which their choices count from

function closeDaily() {
  dailyForm.reset();
  dailyForm.hidden = true;
  $('daily-date').hidden = true;
}

$('daily-options').addEventListener('click', () => {
  if (!dailyForm.hidden) { closeDaily(); return; }
  closeForms();
  const now = new Date();
  dailyOpened = dayFromNow(0, now);
  for (const days of [2, 3]) {
    const weekday = new Date(`${dayFromNow(days, now)}T12:00`).toLocaleDateString([], { weekday: 'long' });
    dailyForm.querySelector(`[value="${days}"] + span`).textContent = weekday;
  }
  $('daily-date').min = dailyOpened;
  dailyForm.hidden = false;
  say('');
  dailyForm.scrollIntoView({ block: 'nearest' });
});

// Left open past midnight, the choices would name the wrong days.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !dailyForm.hidden && dailyOpened !== dayFromNow(0, new Date())) closeDaily();
});

function sendDaily() {
  if (!hasText()) return;
  const today = dayFromNow(0, new Date());
  const choice = dailyForm.elements.day.value;
  const date = choice === 'pick' ? $('daily-date').value : dayFromNow(Number(choice), new Date());
  if (!date || date < today) {
    say(date ? 'Pick today or a later date.' : 'Pick a date first.');
    return;
  }
  if (date === today) {
    open(dailyNoteLink(box.value));
    closeAfterHandoff();
    finish('Daily note', 'Handed to NotePlan for today. If it isn\u2019t in today\u2019s note, open Recent and press Put back.');
    return;
  }
  const day = new Date(`${date}T12:00`).toLocaleDateString([], {
    weekday: 'short', month: 'short', day: 'numeric',
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  });
  open(dailyNoteLink(box.value, date));
  closeAfterHandoff();
  finish(`Daily note for ${day}`, `Handed to NotePlan for ${day}. If it isn\u2019t in that day\u2019s note, open Recent and press Put back.`);
}

$('daily').addEventListener('click', sendDaily);
dailyForm.noValidate = true; // sendDaily checks the date and says what is wrong
dailyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendDaily();
});
dailyForm.addEventListener('change', () => {
  $('daily-date').hidden = dailyForm.elements.day.value !== 'pick';
});
$('daily-cancel').addEventListener('click', closeDaily);

$('new').addEventListener('click', () => {
  if (!hasText()) return;
  open(newNoteLink(box.value));
  closeAfterHandoff();
  finish('New note', 'Handed to NotePlan. If it isn\u2019t in your + folder, open Recent and press Put back.');
});

// Event: read the text, show what was found, then hand it over as a calendar
// event or as a reminder.

const field = form.elements;
let eventNotes = '';

function showKind() {
  const reminder = field.kind.value === 'reminder';
  $('length').hidden = reminder;
  field.minutes.disabled = reminder; // a hidden field must not block sending
  $('time-label').textContent = reminder ? 'Alert at' : 'Start';
  $('event-add').textContent = reminder ? 'Add to Reminders' : 'Add to Calendar';
}
$('kind').addEventListener('change', showKind);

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
  field.kind.value = 'event';
  showKind();
  form.hidden = false;
  say('');
  form.scrollIntoView({ block: 'nearest' });
});

form.addEventListener('submit', (submit) => {
  submit.preventDefault();
  const reminder = field.kind.value === 'reminder';
  const details = {
    title: field.title.value.trim(),
    start: new Date(`${field.date.value}T${field.time.value}`),
    minutes: Number(field.minutes.value),
    location: field.location.value.trim(),
    notes: eventNotes,
  };
  open(reminder ? reminderLink(details) : calendarLink(details));
  closeAfterHandoff();
  finish(reminder ? 'Reminder' : 'Event', `Handed to Apple ${reminder ? 'Reminders' : 'Calendar'}. If it isn\u2019t there, open Recent and press Put back.`);
});

$('event-cancel').addEventListener('click', () => { form.hidden = true; });

// Refresh: start over with an empty box and the newest version of the app.
$('refresh').addEventListener('click', async () => {
  finish('Not sent', '');
  if (!navigator.onLine) return;
  say('Refreshing\u2026');
  try { await useNewestVersion(); } catch { /* the saved copy still works */ }
  location.reload();
});

// The app opens from a saved copy (sw.js). A newer copy is saved in the
// background and takes over at the next start, or at once on Refresh.
async function useNewestVersion() {
  const saved = await navigator.serviceWorker?.getRegistration();
  if (!saved) return;
  await saved.update();
  const next = saved.installing ?? saved.waiting;
  if (!next) return;
  await new Promise((done) => {
    const check = () => {
      if (next.state === 'installed') next.postMessage('take over');
      if (next.state === 'activated' || next.state === 'redundant') done();
    };
    next.addEventListener('statechange', check);
    setTimeout(done, 8000);
    check();
  });
}

// Settings

function addAccount(id, label) {
  const card = $('account').content.cloneNode(true).querySelector('form');
  const [state, input, choice, save, remove] =
    ['.state', 'input', 'select', '.save', '.remove'].map((s) => card.querySelector(s));
  let pending = null; // a token waiting for a workspace choice
  card.querySelector('h2').textContent = label;
  input.setAttribute('aria-label', `${label} Asana token`);
  choice.setAttribute('aria-label', `${label} workspace`);

  // Where new tasks go, once My Tasks has been read.
  function where() {
    const inbox = savedInbox(id);
    if (!inbox) return '';
    return inbox.section ? ' New tasks go to INBOX in My Tasks.' : ' My Tasks has no section named INBOX, so new tasks go to its first section.';
  }

  function show(message) {
    const account = load(id);
    state.textContent = message ?? (account ? `Connected to ${account.workspace.name}.${where()}` : 'No token yet.');
    remove.hidden = !account;
    input.disabled = !!pending;
    choice.hidden = !pending;
    save.textContent = pending ? 'Use this workspace' : 'Test and save';
  }

  function connect(token, workspace) {
    localStorage.removeItem(`projects.${id}`);
    if (optionsFor === id) closeOptions();
    localStorage.removeItem(`inbox.${id}`);
    store(id, { token, workspace });
    countInbox(id);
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
    localStorage.removeItem(`inbox.${id}`);
    showInbox(id);
    if (optionsFor === id) closeOptions();
    pending = null;
    show();
  });

  showAccount[id] = () => { if (!pending && !save.disabled) show(); };
  show();
  $('accounts').append(card);
}

box.value = localStorage.getItem('draft') ?? '';
showRecent();
for (const [id, label] of Object.entries(LABELS)) addAccount(id, label);
navigator.serviceWorker?.register('sw.js').catch(() => {}); // without it, the app loads from the network
