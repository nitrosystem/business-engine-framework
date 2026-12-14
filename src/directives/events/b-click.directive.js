import { createCall } from '../../libs/call-expression.lib.js';

/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindClick(app, expressionService) {
    return {
        compile: function (attrs, element, scope, controller) {
            // Prevent double-binding if this directive runs more than once on the same element
            if (element.__b_click_processed) return;
            element.__b_click_processed = true;

            // "fn(a, b)" is parsed once here; the call (literals / scope values) is resolved on every click
            const call = createCall(app, expressionService, attrs['b-click']);

            element.addEventListener('click', () => call(scope, element));
        }
    };
}
