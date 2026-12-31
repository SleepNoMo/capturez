// Builds the links that hand text to NotePlan and Apple Calendar.

export function splitText(text) {
  const [title, ...rest] = text.replace(/\r\n?/g, '\n').trim().split('\n');
  return { title: title.trim(), notes: rest.join('\n').trimEnd() };
}

// Bolds the title, keeping any leading list, task, quote or heading marker outside the bold.
export function boldTitle(title) {
  const [, marker, words] = title.match(/^((?:(?:#{1,6}|[-*+>]|\d+[.)])\s+(?:\[.\]\s+)?)*)(.*)$/);
  return !words || words.includes('**') ? title : `${marker}**${words}**`;
}

// The date is YYYY-MM-DD, or left out for today. NotePlan wants it without dashes.
export function dailyNoteLink(text, date = '') {
  const { title, notes } = splitText(text);
  const body = notes ? `${boldTitle(title)}\n${notes}` : boldTitle(title);
  return `noteplan://x-callback-url/addText?noteDate=${date.replaceAll('-', '') || 'today'}` +
    `&mode=append&openNote=no&text=${encodeURIComponent(body)}`;
}

export function newNoteLink(text) {
  const { title, notes } = splitText(text);
  return `noteplan://x-callback-url/addNote?noteTitle=${encodeURIComponent(title)}` +
    (notes ? `&text=${encodeURIComponent(notes)}` : '') + '&folder=%2B&openNote=no'; // the "+" inbox folder
}

// Where each kind of capture lands. Asana's My Tasks has its own id per account.
export function inboxLink(kind, { list, touch } = {}) {
  if (kind === 'daily') return 'noteplan://x-callback-url/openNote?noteDate=today';
  if (kind === 'new') return 'noteplan://x-callback-url/openView?folder=%2B';
  if (kind === 'event') return touch ? 'calshow://' : 'ical://';
  return list ? `https://app.asana.com/0/${list}/list` : '';
}

export function nextHalfHour(now) {
  const start = new Date(now);
  start.setMinutes(start.getMinutes() < 30 ? 30 : 60, 0, 0);
  return start;
}

export function localStamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// The day a number of days from now, as YYYY-MM-DD in the phone's own time zone.
export function dayFromNow(days, now) {
  return localStamp(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)).slice(0, 10);
}

// Due date as YYYY-MM-DD in the phone's own time zone, or '' for none.
export function dueDate(choice, picked, now) {
  if (choice === 'pick') return picked;
  if (choice !== 'today' && choice !== 'tomorrow') return '';
  return dayFromNow(choice === 'tomorrow' ? 1 : 0, now);
}

// Runs the "EZGrab Reminder" shortcut, which adds an alert to Apple Reminders.
// A reminder has no location field there, so the place goes at the top of its notes.
export function reminderLink({ title, start, location, notes }) {
  const place = location && !notes.includes(location) ? `Location: ${location}` : '';
  const reminder = { title, at: localStamp(start), notes: [place, notes].filter(Boolean).join('\n') };
  return 'shortcuts://run-shortcut?name=EZGrab%20Reminder&input=text&text=' +
    encodeURIComponent(JSON.stringify(reminder));
}

// Runs the "CaptureZ Event" shortcut, which adds the event to Apple Calendar.
export function calendarLink({ title, start, minutes, location, notes }) {
  const end = new Date(start.getTime() + minutes * 60000);
  const event = { title, start: localStamp(start), end: localStamp(end), location, notes };
  return 'shortcuts://run-shortcut?name=CaptureZ%20Event&input=text&text=' +
    encodeURIComponent(JSON.stringify(event));
}
