import { ExpressionService as RealES } from '../src/services/expression.service.js';
import { GlobalService as RealGS } from '../src/services/global.service.js';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
const { BApp } = await import('../src/app.js');
const { BindFor } = await import('../src/directives/list/b-for.directive.js');
class ES { constructor(){this.filters={};}
 evaluateExpression(e,s){return new Function('s',`with(s){return (${e});}`)(s);}
 extractPropertyPaths(e){return (e.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g)||[]);}}
const root=new BApp(); root.service('expressionService', RealES); root.directive('b-for',BindFor);
let pass=0,fail=0; const ok=(n,c,e)=>{c?pass++:(fail++,console.log('   ->',e));console.log((c?'PASS ':'FAIL ')+n)};
for (const track of ['', ' track by item.Id', ' track by item.Id + 0']) {
  const scope={items:[{Id:1,items:[{Id:11},{Id:12}]},{Id:2,items:[{Id:21}]}]};
  const app=root.createIsolatedContext();
  const h=document.createElement('div');
  h.innerHTML=`<div class="o" b-for="item in items${track}"><b class="oi">{{ index }}</b><i class="ii" b-for="item in item.items${track}">{{ index }}:{{ item.Id }}</i></div>`;
  app.detectElements(h,scope,null,true);
  const outer=[...h.querySelectorAll('.oi')].map(e=>e.textContent).join();
  const inner=[...h.querySelectorAll('.ii')].map(e=>e.textContent).join();
  ok(`index/item in both loops [${track||'no track by'}]`, outer==='0,1' && inner==='0:11,1:12,0:21', outer+' | '+inner);
}
console.log(`\n${pass} passed, ${fail} failed`);
