import { BApp } from '../src/app.js';
import { ExpressionService } from '../src/services/expression.service.js';
import { DateService } from '../src/services/date.service.js';
import { PersianCalendar } from '../src/extensions/persian-calendar/persian-calendar.js';
import { PersianCalendarService } from '../src/extensions/persian-calendar/index.js';

let pass = 0,
  fail = 0;
const ok = (n, c, e) => {
  c ? pass++ : (fail++, console.log('   ->', e));
  console.log((c ? 'PASS ' : 'FAIL ') + n)
};

const app = new BApp();
app.service('expressionService', ExpressionService);
app.service('dateService', DateService);
app.service('persianCalendar', PersianCalendarService);
const ds = app._services.dateService;
const fmtP = (d, f, o) => ds.format(d, f,
  {
    calendar: 'persian',
    ...(o ||
      {})
  });

// calendar math vs ICU, every day 1900..2100
const icu = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',
  {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  });
let bad = 0,
  total = 0,
  first = '',
  rt = 0;
for (let t = new Date(1900, 0, 1, 12); t < new Date(2100, 0, 1, 12); t.setDate(t.getDate() + 1)) {
  total++;
  const p = Object.fromEntries(icu.formatToParts(t).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  const m = PersianCalendar.fromDate(t);
  if ((m.year !== p.relatedYear && m.year !== p.year) || m.month !== p.month || m.day !== p.day) {
    if (!bad) first = t.toDateString();
    bad++
  }
  const g = PersianCalendar.toDate(m.year, m.month, m.day);
  if (g.getDate() !== t.getDate() || g.getMonth() !== t.getMonth()) rt++;
}
ok(`P1 ${total} days match ICU`, bad === 0, first + ' ' + bad);
ok('P2 round trip', rt === 0, rt);
ok('P3 known dates', fmtP(new Date(2025, 2, 21), 'YYYY/MM/DD',
  {
    locale: 'en'
  }) === '1404/01/01' && fmtP(new Date(2026, 11, 1), 'YYYY/MM/DD',
    {
      locale: 'en'
    }) === '1405/09/10' && fmtP(new Date(2025, 2, 20), 'YYYY/MM/DD',
      {
        locale: 'en'
      }) === '1403/12/30');

// names / digits / defaults
const icuMonth = new Intl.DateTimeFormat('fa-IR-u-ca-persian',
  {
    month: 'long'
  }),
  icuDay = new Intl.DateTimeFormat('fa-IR',
    {
      weekday: 'long',
      calendar: 'gregory'
    });
bad = 0;
for (let m = 0; m < 12; m++) {
  const d = new Date(2026, 2 + m, 25);
  if (fmtP(d, 'MMMM') !== icuMonth.format(d)) bad++
}
ok('P4 month names equal ICU', bad === 0);
bad = 0;
for (let i = 0; i < 7; i++) {
  const d = new Date(2026, 11, 6 + i);
  if (ds.format(d, 'dddd',
    {
      locale: 'fa'
    }) !== icuDay.format(d)) bad++
}
ok('P5 weekday names equal ICU (from Intl, not from core data)', bad === 0);
ok('P6 persian defaults: locale fa, native digits, format', fmtP(new Date(2026, 11, 1, 14, 30)) === '۱۴۰۵/۰۹/۱۰ ۱۴:۳۰', fmtP(new Date(2026, 11, 1, 14, 30)));
ok('P7 digits latn / en transliteration', fmtP(new Date(2026, 11, 1), 'D MMMM YYYY',
  {
    locale: 'en'
  }) === '10 Azar 1405' && fmtP(new Date(2026, 11, 1), 'YYYY/MM/DD',
    {
      digits: 'latn'
    }) === '1405/09/10');
ok('P8 any Intl numbering system', ds.format(new Date(2026, 11, 1), 'YYYY',
  {
    digits: 'arab'
  }) === '٢٠٢٦', ds.format(new Date(2026, 11, 1), 'YYYY',
    {
      digits: 'arab'
    }));
ok('P9 literal text and day period', ds.format(new Date(2026, 11, 1, 14, 5), '[Day 5:] h:mm A',
  {
    locale: 'en'
  }) === 'Day 5: 2:05 PM' && /ب\.ظ/.test(ds.format(new Date(2026, 11, 1, 14, 5), 'A',
    {
      locale: 'fa'
    })), ds.format(new Date(2026, 11, 1, 14, 5), 'A',
      {
        locale: 'fa'
      }));

// gregorian vs moment
// const samples = [new Date(2026, 11, 1, 14, 30, 5, 123), new Date(2026, 0, 5, 0, 7, 9), new Date(2026, 5, 30, 12, 0, 0), new Date(2026, 5, 30, 23, 59, 59), '2026-12-01', '2026-12-01 09:05', '2026-12-01T09:05:07', Date.UTC(2026, 3, 4, 5, 6, 7)];
// const formats = ['YYYY-MM-DD HH:mm', 'DD MMM YYYY', 'dddd, D MMMM YY', 'hh:mm A', 'h:m:s a', 'YYYY/M/D HH:mm:ss.SSS', 'DD [of] MMMM [at] HH:mm'];
// bad = 0;
// for (const s of samples)
//   for (const f of formats) {
//     if (ds.format(s, f) !== moment(s).format(f)) {
//       bad++;
//       console.log('   diff', s, f, ds.format(s, f), moment(s).format(f))
//     }
//   }
// ok(`G1 ${samples.length * formats.length} gregorian formats equal moment`, bad === 0);
// const chk = (v) => ds.format(v, 'YYYY-MM-DD HH:mm');
// ok('G2 Z / offset / .NET / fraction', chk('2026-12-01T10:00:00Z') === moment('2026-12-01T10:00:00Z').format('YYYY-MM-DD HH:mm') && chk('2026-12-01T10:00:00+03:30') === moment('2026-12-01T10:00:00+03:30').format('YYYY-MM-DD HH:mm') && chk('/Date(1764590400000)/') === moment('/Date(1764590400000)/').format('YYYY-MM-DD HH:mm') && chk('2026-12-01T10:00:00.1234567Z') === moment('2026-12-01T10:00:00.1234567Z').format('YYYY-MM-DD HH:mm'));
// ok('G3 invalid / empty give empty text', chk('abc') === '' && chk(null) === '' && chk('') === '' && chk(undefined) === '');

// parse in another calendar
const j = ds.parse('1405/09/10 14:30', 'persian');
ok('Q1 parse a Jalali text', j && j.getFullYear() === 2026 && j.getMonth() === 11 && j.getDate() === 1 && j.getHours() === 14 && j.getMinutes() === 30);
ok('Q2 ISO text is still Gregorian when no calendar is given', ds.parse('2026-12-01').getFullYear() === 2026);

// relative
ok('R1 relative en / fa', ds.relative(new Date(Date.now() - 5 * 60000)) === '5 minutes ago' && /۵/.test(ds.relative(new Date(Date.now() - 5 * 60000),
  {
    locale: 'fa'
  })), ds.relative(new Date(Date.now() - 5 * 60000),
    {
      locale: 'fa'
    }));

// core alone
{
  const a = new BApp();
  a.service('expressionService', ExpressionService);
  a.service('dateService', DateService);
  let msg = '';
  try {
    a._services.dateService.format(new Date(), 'YYYY',
      {
        calendar: 'persian'
      })
  }
  catch (e) {
    msg = e.message
  }
  ok('X1 unknown calendar gives a clear error', /not registered/.test(msg), msg);
  ok('X2 in an expression it degrades to empty text, not a crash', a._services.expressionService.evaluateExpression("date(v, 'YYYY', 'persian')",
    {
      v: new Date()
    }) === undefined);
  let bad2 = false;
  try {
    a._services.dateService.registerCalendar('x',
      {})
  }
  catch (e) {
    bad2 = e instanceof TypeError
  }
  ok('X3 a calendar must follow the contract', bad2);
}
console.log(`\n${pass} passed, ${fail} failed`);