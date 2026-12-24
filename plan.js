// Dates, visible tasks, deadlines and saved progress. No screens here, so tests can run it alone.
export const VISAS = ['perm', 'region', 'work', 'other'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (iso) => new Date(`${iso}T12:00:00Z`);
export const isDate = (v) => typeof v === 'string' && ISO.test(v) && !isNaN(day(v)) && day(v).toISOString().slice(0, 10) === v;
export const addDays = (iso, n) => { const d = day(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// 30 November + 3 months is the last day of February, not 2 March.
export const addMonths = (iso, n) => {
  const d = day(iso), date = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(date, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 864e5);
export const localToday = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export const empty = () => ({ name: '', arrival: null, visa: null, kids: null, setup: false, items: {}, notes: {} });

// Accepts this app's file and the old app's { name, arrival, items: { id: 'done' }, notes }.
export function clean(raw, ids) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (!raw.items && !raw.notes && !('arrival' in raw))) return null;
  const s = empty();
  if (typeof raw.name === 'string') s.name = raw.name.trim().slice(0, 30);
  if (isDate(raw.arrival)) s.arrival = raw.arrival;
  if (VISAS.includes(raw.visa)) s.visa = raw.visa;
  if (typeof raw.kids === 'boolean') s.kids = raw.kids;
  s.setup = raw.setup === true && s.visa !== null && s.kids !== null;
  for (const id of ids) {
    const item = raw.items?.[id], state = typeof item === 'string' ? item : item?.s, note = raw.notes?.[id];
    if (state === 'done' || state === 'doing') s.items[id] = { s: state, d: isDate(item?.d) ? item.d : null };
    if (typeof note === 'string' && note) s.notes[id] = note.slice(0, 5000);
  }
  return s;
}

// With an unknown visa every version is shown, so nothing is missed.
export const visible = (tasks, s) => tasks.filter((t) =>
  (!t.only || !s.visa || s.visa === 'other' || t.only.includes(s.visa)) && (!t.kids || s.kids !== false));
export const isDone = (s, id) => s.items[id]?.s === 'done';

export function phaseByDate(phases, arrival, today) {
  if (!arrival) return 0;
  const n = daysBetween(arrival, today);
  const i = phases.findIndex((p) => n <= p.to);
  return i < 0 ? phases.length - 1 : i;
}
// The phase to work on now: by date, moved on when that phase is finished.
export function currentPhase(phases, tasks, s, today) {
  const open = (i) => visible(tasks, s).some((t) => t.phase === i + 1 && !isDone(s, t.id));
  const at = phaseByDate(phases, s.arrival, today);
  for (let i = at; i < phases.length; i++) if (open(i)) return i;
  for (let i = 0; i < at; i++) if (open(i)) return i;
  return at;
}

// Dated deadlines that still matter, soonest first.
export function deadlines(s, today) {
  const list = [], perm = !s.visa || ['perm', 'other'].includes(s.visa), medicare = s.visa !== 'work';
  const doneOn = (id) => (isDone(s, id) ? s.items[id].d : null);
  const add = (id, date, label, small) => { if (date && !isDone(s, id)) list.push({ id, date, label, small, late: date < today }); };
  if (s.arrival && today <= s.arrival) add('prep-bank-au', addDays(s.arrival, -14), 'Отвори австралийска сметка', 'Най-рано на тази дата');
  const opened = doneOn('prep-bank-au');
  add('arr-bank-verify', opened && addDays(opened, 20), 'Потвърди сметката си в клон', 'Срокът на CommBank');
  const tfn = doneOn('arr-tfn');
  add('w4-tfn-received', tfn && addDays(tfn, 28), 'Писмото с TFN трябва да е дошло', 'Ако го няма, обади се на ATO');
  const med = medicare ? doneOn('w1-medicare') : null;
  add('w4-medicare-card', med && addDays(med, 28), 'Medicare картата трябва да е дошла', 'Ако я няма, провери адреса си');
  if (perm && s.arrival) add('w23-license', addMonths(s.arrival, 3), 'Прехвърли книжката си', 'С постоянна виза');
  add('w4-private-health', med && addMonths(med, 12), 'Болнична застраховка без надбавка', 'Ако вече си на 31. Провери точната дата');
  // "Earliest" is not a deadline, so it is never late.
  for (const x of list) if (x.id === 'prep-bank-au') x.late = false;
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

const fold = (line) => { // calendar lines may hold 75 bytes
  const out = []; let cur = '', size = 0;
  for (const ch of line) { const n = new TextEncoder().encode(ch).length; if (size + n > 73) { out.push(cur); cur = ' '; size = 1; } cur += ch; size += n; }
  return [...out, cur].join('\r\n');
};
export function calendar(phases, s, today, stamp) {
  const text = (t) => t.replace(/([\\;,])/g, '\\$1');
  const rows = [...(s.arrival ? phases.map((p, i) => ({ id: `faza-${i + 1}`, date: addDays(s.arrival, p.from), label: `Фаза ${i + 1}: ${p.title}` })) : []), ...deadlines(s, today)].filter((x) => x.date >= today);
  const plain = (d) => d.replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Emigrirai v Avstralia//Startov paket//BG', 'CALSCALE:GREGORIAN',
    ...rows.flatMap((x) => ['BEGIN:VEVENT', `UID:${x.id}@startov-paket`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${plain(x.date)}`, `DTEND;VALUE=DATE:${plain(addDays(x.date, 1))}`, `SUMMARY:${text(x.label)}`, ...(x.small ? [`DESCRIPTION:${text(x.small)}`] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT']),
    'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
