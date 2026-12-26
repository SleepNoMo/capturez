import { splitText, dailyNoteLink, newNoteLink, calendarLink, localStamp } from './links.js?v=3';
import { parseEvent } from './parse-event.js?v=3';
import { getWorkspaces, createTask } from './asana.js?v=3';

const TEST_TEXT = 'Test & check "quotes" + 100%\nSecond line #tag';
const $ = (id) => document.getElementById(id);
const box = $('text');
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
    box.value = '';
    say(`${label} task created in ${account.workspace.name}.`);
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
  say('Handed to NotePlan. Check the end of today\u2019s note.');
  open(dailyNoteLink(box.value));
});

$('new').addEventListener('click', () => {
  if (!hasText()) return;
  say('Handed to NotePlan. Look in your + folder.');
  open(newNoteLink(box.value));
});

// Event: read the text, show what was found, then hand it over.

const form = $('event-form');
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
  form.hidden = true;
  say('Handed to Apple Calendar. Check that the event is there.');
});

$('event-cancel').addEventListener('click', () => { form.hidden = true; });

$('reset').addEventListener('click', () => { box.value = TEST_TEXT; form.hidden = true; say(''); });

// Settings

function addAccount(id, label) {
  const form = $('account').content.cloneNode(true).querySelector('form');
  const [state, input, choice, save, remove] =
    ['.state', 'input', 'select', '.save', '.remove'].map((s) => form.querySelector(s));
  let pending = null; // a token waiting for a workspace choice
  form.querySelector('h2').textContent = label;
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

  function finish(token, workspace) {
    store(id, { token, workspace });
    pending = null;
    input.value = '';
    show();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) {
      finish(pending.token, pending.workspaces[choice.selectedIndex]);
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
        finish(token, workspaces[0]);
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
  $('accounts').append(form);
}

box.value = TEST_TEXT;
addAccount('work', 'Work');
addAccount('life', 'Life');
