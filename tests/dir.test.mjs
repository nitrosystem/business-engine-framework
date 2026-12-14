import { MAP } from './helpers.mjs';
import { ExpressionService as RealES } from '../src/services/expression.service.js';
import { GlobalService as RealGS } from '../src/services/global.service.js';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
const { BApp } = await import('../src/app.js');
const D = {};
for (const [n,f] of [['For','b-for'],['If','b-if'],['Text','b-text'],['Click','b-click'],['Model','b-model'],['Class','b-class']]) D[n] = (await import('../src/'+MAP[f]))[`Bind${n}`];
class ES { constructor(){this.filters={};}
 evaluateExpression(e,s){return new Function('s',`with(s){return (${e});}`)(s);}
 evaluateCondition(e,s){return !!this.evaluateExpression(e,s);}
 extractPropertyPaths(e){return (e.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g)||[]).filter(p=>!['true','false','null','undefined'].includes(p));}}
const root = new BApp(); root.service('expressionService', RealES);
root.directive('b-for',D.For).directive('b-if',D.If).directive('b-text',D.Text).directive('b-click',D.Click).directive('b-model',D.Model).directive('b-class',D.Class);
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n)};
function mount(html,scope){const app=root.createIsolatedContext();const h=document.createElement('div');h.innerHTML=html;document.body.appendChild(h);app.detectElements(h,scope,null,true);return{app,host:h};}

// b-if lazy children
{
  const scope={ok:false,u:{name:'A'}};
  const {app,host}=mount(`<div><section b-if="ok"><span b-text="u.name"></span> {{ u.name }}</section></div>`,scope);
  const before=app._reactive.listenerCount;
  ok('I1 false: children not compiled (no listeners beyond the if itself)', before===1 && host.querySelector('section')===null);
  scope.ok=true;
  const s=host.querySelector('section');
  ok('I2 true: rendered once', s && s.querySelector('span').textContent==='A');
  scope.u.name='B';
  ok('I3 content reactive after show', s.querySelector('span').textContent==='B' && s.textContent.indexOf('B')>=0);
  const n=app._reactive.listenerCount;
  scope.ok=false; scope.ok=true; scope.ok=false; scope.ok=true;
  ok('I4 toggling does not add listeners', app._reactive.listenerCount===n);
}
// b-if inside b-for keyed
{
  const scope={items:[{Id:1,s:true,n:'a'},{Id:2,s:false,n:'b'}]};
  const {host}=mount(`<ul><li b-for="i in items track by i.Id"><em b-if="i.s">{{ i.n }}</em></li></ul>`,scope);
  ok('I5 if inside for', host.querySelectorAll('em').length===1);
  scope.items[1].s=true;
  ok('I6 nested path toggles if', host.querySelectorAll('em').length===2);
}
// b-click args
{
  const calls=[]; const scope={fn:{set:(...a)=>calls.push(a)},row:{Id:7},name:'x'};
  const {host}=mount(`<button b-click="fn.set('a, b', row.Id, {&quot;k&quot;:1}, name)"></button>`,scope);
  host.querySelector('button').dispatchEvent(new dom.window.Event('click'));
  const a=calls[0];
  ok('C1 commas in string kept', a[0]==='a, b' && a[1]===7 && a[2].k===1 && a[3]==='x' && a[4].tagName==='BUTTON');
  const {host:h2}=mount(`<button b-click="fn.set(row.Id)"></button>`,scope);
  h2.querySelector('button').dispatchEvent(new dom.window.Event('click'));
  ok('C2 simple arg', calls[1][0]===7);
  const {host:h3}=mount(`<button b-click="nothing.here()"></button>`,scope);
  let threw=false; try{h3.querySelector('button').dispatchEvent(new dom.window.Event('click'));}catch(e){threw=true}
  ok('C3 missing target does not throw', !threw);
}
// b-model numeric
{
  const scope={n:5};
  const {host}=mount(`<input b-model="n">`,scope);
  const i=host.querySelector('input'); ok('M1 number shown', i.value==='5');
  i.value='6'; i.dispatchEvent(new dom.window.Event('input'));
  ok('M2 typing updates model', scope.n==='6');
  scope.n=9; ok('M3 model updates input', i.value==='9');
}
// b-text with expression
{
  const scope={a:2,b:3};
  const {host}=mount(`<p b-text="a + b"></p>`,scope);
  const p=host.querySelector('p'); ok('T1 expr', p.textContent==='5');
  scope.b=10; ok('T2 expr reacts', p.textContent==='12');
}
console.log(`\n${pass} passed, ${fail} failed`);
