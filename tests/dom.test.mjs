import { ExpressionService as RealES } from '../src/services/expression.service.js';
import { GlobalService as RealGS } from '../src/services/global.service.js';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.Element = dom.window.Element;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);

const { BApp } = await import('../src/app.js');
const { BindFor } = await import('../src/directives/list/b-for.directive.js');
const { BindText } = await import('../src/directives/data/b-text.directive.js');
const { BindIf } = await import('../src/directives/conditional/b-if.directive.js');
const { BindShow } = await import('../src/directives/conditional/b-show.directive.js');
const { BindClass } = await import('../src/directives/conditional/b-class.directive.js');

// ---- minimal stand-ins for the services I have not seen ----
class ExpressionService {
    constructor() { this.filters = {}; }
    evaluateExpression(expr, scope) { return new Function('s', `with(s){ return (${expr}); }`)(scope); }
    evaluateCondition(expr, scope) { return !!this.evaluateExpression(expr, scope); }
    extractPropertyPaths(expr) {
        return (expr.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g) || [])
            .filter(p => !['true', 'false', 'null', 'undefined'].includes(p));
    }
}
class GlobalService { isElementVisible(el) { return el.style.display !== 'none'; } }

const root = new BApp();
root.service('globalService', RealGS);
root.service('expressionService', RealES);
root.directive('b-for', BindFor).directive('b-text', BindText).directive('b-if', BindIf)
    .directive('b-show', BindShow).directive('b-class', BindClass);

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name); };

function mount(html, scope) {
    const app = root.createIsolatedContext();

    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    app.detectElements(host, scope, null, true);
    return { app, host };
}
const rowsOf = (host) => Array.from(host.querySelectorAll('[b-for-clone]'));
const texts = (host) => rowsOf(host).map(r => r.textContent.replace(/\s+/g, ' ').trim());

// ============ reactive interpolation ============
{
    const scope = { user: { name: 'Ali' }, id: 5, kind: 'primary', flag: false, vis: true, w: 10 };
    const { host } = mount(
        `<p>Hello {{ user.name }}!</p>
         <a href="/p/{{ id }}" class="btn {{ kind }}" b-class="{'on': flag}">x</a>
         <div b-show="vis" style="width:{{ w }}px">s</div>
         <i b-once>{{ user.name }}</i>`, scope);

    const p = host.querySelector('p'), a = host.querySelector('a'), d = host.querySelector('div'), once = host.querySelector('i');

    ok('A1 text rendered', p.textContent === 'Hello Ali!');
    scope.user.name = 'Reza';
    ok('A2 text reacts to leaf change', p.textContent === 'Hello Reza!');
    scope.user = { name: 'Sara' };
    ok('A3 text reacts to object replace', p.textContent === 'Hello Sara!');

    ok('B1 attr rendered', a.getAttribute('href') === '/p/5' && a.classList.contains('primary'));
    scope.id = 9;
    ok('B2 attr reacts', a.getAttribute('href') === '/p/9');
    scope.flag = true;
    scope.kind = 'danger';
    ok('B3 class diff keeps b-class class', a.classList.contains('on') && a.classList.contains('danger') && !a.classList.contains('primary') && a.classList.contains('btn'));

    ok('C1 style rendered', d.style.width === '10px');
    scope.vis = false;
    scope.w = 20;
    ok('C2 style reacts and keeps b-show display', d.style.width === '20px' && d.style.display === 'none');
    scope.vis = true;
    ok('C3 b-show restores', d.style.display === '');

    ok('D b-once is static', once.textContent === 'Ali' && (scope.user.name = 'Zed', once.textContent === 'Ali'));
}

// ============ classic b-for (unchanged behaviour) ============
{
    const scope = { items: [{ n: 'a' }, { n: 'b' }] };
    const { host } = mount(`<ul><li b-for="item in items">{{ item.n }}</li></ul>`, scope);
    const before = rowsOf(host);
    ok('F1 classic renders', texts(host).join() === 'a,b');
    scope.items.push({ n: 'c' });
    ok('F2 classic push re-renders (array mutation now auto-notifies)', texts(host).join() === 'a,b,c');
    ok('F3 classic rebuilds nodes', rowsOf(host)[0] !== before[0]);
}

