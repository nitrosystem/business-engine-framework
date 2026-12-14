/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindLink(app, expressionService) {
    return {
        compile: function (attrs, element, scope) {
            if (element.__b_link_processed) return;
            element.__b_link_processed = true;

            // b-link="item.Url"                         an expression that gives the address
            // b-link="/page/5"                          a ready-made address
            // b-link="/page?id={{ row.Id }}"            an address with {{ }} (re-rendered when row.Id changes)
            const expr = attrs['b-link'];
            const hasTemplate = expr?.indexOf('{{') >= 0;

            // An address such as "/page/5" is not an expression, but the expression service reads it as a
            // division (NaN). Only a string result counts as "the expression gave a link".
            const evaluate = () => {
                const value = hasTemplate
                    ? app.interpolate(expr, scope)
                    : expressionService.evaluateExpression(expr, scope);
                return typeof value === 'string' ? value : null;
            };

            const apply = (value) => element.setAttribute('href', value !== null ? value : expr);

            const first = evaluate();            // evaluated once here; listeners call it again only on change
            apply(first);

            if (hasTemplate)
                app.watchTemplate(expr, scope, () => apply(evaluate()));
            // Only a real expression is worth listening to; a ready-made address would otherwise be
            // mistaken for property names ("page", "static", ...).
            else if (first !== null)
                (expressionService.extractPropertyPaths(expr) ?? []).forEach(path => app.listenTo(path, scope, () => apply(evaluate())));
        }
    }
}
