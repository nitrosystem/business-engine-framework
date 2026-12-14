import { ExpressionService as RealES } from '../src/services/expression.service.js';
import { GlobalService as RealGS } from '../src/services/global.service.js';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
const { BApp } = await import('../src/app.js');
const { BindFor } = await import('../src/directives/list/b-for.directive.js');
const { BindModel } = await import('../src/directives/data/b-model.directive.js');
class ES {
  constructor() { this.filters = {}; }
  evaluateExpression(e, s) { return new Function('s', `with(s){return (${e});}`)(s); }
  evaluateCondition(e, s) { return !!this.evaluateExpression(e, s); }
  extractPropertyPaths(e) { return (e.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g) || []); }
}
const root = new BApp(); root.service('expressionService', RealES);
root.directive('b-for', BindFor).directive('b-model', BindModel);
let pass = 0, fail = 0; const ok = (n, c, e) => { c ? pass++ : (fail++, console.log('   ->', e)); console.log((c ? 'PASS ' : 'FAIL ') + n) };
const type = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input')); };

const scope = {
  name: 'root', draft: '', items: [
    { Id: 1, name: 'A', items: [{ Id: 11, name: 'A1' }, { Id: 12, name: 'A2' }] },
    { Id: 2, name: 'B', items: [{ Id: 21, name: 'B1' }] }]
};
const app = root.createIsolatedContext();
const h = document.createElement('div');
h.innerHTML = `
<input class="top" type="text" b-model="name"/>
<div class="outer" b-for="item in items track by item.Id">
  <input class="o" type="text" b-model="item.name"/>
  <input class="d" type="text" b-model="draft"/>
  <div class="inner" b-for="item in item.items track by item.Id">
    <input class="i" type="text" b-model="item.name"/>
  </div>
</div>`;
document.body.appendChild(h);
app.detectElements(h, scope, null, true);
const $$ = (s, r = h) => [...r.querySelectorAll(s)];
const vals = (s) => $$(s).map(i => i.value).join();

ok('1 initial values (outer + inner)', vals('.o') === 'A,B' && vals('.i') === 'A1,A2,B1', vals('.o') + ' | ' + vals('.i'));

type($$('.top')[0], 'T'); ok('2 top-level model', scope.name === 'T');

type($$('.o')[1], 'B!'); ok('3 outer row 2 writes only its own item', scope.items[1].name === 'B!' && scope.items[0].name === 'A');

type($$('.i')[1], 'A2!'); ok('4 inner input writes the INNER item (not the outer one)', scope.items[0].items[1].name === 'A2!' && scope.items[0].name === 'A');

type($$('.i')[2], 'B1!'); ok('5 inner of second outer row', scope.items[1].items[0].name === 'B1!' && scope.items[1].name === 'B!');

scope.items[0].items[0].name = 'X'; ok('6 model -> view (inner)', $$('.i')[0].value === 'X');
scope.items[1].name = 'Y'; ok('7 model -> view (outer)', $$('.o')[1].value === 'Y');

// reload from server: same keys, brand new objects
const oldInner = scope.items[0].items[0];
scope.items = [{ Id: 1, name: 'A-new', items: [{ Id: 11, name: 'A1-new' }, { Id: 12, name: 'A2-new' }] }, { Id: 2, name: 'B-new', items: [{ Id: 21, name: 'B1-new' }] }];
ok('8 reload (same Ids, new objects): inputs show new data', vals('.o') === 'A-new,B-new' && vals('.i') === 'A1-new,A2-new,B1-new', vals('.o') + ' | ' + vals('.i'));
type($$('.i')[0], 'typed'); ok('9 after reload typing writes into the NEW object', scope.items[0].items[0].name === 'typed' && oldInner.name === 'X');

// variable that exists only on the root scope, used inside rows
type($$('.d')[0], 'shared'); ok('10 root variable used in rows is shared by all rows (not copied per row)', scope.draft === 'shared' && $$('.d')[1].value === 'shared' && !Object.prototype.hasOwnProperty.call(scope.items, 'draft'));

scope.items.push({ Id: 3, name: 'C', items: [] }); ok('11 push adds a row with working model', vals('.o') === 'A-new,B-new,C');
console.log(`\n${pass} passed, ${fail} failed`);
