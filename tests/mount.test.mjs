import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
globalThis.Element = dom.window.Element; globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
const { createBApp, BApp } = await import('../src/index.js');

// the pattern a business layer uses on top of the core: context -> controller (DI) -> scope -> mount
async function start(app, element, name, ...args) {
    const context = app.createIsolatedContext();
    const controller = app.create(name, context);
    const scope = await controller.onLoad(...args);
    return app.mount(element, scope, { controller, context });
}

let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const host = (html) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d); return d; };

// customer story: createBApp + mount by selector and by element
{
    const app = createBApp();
    host('<p id="a">Hi {{ name }}</p><ul id="l"><li b-for="x in xs">{{ x }}</li></ul>');
    const scope = { name: 'Ali', xs: [1, 2] };
    const view = app.mount('#a', scope);
    app.mount(document.getElementById('l'), scope);
    ok('M1 mount by selector renders', document.getElementById('a').textContent === 'Hi Ali');
    scope.name = 'Sara';
    ok('M2 reactive after mount', document.getElementById('a').textContent === 'Hi Sara');
    ok('M3 mount by element + b-for', document.querySelectorAll('#l li').length === 2);
    view.destroy();
    scope.name = 'Zed';
    ok('M4 destroy stops updates', document.getElementById('a').textContent === 'Hi Sara');
    let err; try { app.mount('#nope', {}); } catch (e) { err = e; }
    ok('M5 missing element throws', !!err);
}

// updateModel / notify take the scope explicitly (no hidden default)
{
    const app = createBApp();
    host('<p id="w">{{ user.name }}|{{ n }}</p>');
    const scope = { user: { name: 'A' }, n: 1 };
    const view = app.mount('#w', scope);
    view.updateModel('user.name', 'B', scope);
    ok('W1 updateModel writes and listeners update', document.getElementById('w').textContent === 'B|1');
    scope.user.name = 'C';
    view.notify('user.name', scope);
    ok('W2 notify with explicit scope is harmless', document.getElementById('w').textContent === 'C|1');
    ok('W3 view keeps no scopeRoot', view.scopeRoot === undefined);
}

// interpolate() / watchTemplate() are public
{
    const app = createBApp();
    const scope = { row: { Id: 9 } };
    ok('P1 interpolate', app.interpolate('/p?page=e&id={{row.Id}}', scope) === '/p?page=e&id=9');
    ok('P2 missing value gives empty text', app.interpolate('/p?id={{row.Nope}}', scope) === '/p?id=');
    const view = app.createIsolatedContext();
    let last;
    view.watchTemplate('/p?id={{row.Id}}', scope, () => { last = view.interpolate('/p?id={{row.Id}}', scope); });
    scope.row.Id = 10;
    ok('P3 watchTemplate re-runs on change', last === '/p?id=10');
}

// use(): function and object plugin, chaining
{
    const app = createBApp();
    app.use(a => a.function('twice', n => n * 2)).use({ install(a, o) { a.function('addK', n => n + o.k); } }, { k: 5 });
    host('<b id="u">{{ twice(3) }}-{{ addK(1) }}</b>');
    app.mount('#u', {});
    ok('U1 plugins register functions', document.getElementById('u').textContent === '6-6');
    let err; try { app.use(5); } catch (e) { err = e; }
    ok('U2 bad plugin throws', err instanceof TypeError);
}

// core is business-free: bare BApp has no bootstrap/dashboard
{
    ok('C1 no bootstrap in core', typeof BApp.prototype.bootstrap === 'undefined');
}

// controller pattern on top of the core
{
    const app = createBApp();
    class Ctl {
        constructor(app, expressionService) { this.app = app; this.es = !!expressionService; }
        async onLoad(a, b) { this.args = [a, b]; return { title: 'T' + b, go() { this.title = 'clicked'; } }; }
    }
    app.controller('ctl', Ctl);
    const el = host('<div><h1>{{ title }}</h1><button b-click="go()">x</button></div>').firstChild;
    const view = await start(app, el, 'ctl', 'a', 7);
    ok('S1 controller loads and mounts', el.querySelector('h1').textContent === 'T7');
    ok('S2 controller got the isolated app + DI + args', view.controller.app === view && view.controller.es && view.controller.args.join() === 'a,7');
    el.querySelector('button').click();
    ok('S3 b-click works', el.querySelector('h1').textContent === 'clicked');
    ok('S4 hasController', app.hasController('ctl') && !app.hasController('nope'));
    let e1; try { app.create('nope', view); } catch (e) { e1 = e; }
    ok('S5 unknown controller throws "not found"', /not found/.test(e1?.message));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
