import test from 'node:test';
import assert from 'node:assert/strict';
import { splitText, boldTitle, dailyNoteLink, newNoteLink, nextHalfHour, calendarLink, dueDate, dayFromNow, inboxLink } from '../links.js';

const TEXT = 'Test & check "quotes" + 100%\nSecond line #tag';

const param = (url, name) => {
  const raw = url.split(`${name}=`)[1].split('&')[0];
  assert.ok(!/[+#" ]/.test(raw));
  return decodeURIComponent(raw);
};

test('daily note bolds the title and keeps the rest exactly', () => {
  const url = dailyNoteLink(TEXT);
  assert.ok(url.startsWith('noteplan://x-callback-url/addText?noteDate=today&mode=append&openNote=no&'));
  assert.equal(param(url, 'text'), '**Test & check "quotes" + 100%**\nSecond line #tag');
  assert.equal(param(dailyNoteLink('Title\n\n  - indented'), 'text'), '**Title**\n\n  - indented');
  assert.equal(param(dailyNoteLink('\n\nOnly\n'), 'text'), '**Only**');
});

test('daily note can go to another day, and is today otherwise', () => {
  assert.equal(param(dailyNoteLink('Call', '2027-03-04'), 'noteDate'), '20270304');
  assert.equal(param(dailyNoteLink('Call', '2027-03-04'), 'text'), '**Call**');
  assert.equal(param(dailyNoteLink('Call', ''), 'noteDate'), 'today');
});

test('days from now cross months, years and clock changes', () => {
  assert.equal(dayFromNow(0, new Date(2026, 11, 31, 23, 50)), '2026-12-31');
  assert.equal(dayFromNow(3, new Date(2026, 11, 31, 23, 50)), '2027-01-03');
  assert.equal(dayFromNow(2, new Date(2027, 2, 13, 23, 50)), '2027-03-15');
});

test('bold goes after list, task and heading markers, and is never doubled', () => {
  assert.equal(boldTitle('- Call'), '- **Call**');
  assert.equal(boldTitle('* [ ] Call'), '* [ ] **Call**');
  assert.equal(boldTitle('## Call'), '## **Call**');
  assert.equal(boldTitle('#tag first'), '**#tag first**');
  assert.equal(boldTitle('**Call**'), '**Call**');
});

test('new note uses the first line as an unbolded title', () => {
  const url = newNoteLink(TEXT);
  assert.ok(url.startsWith('noteplan://x-callback-url/addNote?'));
  assert.equal(param(url, 'noteTitle'), 'Test & check "quotes" + 100%');
  assert.equal(param(url, '&text'), 'Second line #tag');
  assert.equal(param(url, 'folder'), '+');
  assert.ok(!newNoteLink('Only').includes('&text='));
});

test('first line is the title, the rest is notes', () => {
  assert.deepEqual(splitText(TEXT), { title: 'Test & check "quotes" + 100%', notes: 'Second line #tag' });
  assert.deepEqual(splitText('Only'), { title: 'Only', notes: '' });
});

test('next half hour, including past midnight', () => {
  const at = (h, m) => nextHalfHour(new Date(2026, 11, 31, h, m, 12));
  assert.deepEqual(at(9, 0), new Date(2026, 11, 31, 9, 30));
  assert.deepEqual(at(9, 30), new Date(2026, 11, 31, 10, 0));
  assert.deepEqual(at(23, 45), new Date(2027, 0, 1, 0, 0));
});

test('calendar link carries every field, across midnight', () => {
  const url = calendarLink({ title: 'A & "B" + 100%', start: new Date(2026, 11, 31, 23, 30), minutes: 60, location: 'C #1', notes: 'x\ny' });
  assert.ok(url.startsWith('shortcuts://run-shortcut?name=CaptureZ%20Event&input=text&text='));
  assert.deepEqual(JSON.parse(decodeURIComponent(url.split('&text=')[1])),
    { title: 'A & "B" + 100%', start: '2026-12-31 23:30', end: '2027-01-01 00:30', location: 'C #1', notes: 'x\ny' });
});

test('due dates use the local day, even late at night', () => {
  const late = new Date(2026, 11, 31, 23, 50);
  assert.equal(dueDate('today', '', late), '2026-12-31');
  assert.equal(dueDate('tomorrow', '', late), '2027-01-01');
  assert.equal(dueDate('pick', '2027-02-03', late), '2027-02-03');
  assert.equal(dueDate('', '2027-02-03', late), '');
});

test('each inbox link opens where that capture lands', () => {
  assert.equal(inboxLink('work', { list: '40' }), 'https://app.asana.com/0/40/list');
  assert.equal(inboxLink('life'), '');
  assert.equal(inboxLink('new'), 'noteplan://x-callback-url/openView?folder=%2B');
  assert.equal(inboxLink('event', { touch: true }), 'calshow://');
  assert.equal(inboxLink('event'), 'ical://');
});
