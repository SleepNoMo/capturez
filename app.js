import { splitText, dailyNoteLink, newNoteLink, calendarLink, localStamp } from './links.js?v=4';
import { parseEvent } from './parse-event.js?v=4';
import { getWorkspaces, createTask } from './asana.js?v=4';
import { addRecent } from './recent.js?v=4';

const $ = (id) => document.getElementById(id);
const box = $('text');
const form = $('event-form');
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
      form.hidden = true;
      say('');
      box.focus();
    });
    item.append(words, back);
    return item;
  }));
}

// Moves the text to Recent and empties the box.
function finish(kind, message) {
  remember(kind);
  setText('');
  form.hidden = true;
  say(message);
}

// Sending

let sending = false;

async function sendTask(id, label) {
  if (sending || !hasText()) return;
  const account = load(id);
  if (!account) {
    $('settings').open = true;
    say(`Add your ${label} token in Settings first.`);
    return;
  }
  const buttons = document.querySelectorAll('button');
  sending = true;
  box.readOnly = true;
  buttons.forEach((b) => { b.disabled = true; });
  say('Sending\u2026');
  try {
    await createTask(account, splitText(box.value));
    finish(`${label} task`, `${label} task created in ${account.workspace.name}.`);
  } catch (error) {
    say(error.message);
  } finally {
    sending = false;
    box.readOnly = false;
    buttons.forEach((b) => { b.disabled = false; });
  }
}

$('work').addEventListener('click', () => sendTask('work', 'Work'));
$('life').addEventListener('click', () => sendTask('life', 'Life'));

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

$('clear').addEventListener('click', () => {
  finish('Not sent', '');
  box.focus();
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
    pending = null;
    show();
  });

  show();
  $('accounts').append(card);
}

$('refresh').addEventListener('click', () => {
  if (navigator.onLine) location.reload();
  else say('You are offline. Try again once you are connected.');
});

box.value = localStorage.getItem('draft') ?? '';
showRecent();
addAccount('work', 'Work');
addAccount('life', 'Life');
