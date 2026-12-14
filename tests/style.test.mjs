import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
globalThis.Element = dom.window.Element; globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
const { createBApp } = await import('../src/index.js');
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const mount = (html, scope) => { const app = createBApp(); const h = document.createElement('div'); h.innerHTML = html; document.body.appendChild(h); app.mount(h, scope); return h; };

{
    const scope = { w: 10, color: 'red', on: true, big: 'Big', list: [1, 2] };
    const h = mount(`<div id="a" b-style="{'width': w + 'px', 'background-color': color, opacity: on ? 1 : 0.5, backgroundSize: 'cover', '--gap': '4px'}"></div>`, scope);
    const s = h.querySelector('#a').style;
    ok('S1 initial values', s.width === '10px' && s.backgroundColor === 'red' && s.opacity === '1');
    ok('S2 camelCase key becomes kebab', s.getPropertyValue('background-size') === 'cover');
    ok('S3 custom property', s.getPropertyValue('--gap') === '4px');
    scope.w = 20; scope.on = false;
    ok('S4 reacts to changes', s.width === '20px' && s.opacity === '0.5');
    scope.color = null;
    ok('S5 null removes the property', s.getPropertyValue('background-color') === '');
    scope.color = 'blue';
    ok('S6 value comes back', s.backgroundColor === 'blue');
}
{
    const scope = { t: 'x' };
    const h = mount(`<div id="b" b-style="{'font-family': t === 'x' ? 'Arial, sans-serif' : 'serif', 'color': 'red'}"></div>`, scope);
    const s = h.querySelector('#b').style;
    ok('S7 commas inside strings do not split items', s.getPropertyValue('font-family') === 'Arial, sans-serif' && s.color === 'red');
}
{
    const scope = { show: true, w: 5 };
    const h = mount(`<div id="c" b-show="show" b-style="{'width': w + 'px'}"></div>`, scope);
    const s = h.querySelector('#c').style;
    scope.show = false; scope.w = 8;
    ok('S8 works with b-show (display kept)', s.display === 'none' && s.width === '8px');
    scope.show = true;
    ok('S9 b-show restores', s.display === '' && s.width === '8px');
}
{
    const scope = { rows: [{ id: 1, p: 30 }, { id: 2, p: 60 }] };
    const h = mount(`<ul><li b-for="r in rows track by r.id" b-style="{'width': r.p + '%'}">x</li></ul>`, scope);
    const lis = h.querySelectorAll('li');
    ok('S10 inside b-for', lis[0].style.width === '30%' && lis[1].style.width === '60%');
    scope.rows[1].p = 90;
    ok('S11 row value reacts', lis[1].style.width === '90%');
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
