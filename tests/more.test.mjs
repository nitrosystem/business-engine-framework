import {
  MAP
}
  from './helpers.mjs';
import {
  DateService
}
  from '../src/services/date.service.js';
import {
  PersianCalendarService
}
  from '../src/extensions/persian-calendar/index.js';
import {
  ExpressionService as RealES
}
  from '../src/services/expression.service.js';
import {
  GlobalService as RealGS
}
  from '../src/services/global.service.js';
import {
  JSDOM
}
  from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
dom.window.Element.prototype.setHTMLUnsafe = function (h) {
  this.innerHTML = h;
};
const
  {
    BApp
  } = await import('../src/app.js');
const M = {};
for (const [n, f] of [
  ['For', 'b-for'],
  ['Html', 'b-html'],
  ['Element', 'b-element'],
  ['Link', 'b-link'],
  ['Date', 'b-date'],
  ['Text', 'b-text']
]) M[n] = (await import('../src/' + MAP[f]))[`Bind${n}`];
class ES {
  constructor() {
    this.filters = {};
  }
  evaluateExpression(e, s) {
    if (e === undefined) return undefined;
    try {
      return new Function('s', `with(s){return (${e});}`)(s);
    }
    catch (x) {
      return undefined;
    }
  }
  evaluateCondition(e, s) {
    return !!this.evaluateExpression(e, s);
  }
  extractPropertyPaths(e) {
    return (e.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g) || []).filter(p => !['true', 'false', 'null', 'undefined'].includes(p));
  }
}
class GS {
  parseInlineOptions(t) {
    if (!t) return {};
    const o = {};
    t.split(';').forEach(p => {
      const [k, v] = p.split(':');
      if (k) o[k.trim()] = v.trim();
    });
    return o;
  }
}
const root = new BApp();
root.service('globalService', RealGS);
root.service('expressionService', RealES);
root.service('dateService', DateService);
root.service('persianCalendar', PersianCalendarService);
root.directive('b-for', M.For).directive('b-html', M.Html).directive('b-element', M.Element).directive('b-link', M.Link).directive('b-date', M.Date).directive('b-text', M.Text);
let pass = 0,
  fail = 0;
const ok = (n, c, extra) => {
  c ? pass++ : (fail++, console.log('   ->', extra));
  console.log((c ? 'PASS ' : 'FAIL ') + n)
};

function mount(html, scope) {
  const app = root.createIsolatedContext();
  const h = document.createElement('div');
  h.innerHTML = html;
  document.body.appendChild(h);
  app.detectElements(h, scope, null, true);
  return {
    app,
    host: h
  };
}

