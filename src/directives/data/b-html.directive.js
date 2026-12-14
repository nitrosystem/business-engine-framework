/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindHtml(app, expressionService) {
    return {
        compile: function (attrs, element, scope) {
            if (element.__b_html_processed) return;
            element.__b_html_processed = true;

            // (was attrs['b-text'] - a copy/paste slip: b-html never read its own expression)
            const expr = attrs['b-html'];
            if (!expr) return;

            const render = () => {
                const value = expressionService.evaluateExpression(expr, scope)
                if (value !== null && value !== undefined)
                    element.setHTMLUnsafe(
                        typeof (value) == 'string'
                            ? value
                            : JSON.stringify(value));
                else {
                    if (attrs.literal == 'true')
                        element.setHTMLUnsafe(expr);
                }
            }

            render();

            // listen to the paths inside the expression ("a + b", "x ? y : z" are not paths themselves)
            if (attrs.listen !== 'false')
                (expressionService.extractPropertyPaths(expr) ?? []).forEach(path => app.listenTo(path, scope, render));
        }
    }
}
