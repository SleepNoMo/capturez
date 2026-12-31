// Reads name, date, time, length and location out of plain text. Everything it
// guesses is shown in a form before it goes to the calendar.
import { splitText, nextHalfHour } from './links.js?v=12';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = '(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)';
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const MERIDIEM = '(?:\\s*([ap])\\.?m\\b\\.?)';
const CLOCK = `(?:(\\d{1,2})(?::([0-5]\\d))?${MERIDIEM}?|(noon|midnight))`;
const GAP = '\0'; // marks where something was taken out

const midnight = (d, plusDays = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays);

function realDate(year, month, day) {
  const d = new Date(year, month, day);
  return d.getMonth() === month && d.getDate() === day ? d : null;
}

function upcoming(year, month, day, now) {
  if (year) return realDate(year, month, day);
  const d = realDate(now.getFullYear(), month, day);
  return d && d >= midnight(now) ? d : realDate(now.getFullYear() + 1, month, day);
}

function scan(line, now) {
  let rest = line;
  // Removes the first match that `read` accepts, and returns what it read.
  const take = (pattern, read) => {
    for (const m of rest.matchAll(new RegExp(pattern, 'gi'))) {
      const value = read(m);
      if (value !== null && value !== undefined) {
        rest = rest.slice(0, m.index) + GAP + rest.slice(m.index + m[0].length);
        return value;
      }
    }
    return undefined;
  };
  const first = (...tries) => {
    for (const [pattern, read] of tries) {
      const value = take(pattern, read);
      if (value !== undefined) return value;
    }
    return undefined;
  };

  const minutes = first(
    ['\\bfor\\s+half\\s+an\\s+hour\\b', () => 30],
    ['\\bfor\\s+an?\\s+hour\\s+and\\s+a\\s+half\\b', () => 90],
    ['\\bfor\\s+(an?|one|two|three|four|\\d+(?:\\.\\d+)?)\\s*(?:hours?|hrs?|h)\\b(?:\\s*(?:and\\s+)?(\\d+)\\s*(?:minutes?|mins?|m)\\b)?', (m) => {
      const hours = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 }[m[1].toLowerCase()] ?? Number(m[1]);
      return Math.round(hours * 60) + Number(m[2] ?? 0) || null;
    }],
    ['\\bfor\\s+(\\d+)\\s*(?:minutes?|mins?|m)\\b', (m) => Number(m[1]) || null],
  );

  // "tomorrow night", "Friday morning": keep the day, remember the part of day.
  let part;
  rest = rest.replace(new RegExp(`\\b(this|today|tomorrow|${DAY})\\s+(morning|afternoon|evening|night)\\b`, 'i'), (all, day, p) => {
    part = p.toLowerCase();
    return day.toLowerCase() === 'this' ? 'today' : day;
  });
  if (/\btonight\b/i.test(rest)) part = 'night';

  const lead = '(?:\\bon\\s+)?';
  const weekday = `(?:\\b${DAY},?\\s+)?(?:the\\s+)?`;
  let sameWeekday = false;
  const date = first(
    [`${lead}${weekday}\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d\\d)\\b)?`,
      (m) => upcoming(Number(m[3]), MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), Number(m[2]), now)],
    [`${lead}${weekday}\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+(20\\d\\d)\\b)?`,
      (m) => upcoming(Number(m[3]), MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), Number(m[1]), now)],
    [`${lead}${weekday}(?<![\\d/])(\\d{1,2})/(\\d{1,2})(?:/(20\\d\\d|\\d\\d))?(?![\\d/])`,
      (m) => upcoming(m[3] ? Number(m[3].slice(-2)) + 2000 : 0, Number(m[1]) - 1, Number(m[2]), now)],
    ['\\b(?:the\\s+)?day\\s+after\\s+tomorrow\\b', () => midnight(now, 2)],
    ['\\b(today|tonight|tomorrow)\\b', (m) => midnight(now, m[1].toLowerCase() === 'tomorrow' ? 1 : 0)],
    ['\\bin\\s+(a|one|two|three|\\d+)\\s+(day|week)s?\\b', (m) => {
      const n = { a: 1, one: 1, two: 2, three: 3 }[m[1].toLowerCase()] ?? Number(m[1]);
      return midnight(now, n * (m[2].toLowerCase() === 'week' ? 7 : 1));
    }],
    [`${lead}(?:\\b(this|next)\\s+)?\\b(${DAY})\\b`, (m) => {
      const target = DAYS.indexOf(m[2].toLowerCase());
      if (m[1]?.toLowerCase() === 'next') return midnight(now, 7 - now.getDay() + target);
      sameWeekday = target === now.getDay();
      return midnight(now, (target - now.getDay() + 7) % 7);
    }],
    ['\\bon\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)\\b', (m) => {
      const day = Number(m[1]);
      for (let i = day >= now.getDate() ? 0 : 1; i < 13; i++) {
        const base = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const d = realDate(base.getFullYear(), base.getMonth(), day);
        if (d) return d;
      }
      return null;
    }],
  );

  // Minutes after midnight. With no am/pm: 1 to 7 is afternoon, 8 to 11 is morning.
  const clock = (h, min, ap, word, hint) => {
    if (word) return word.toLowerCase() === 'noon' ? 720 : 1440;
    let hour = Number(h);
    const half = (ap ?? hint)?.toLowerCase();
    if (hour > 23 || (ap && (hour < 1 || hour > 12))) return null;
    if (hour <= 12 && hour > 0) {
      if (half) hour = (hour % 12) + (half === 'p' ? 12 : 0);
      else if (hour <= 7) hour += 12;
    }
    return hour * 60 + Number(min ?? 0);
  };
  const hint = part && (part === 'morning' ? 'a' : 'p');
  const time = first(
    [`(\\bfrom\\s+|\\bat\\s+)?(?<![\\d:/$.-])\\b${CLOCK}\\s*(?:-|\u2013|\\bto\\b|\\buntil\\b|\\btill?\\b)\\s*${CLOCK}(?![\\d:/%])`, (m) => {
      const [, from, h1, m1, a1, w1, h2, m2, a2, w2] = m;
      if (!from && !m1 && !a1 && !w1 && !m2 && !a2 && !w2) return null;
      const end = clock(h2, m2, a2, w2, a1 ?? hint);
      let start = clock(h1, m1, a1, w1, a2 ?? hint);
      if (start === null || end === null) return null;
      if (!a1 && !w1 && a2 && start >= end && start >= 720) start -= 720; // 11-1pm
      let length = end - start;
      if (length <= 0 && !a2 && !w2) length += 720; // 11am-1
      if (length <= 0) length += 1440; // past midnight
      return { start, length };
    }],
    [`(?:(?:\\bat|@)\\s*)?(?<![\\d:/$.-])\\b${CLOCK}(?![\\d:/%])`, (m) => {
      if (!m[2] && !m[3] && !m[4]) return null; // a bare number is not a time
      const start = clock(m[1], m[2], m[3], m[4], hint);
      return start === null ? null : { start };
    }],
    [`(?:\\bat|@)\\s*(\\d{1,2})(?:\\s*o['\u2019]?clock\\b|(?=\\s*(?:[,.]|${GAP}|$)|\\s+(?:with|in|at|on|about)\\b))`, (m) => {
      const hour = Number(m[1]);
      return hour >= 1 && hour <= 12 ? { start: clock(m[1], undefined, undefined, undefined, hint) } : null;
    }],
  ) ?? (part && { start: { morning: 540, afternoon: 780, evening: 1080, night: 1140 }[part] });

  const until = `([^${GAP}]+?)(?=\\s+(?:with|about|to\\s+discuss|regarding)\\b|\\s*(?:${GAP}|$))`;
  const clean = (m) => m[1].replace(/^[\s,]+|[\s,.;]+$/g, '') || null;
  const location = first(
    [`(?:\\b(?:location|where):)\\s*${until}`, clean],
    [`(?:(?<!\\blook(?:ing)?\\s)\\bat\\s+|(?<!\\S)@\\s*)${until}`, clean],
    ['\\b(?:on|via)\\s+(zoom|(?:microsoft\\s+)?teams|google\\s+meet|facetime)\\b', clean],
    [`\\bin\\s+((?:the\\s+)?[^${GAP}]*?\\b(?:room|office|hall|lobby|studio|theat(?:er|re))\\b(?:\\s+(?:\\d+|[A-Z]\\b))?)`, clean],
  );

  const title = rest.replaceAll(GAP, ' ')
    .replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1')
    .replace(/^[\s,.;:\u2013-]+|[\s,;:\u2013-]+$/g, '')
    .replace(/(?:\s+(?:on|at|from|for|in))+$/i, '');
  return { title, date, time, minutes, location, sameWeekday };
}

export function parseEvent(text, now = new Date()) {
  const { title, notes } = splitText(text);
  const found = scan(title, now);
  for (const line of notes.split('\n')) {
    if (found.date && found.time && found.location) break;
    const more = scan(line, now);
    if (!found.date && more.date) { found.date = more.date; found.sameWeekday = more.sameWeekday; }
    found.time ??= more.time;
    found.minutes ??= more.minutes;
    if (/^\s*(?:location:|where:|at\s|@)/i.test(line)) found.location ??= more.location;
  }

  const { date, time } = found;
  let start;
  if (!date && !time) {
    start = nextHalfHour(now);
  } else {
    start = midnight(date ?? now);
    start.setMinutes(time?.start ?? 540); // a date with no time starts at 9 AM
    if (!date && start <= now) start.setDate(start.getDate() + 1);
    if (found.sameWeekday && start <= now) start.setDate(start.getDate() + 7);
  }
  return {
    title: found.title || title || 'New event',
    start,
    minutes: time?.length ?? found.minutes ?? 30,
    location: found.location ?? '',
    notes,
  };
}
