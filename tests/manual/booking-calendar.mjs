import { ExpressionService as RealES } from '../../src/services/expression.service.js';
import { GlobalService as RealGS } from '../../src/services/global.service.js';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document; globalThis.Node = dom.window.Node;
const { BApp } = await import('../../src/app.js');
const { BindFor } = await import('../../src/directives/list/b-for.directive.js');
class ES {
  constructor() { this.filters = {}; }
  evaluateExpression(e, s) { return new Function('s', `with(s){return (${e});}`)(s); }
  extractPropertyPaths(e) { return (e.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g) || []); }
}
const root = new BApp(); root.service('expressionService', RealES); root.directive('b-for', BindFor);

function run(attr) {
  const scope = { field: { Cal: { isLoaded: true, days: [1], selectedDay: { groups: [{ Id: 'g1', t: 'a' }, { Id: 'g2', t: 'b' }] }, selectedSummary: 'x' } } };
  const app = root.createIsolatedContext();
  const h = document.createElement('div');
  h.innerHTML = `<div class="g" b-for="group in field.Cal.selectedDay.groups${attr}">{{ group.t }}</div>`;
  app.detectElements(h, scope, null, true);
  const before = [...h.querySelectorAll('.g')];
  // exactly what _refresh does
  ["isLoaded", "days", "selectedDay", "selectedSummary"].forEach(p => app.notify(`field.Cal.${p}`, scope));
  const afterNotify = [...h.querySelectorAll('.g')];
  // user picks another day with the same groups (new objects, same Ids)
  scope.field.Cal.selectedDay = { groups: [{ Id: 'g1', t: 'a2' }, { Id: 'g2', t: 'b2' }] };
  const afterSwitch = [...h.querySelectorAll('.g')];
  return {
    notifyKeepsDom: before.every((n, i) => n === afterNotify[i]),
    switchKeepsDom: before.every((n, i) => n === afterSwitch[i]),
    text: afterSwitch.map(n => n.textContent).join()
  };
}
console.log('without track by :', run(''));
console.log('with track by Id :', run(' track by group.Id'));
