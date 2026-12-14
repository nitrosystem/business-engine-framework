import { trim } from '../../utils/string.util.js';

/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindFor(app, expressionService) {
    return {
        terminal: true,
        priority: 100,
        compile: function (attrs, element, scope, controller) {
            if (element.__b_for_processed) return;
            element.__b_for_processed = true;

            // b-for="item in items"                      -> every change rebuilds all rows (classic mode)
            // b-for="item in items track by item.Id"     -> keyed mode: rows are reused, moved, added, removed
            // A row scope is Object.create(parentScope). A plain `row[name] = x` would hit the parent's
            // setter when the parent already made `name` reactive (nested loops with the same item name
            // or {{ index }} in both loops) and overwrite the PARENT's value. Defining an own property
            // always creates a real, separate variable on the row (like AngularJS child scopes).
            const own = (target, key, value) =>
                Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });

            const expr = attrs['b-for'];
            const [forPart, trackPart] = expr.split(' track by ').map(trim);
            const [itemName, listName] = forPart.split(' in ').map(trim);
            const trackExpr = trackPart || '';
            const isKeyed = !!trackExpr;

            const parent = element.parentElement;
            const placeholder = document.createComment(`b-for: ${listName}`);
            parent.insertBefore(placeholder, element);
            parent.removeChild(element);

            // Fast path for the usual "item.Id" / "index"; anything else goes through the expression service
            const trackPath = /^[\w$]+(\.[\w$]+)*$/.test(trackExpr) ? trackExpr.split('.') : null;

            const keyOf = (item, index) => {
                if (!trackPath) {
                    const tmp = Object.create(scope);
                    own(tmp, itemName, item);
                    own(tmp, 'index', index);
                    return expressionService.evaluateExpression(trackExpr, tmp);
                }

                if (trackPath.length === 1 && (trackPath[0] === 'index' || trackPath[0] === '$index')) return index;
                if (trackPath[0] !== itemName) return expressionService.evaluateExpression(trackExpr, scope);

                let value = item;
                for (let i = 1; i < trackPath.length; i++) {
                    if (value === null || value === undefined) return undefined;
                    value = value[trackPath[i]];
                }
                return value;
            };

            let rows = [];      // { key, node, scope, dispose } in DOM order

            const removeRow = (row) => {
                row.dispose();                                          // release every listener of this row
                if (row.node.parentNode) row.node.parentNode.removeChild(row.node);
            };

            // Creates a row and puts it right after `after`
            const createRow = (item, index, key, after) => {
                const clone = element.cloneNode(true);
                clone.removeAttribute('b-for');
                clone.setAttribute('b-for-clone', listName);
                clone.setAttribute('b-for-index', index);

                const childScope = Object.create(scope);
                own(childScope, itemName, item);
                own(childScope, 'index', index);

                const dispose = app.createScopeLife(childScope);
                clone.__b_dispose = dispose;

                parent.insertBefore(clone, after.nextSibling);
                app.bindAttributes(clone, childScope);
                app.detectElements(clone, childScope, controller, false, 'b-for');

                return { key, node: clone, scope: childScope, dispose };
            };

            const rebuild = (list) => {
                for (const row of rows) removeRow(row);

                const next = [];
                let last = placeholder;
                let index = 0;
                for (const item of list) {
                    app.linkParent(item, list);
                    const row = createRow(item, index, undefined, last);
                    next.push(row);
                    last = row.node;
                    index++;
                }
                rows = next;
            };

            const update = (list) => {
                // 1. match new items with existing rows by key (duplicates are matched in order)
                const pool = new Map();
                for (const row of rows) {
                    const bucket = pool.get(row.key);
                    if (bucket) bucket.push(row);
                    else pool.set(row.key, [row]);
                }

                const plan = [];
                let index = 0;
                for (const item of list) {
                    const key = keyOf(item, index);
                    const bucket = pool.get(key);
                    plan.push({ item, index, key, row: bucket && bucket.length ? bucket.shift() : null });
                    index++;
                }

                // 2. rows nobody claimed are gone
                for (const bucket of pool.values()) for (const row of bucket) removeRow(row);

                // 3. walk the new order: move / refresh reused rows, create the missing ones
                const next = [];
                let last = placeholder;
                for (const p of plan) {
                    app.linkParent(p.item, list);
                    let row = p.row;

                    if (row) {
                        // a row hidden by b-if on the row element itself is detached: leave it alone
                        if (row.node.parentNode === parent && last.nextSibling !== row.node)
                            parent.insertBefore(row.node, last.nextSibling);

                        // same key but another object (e.g. data reloaded from server): point the row to it,
                        // listeners of "item.xxx" re-bind to the new object by themselves
                        if (row.scope[itemName] !== p.item) row.scope[itemName] = p.item;

                        if (row.scope.index !== p.index) {
                            row.scope.index = p.index;
                            row.node.setAttribute('b-for-index', p.index);
                        }
                    } else {
                        row = createRow(p.item, p.index, p.key, last);
                    }

                    if (row.node.parentNode === parent) last = row.node;
                    next.push(row);
                }
                rows = next;
            };

            const render = () => {
                const list = expressionService.evaluateExpression(listName, scope) ?? [];

                const purePath = trim(listName.split('|')[0]);
                const { parent: listOwner } = app.resolvePropReference(purePath, scope);
                if (listOwner) app.linkParent(list, listOwner);

                if (isKeyed) update(list);
                else rebuild(list);
            };

            render();

            app.listenTo(listName, scope, render);
        }
    };
}