// ============ keyed b-for ============
{
    const A = { Id: 1, n: 'a' }, B = { Id: 2, n: 'b' }, C = { Id: 3, n: 'c' };
    const scope = { items: [A, B, C] };
    const { host } = mount(`<ul><li b-for="item in items track by item.Id">{{ index }}:{{ item.n }}</li></ul>`, scope);
    const [na, nb, nc] = rowsOf(host);
    ok('K1 renders', texts(host).join() === '0:a,1:b,2:c');

    scope.items.push({ Id: 4, n: 'd' });
    let r = rowsOf(host);
    ok('K2 push: old DOM reused, one new row', r.length === 4 && r[0] === na && r[1] === nb && r[2] === nc && texts(host).join() === '0:a,1:b,2:c,3:d');

    scope.items = [scope.items[3], scope.items[2], scope.items[1], scope.items[0]];
    r = rowsOf(host);
    ok('K3 reverse: same nodes, new order, indexes updated', r[0].textContent === '0:d' && r[1] === nc && r[2] === nb && r[3] === na && texts(host).join() === '0:d,1:c,2:b,3:a');

    scope.items.splice(1, 1);   // remove C in place
    r = rowsOf(host);
    ok('K4 splice removes only that row', r.length === 3 && !host.contains(nc) && r[1] === nb && texts(host).join() === '0:d,1:b,2:a');

    scope.items = [{ Id: 2, n: 'B2' }, { Id: 1, n: 'A2' }];       // server reload: same keys, new objects
    r = rowsOf(host);
    ok('K5 same keys + new objects: nodes reused, text refreshed', r[0] === nb && r[1] === na && texts(host).join() === '0:B2,1:A2');

    scope.items = [];
    ok('K6 empty list clears', rowsOf(host).length === 0);
}

// ============ index-based keys & duplicates ============
{
    const scope = { xs: ['p', 'q', 'p'] };
    const { host } = mount(`<ul><li b-for="x in xs track by x">{{ x }}</li></ul>`, scope);
    const before = rowsOf(host);
    scope.xs = ['p', 'p', 'q'];
    ok('K7 duplicate keys are matched in order', texts(host).join() === 'p,p,q' && rowsOf(host)[0] === before[0]);
}

// ============ listener leaks ============
{
    const scope = { items: [{ Id: 1, n: 'a' }, { Id: 2, n: 'b' }, { Id: 3, n: 'c' }] };
    const { app, host } = mount(`<ul><li b-for="item in items">{{ item.n }}<span b-text="item.n"></span></li></ul>`, scope);
    const base = app._reactive.listenerCount;
    for (let i = 0; i < 50; i++) scope.items = scope.items.map(x => ({ ...x }));
    ok(`L1 classic: no listener growth after 50 re-renders (${base} -> ${app._reactive.listenerCount})`, app._reactive.listenerCount === base);

    const scope2 = { items: [{ Id: 1, n: 'a' }, { Id: 2, n: 'b' }] };
    const m2 = mount(`<ul><li b-for="item in items track by item.Id">{{ item.n }}</li></ul>`, scope2);
    const base2 = m2.app._reactive.listenerCount;
    for (let i = 0; i < 50; i++) scope2.items = scope2.items.map(x => ({ ...x }));
    ok(`L2 keyed: no listener growth (${base2} -> ${m2.app._reactive.listenerCount})`, m2.app._reactive.listenerCount === base2);
    scope2.items = [];
    ok('L3 removing all rows releases their listeners', m2.app._reactive.listenerCount < base2);
}

// ============ nested loops ============
{
    const scope = { groups: [{ Id: 1, tags: ['x', 'y'] }, { Id: 2, tags: ['z'] }] };
    const { app, host } = mount(
        `<div><section b-for="g in groups track by g.Id"><b b-for="t in g.tags">{{ t }}</b></section></div>`, scope);
    ok('N1 nested renders', host.querySelectorAll('b').length === 3);
    scope.groups[0].tags = ['x', 'y', 'w'];
    ok('N2 inner list replaced under a reused outer row', host.querySelectorAll('b').length === 4);
    scope.groups[1].tags.push('q');
    ok('N3 push on inner list', host.querySelectorAll('b').length === 5);
    const base = app._reactive.listenerCount;
    scope.groups = [];
    ok('N4 outer removal disposes inner rows', host.querySelectorAll('b').length === 0 && app._reactive.listenerCount < base);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
