import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
globalThis.Element = dom.window.Element; globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
dom.window.Element.prototype.setHTMLUnsafe = function (h) { this.innerHTML = h; };
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
const { createBApp } = await import('../src/index.js');
const cases = {
  'b-text': `<span b-text="u.name"></span>`,
  'b-html': `<span b-html="u.name"></span>`,
  'b-model': `<input b-model="u.name">`,
  'b-element': `<div b-element="u.name"></div>`,
  'b-date': `<span b-date="d" format="YYYY"></span>`,
  'b-link': `<a b-link="u.name"></a>`,
  'b-class': `<i b-class="{'on': flag}"></i>`,
  'b-style': `<i b-style="{'width': w + 'px'}"></i>`,
  'b-show': `<i b-show="flag"></i>`,
  'b-hide': `<i b-hide="flag"></i>`,
  'b-disabled': `<i b-disabled="flag"></i>`,
  'b-readonly': `<i b-readonly="flag"></i>`,
  'b-maxlength': `<input b-maxlength="w">`,
  'b-if (true)': `<i b-if="flag"></i>`,
  'b-if (false)': `<i b-if="!flag"></i>`,
  'b-for': `<ul><li b-for="x in list">{{ x }}</li></ul>`,
  'b-for track': `<ul><li b-for="x in list track by x">x</li></ul>`,
  'b-click': `<button b-click="go()"></button>`,
  'b-change': `<input b-change="go()">`,
  '{{ text }}': `<p>{{ u.name }}</p>`,
  '{{ attr }}': `<p title="{{ u.name }}"></p>`,
};
// Max number of evaluations allowed while mounting one element (expression + condition calls together).
// b-for (classic) also evaluates the {{ }} of every row: 1 for the list + 1 per row.
const MAX = { 'b-for': 3 };

let pass = 0, fail = 0;
const ok = (n, c, extra) => { c ? pass++ : (fail++, console.log('   ->', extra)); console.log((c ? 'PASS ' : 'FAIL ') + n); };

for (const [name, html] of Object.entries(cases)) {
  const app = createBApp(); const es = app._services.expressionService;
  let calls = 0; const e0 = es.evaluateExpression.bind(es), c0 = es.evaluateCondition.bind(es);
  es.evaluateExpression = (...a) => (calls++, e0(...a)); es.evaluateCondition = (...a) => (calls++, c0(...a));
  const scope = { u: { name: '/x' }, flag: true, w: 5, d: '2026-01-01', list: [1, 2], go() {} };
  const h = document.createElement('div'); h.innerHTML = html; document.body.appendChild(h);
  app.mount(h, scope);
  const max = MAX[name] ?? 1;
  ok(`${name} evaluates at most ${max} time(s) while mounting`, calls <= max, `${calls} calls`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
