/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindText(app, expressionService) {
    return {
        compile: function (attrs, element, scope) {
            if (element.__b_text_processed) return;
            element.__b_text_processed = true;

            const expr = attrs['b-text'];
            if (expr === '') return;

            const render = () => {
                const value = expressionService.evaluateExpression(expr, scope);
                if (value !== null && value !== undefined)
                    element.textContent =
                        typeof (value) == 'string'
                            ? value
                            : JSON.stringify(value);
                else {
                    if (attrs.literal == 'true')
                        element.textContent = expr;
                }
            }

            render();

            if (attrs.listen !== 'false') {
                // A plain path ("user.name", "rows[0].title") is listened to directly.
                // Anything else ("a + b", "price * qty", "x | date") depends on the paths found inside it.
                const isPath = /^[\w$.\[\]'"]+$/.test(expr);
                const paths = isPath ? [expr] : (expressionService.extractPropertyPaths(expr) ?? []);
                paths.forEach(path => app.listenTo(path, scope, render));
            }
        }
    }
}
