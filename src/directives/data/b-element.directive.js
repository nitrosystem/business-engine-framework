/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindElement(app, expressionService) {
    return {
        compile: function (attrs, element, scope, controller) {
            if (element.__b_element_processed) return;
            element.__b_element_processed = true;

            const expr = attrs['b-element'];
            if (expr === '') return;

            // Every render compiles brand new children. Their listeners live in one "life" that is
            // released right before the next render, so nothing piles up (and dies with a b-for row).
            let dispose = null;

            const render = () => {
                if (dispose) {
                    dispose();
                    dispose = null;
                }

                const value = expressionService.evaluateExpression(expr, scope);
                element.setHTMLUnsafe(value ?? '');

                const contentScope = Object.create(scope);
                dispose = app.createScopeLife(contentScope);

                app.detectElements(element, contentScope, controller, false, 'b-element');
            }

            render();

            if (attrs.listen !== 'false')
                (expressionService.extractPropertyPaths(expr) ?? []).forEach(path => app.listenTo(path, scope, render));
        }
    }
}
