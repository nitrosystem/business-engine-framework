/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */
/** @typedef {import('../../services/global.service.js').GlobalService} GlobalService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 * @param {GlobalService} globalService
 */
export function BindHide(app, expressionService, globalService) {
    return {
        compile: function (attrs, element, scope) {
            if (element.__b_hide_processed) return;
            element.__b_hide_processed = true;

            const expr = attrs['b-hide'];

            const render = () => {
                const oldValue = globalService.isElementVisible(element);
                const value = expressionService.evaluateCondition(expr, scope);

                element.style.display = value ? 'none' : '';
                element.setAttribute('b-hide-val', !!value);

                if (!oldValue && !value) app.broadcast('onElementDisplayChange', { element, value: !value });
            }

            render();

            const parts = expressionService.extractPropertyPaths(expr) ?? [];
            parts.forEach(item => {
                app.listenTo(item, scope, render);
            });
        }
    }
}