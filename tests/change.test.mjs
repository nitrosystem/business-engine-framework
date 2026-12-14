import { ExpressionService as RealES } from '../src/services/expression.service.js';
import { GlobalService as RealGS } from '../src/services/global.service.js';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
const { BApp } = await import('../src/app.js');
const { BindChange } = await import('../src/directives/events/b-change.directive.js');
class ES { constructor(){this.filters={};}
 evaluateExpression(e,s){return new Function('s',`with(s){return (${e});}`)(s);}
 extractPropertyPaths(e){return e.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g)||[];}}
const root=new BApp(); root.service('expressionService', RealES); root.directive('b-change',BindChange);
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n)};
const calls=[]; const scope={fn:{set:(...a)=>calls.push(a),one:(...a)=>calls.push(a)},row:{Id:3},flag:true};
const app=root.createIsolatedContext();
const h=document.createElement('div');
h.innerHTML=`<select b-change="fn.set('key', row.Id, true)"></select><select b-change="fn.one('a, b', 'it\\'s', 5)"></select><select b-change="missing.fn(1)"></select>`;
app.detectElements(h,scope,null,true);
const [s1,s2,s3]=h.querySelectorAll('select');
s1.dispatchEvent(new dom.window.Event('change'));
ok('single-quoted string + scope value + boolean', calls[0][0]==='key'&&calls[0][1]===3&&calls[0][2]===true&&calls[0][3]===s1);
s2.dispatchEvent(new dom.window.Event('change'));
ok('comma and escaped quote inside string (old version threw here)', calls[1][0]==='a, b'&&calls[1][1]==="it's"&&calls[1][2]===5);
let threw=false; try{s3.dispatchEvent(new dom.window.Event('change'));}catch(e){threw=true}
ok('missing target is silent', !threw);
console.log(`\n${pass} passed, ${fail} failed`);