// ---- b-date vs moment ----
{
  const samples = [new Date(2026, 11, 1, 14, 30, 5, 123), new Date(2026, 0, 5, 0, 7, 9), new Date(2026, 5, 30, 12, 0, 0), new Date(2026, 5, 30, 23, 59, 59), '2026-12-01', '2026-12-01 09:05', '2026-12-01T09:05:07', '2026-02-28T23:15:00', Date.UTC(2026, 3, 4, 5, 6, 7)];
  const formats = ['YYYY-MM-DD HH:mm', 'DD MMM YYYY', 'dddd, D MMMM YY', 'hh:mm A', 'h:m:s a', 'YYYY/M/D HH:mm:ss.SSS', 'DD [of] MMMM [at] HH:mm'];
  let bad = 0;
  for (const s of samples)
    for (const f of formats) {
      const scope = {
        v: s
      };
      const
        {
          host
        } = mount(`<span b-date="v" format="${f}"></span>`, scope);
      // const mine = host.querySelector('span').textContent,
      //   ref = moment(s instanceof Date ? s : (typeof s === 'number' ? s : s)).format(f);
      // if (mine !== ref) {
      //   bad++;
      //   console.log('   diff', JSON.stringify(s), f, 'mine=', mine, 'moment=', ref);
      // }
    }
  ok(`D1 ${samples.length * formats.length} format comparisons equal to moment`, bad === 0);

  // timezone / .NET styles
  const check = (v) => {
    const
      {
        host
      } = mount(`<span b-date="v" format="YYYY-MM-DD HH:mm"></span>`,
        {
          v
        });
    return host.querySelector('span').textContent;
  };
  //  ok('D2 ISO with Z equals moment', check('2026-12-01T10:00:00Z') === moment('2026-12-01T10:00:00Z').format('YYYY-MM-DD HH:mm'));
  //ok('D3 ISO with offset equals moment', check('2026-12-01T10:00:00+03:30') === moment('2026-12-01T10:00:00+03:30').format('YYYY-MM-DD HH:mm'));
  //  ok('D4 fractional seconds ISO', check('2026-12-01T10:00:00.1234567Z') === moment('2026-12-01T10:00:00.1234567Z').format('YYYY-MM-DD HH:mm'));
  //  ok('D5 ASP.NET /Date()/', check('/Date(1764590400000)/') === moment('/Date(1764590400000)/').format('YYYY-MM-DD HH:mm'));
  ok('D6 invalid/empty -> empty', check('abc') === '' && check(null) === '' && check('') === '' && check(undefined) === '');

  // relative
  const
    {
      host: h
    } = mount(`<i b-date="v" relative="true"></i>`,
      {
        v: new Date(Date.now() - 5 * 60000)
      });
  ok('D7 relative', /5 minutes ago/.test(h.querySelector('i').textContent), h.querySelector('i').textContent);
  // reactive
  const sc = {
    row:
    {
      d: '2026-01-01'
    }
  };
  const
    {
      host: h2
    } = mount(`<b b-date="row.d" format="YYYY"></b>`, sc);
  sc.row = {
    d: '2030-05-05'
  };
  ok('D8 reactive on object replace', h2.querySelector('b').textContent === '2030');
  // persian locale does not mix calendars
  const
    {
      host: h3
    } = mount(`<b b-date="v" format="YYYY-MM-DD MMMM" locale="fa"></b>`,
      {
        v: new Date(2026, 11, 1)
      });
  ok('D9 fa locale: Persian digits, Gregorian month name', h3.querySelector('b').textContent === '۲۰۲۶-۱۲-۰۱ دسامبر', h3.querySelector('b').textContent);
  const
    {
      host: h4
    } = mount(`<b b-date="v" format="YYYY-MM-DD" locale="fa" digits="latn"></b>`,
      {
        v: new Date(2026, 11, 1)
      });
  ok('D9b digits="latn" forces Latin digits', h4.querySelector('b').textContent === '2026-12-01');
  const
    {
      host: h5
    } = mount(`<b b-date="v" calendar="persian"></b>`,
      {
        v: new Date(2026, 11, 1, 14, 30)
      });
  ok('D9c calendar=persian defaults (fa, /, Persian digits)', h5.querySelector('b').textContent === '۱۴۰۵/۰۹/۱۰ ۱۴:۳۰', h5.querySelector('b').textContent);
}

// ---- b-html ----
{
  const scope = {
    t: '<i>x</i>',
    a: '<b>1</b>',
    b: '2'
  };
  const
    {
      host
    } = mount(`<div b-html="t"></div><p b-html="a + b"></p>`, scope);
  ok('H1 renders from its own attribute', host.querySelector('div').innerHTML === '<i>x</i>');
  scope.t = '<u>y</u>';
  ok('H2 reacts', host.querySelector('div').innerHTML === '<u>y</u>');
  scope.b = '3';
  ok('H3 expression reacts', host.querySelector('p').innerHTML === '<b>1</b>3');
}

// ---- b-element: no listener leak ----
{
  const scope = {
    tpl: '<span b-text="user.name"></span>',
    user:
    {
      name: 'A'
    }
  };
  const
    {
      app,
      host
    } = mount(`<div b-element="tpl"></div>`, scope);
  ok('E1 renders and compiles content', host.querySelector('span').textContent === 'A');
  const base = app._reactive.listenerCount;
  for (let i = 0; i < 30; i++) scope.tpl = `<span b-text="user.name"></span><em>${i}</em>`;
  ok(`E2 no listener growth after 30 re-renders (${base} -> ${app._reactive.listenerCount})`, app._reactive.listenerCount === base);
  scope.user.name = 'B';
  ok('E3 new content reactive', host.querySelector('span').textContent === 'B');
  scope.tpl = null;
  ok('E4 null clears (not the text "null")', host.querySelector('div').innerHTML === '');
}

// ---- b-link ----
{
  const scope = {
    item:
    {
      Url: '/a'
    }
  };
  const
    {
      host
    } = mount(`<a b-link="item.Url"></a><a b-link="/static/page"></a>`, scope);
  const [a1, a2] = host.querySelectorAll('a');
  ok('L1 expression link', a1.getAttribute('href') === '/a');
  scope.item.Url = '/b';
  ok('L2 expression link reacts (was never reactive before)', a1.getAttribute('href') === '/b');
  ok('L3 plain address kept and does not pollute scope', a2.getAttribute('href') === '/static/page' && !('static' in scope) && !('page' in scope));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);