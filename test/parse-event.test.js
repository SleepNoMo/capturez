import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEvent } from '../parse-event.js';
import { localStamp } from '../links.js';

const NOW = new Date(2026, 11, 26, 14, 10); // Saturday
// text, name, start, minutes, location
const CASES = [
  ["Lunch with Sam tomorrow at noon at Andolini's for 90 minutes", 'Lunch with Sam', '2026-12-27 12:00', 90, "Andolini's"],
  ['Budget review Tuesday 3-4:30pm in Conference Room B', 'Budget review', '2026-12-29 15:00', 90, 'Conference Room B'],
  ['Dentist January 5th at 9:15 am', 'Dentist', '2027-01-05 09:15', 30, ''],
  ['Dinner at Juniper with Pat on Friday at 7', 'Dinner with Pat', '2027-01-01 19:00', 30, 'Juniper'],
  ['Call on Zoom Monday at 10', 'Call', '2026-12-28 10:00', 30, 'Zoom'],
  ['Rehearsal 1/8 from 6 to 9 at 100 Main St, Tulsa', 'Rehearsal', '2027-01-08 18:00', 180, '100 Main St, Tulsa'],
  ['Pick up cake 5pm', 'Pick up cake', '2026-12-26 17:00', 30, ''],
  ['Coffee 9am', 'Coffee', '2026-12-27 09:00', 30, ''],
  ['Party tomorrow night 10pm-1am', 'Party', '2026-12-27 22:00', 180, ''],
  ['Workshop 11-1pm on Wednesday', 'Workshop', '2026-12-30 11:00', 120, ''],
  ['Shift 11am-1 Monday', 'Shift', '2026-12-28 11:00', 120, ''],
  ['Movie tonight', 'Movie', '2026-12-26 19:00', 30, ''],
  ['Brunch tomorrow morning at 11 with Lee', 'Brunch with Lee', '2026-12-27 11:00', 30, ''],
  ['Planning next Tuesday 2:30 p.m. for an hour and a half', 'Planning', '2026-12-29 14:30', 90, ''],
  ['Tuesday, December 29, 2026 at 15:00 Site visit', 'Site visit', '2026-12-29 15:00', 30, ''],
  ['Gym Saturday 8am', 'Gym', '2027-01-02 08:00', 30, ''],
  ['Submit form in 2 weeks', 'Submit form', '2027-01-09 09:00', 30, ''],
  ['Standup in 3 days at 8:30', 'Standup', '2026-12-29 08:30', 30, ''],
  ['Look at 3 proposals', 'Look at 3 proposals', '2026-12-26 14:30', 30, ''],
  ['Review 2027 plan, 10% cut', 'Review 2027 plan, 10% cut', '2026-12-26 14:30', 30, ''],
  ['Pay rent 2/30', 'Pay rent 2/30', '2026-12-26 14:30', 30, ''],
];
for (const [text, title, start, minutes, location] of CASES) {
  test(text, () => {
    const e = parseEvent(text, NOW);
    assert.deepEqual([e.title, localStamp(e.start), e.minutes, e.location], [title, start, minutes, location]);
  });
}

test('details can sit on later lines, and the notes stay whole', () => {
  const e = parseEvent('Board meeting\nTuesday at 4pm\nLocation: Main office\nBring slides', NOW);
  assert.deepEqual([e.title, localStamp(e.start), e.location, e.notes],
    ['Board meeting', '2026-12-29 16:00', 'Main office', 'Tuesday at 4pm\nLocation: Main office\nBring slides']);
});
