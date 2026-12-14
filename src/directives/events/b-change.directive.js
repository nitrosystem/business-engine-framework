import { createCall } from '../../libs/call-expression.lib.js';

/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 */
export function BindChange(app, expressionService) {
    return {
        compile: function (attrs, element, scope, controller) {
            if (element.__b_change_processed) return;
            element.__b_change_processed = true;

            // Same syntax and rules as b-click: b-change="fn.set('key', row.Id)"
            // (quoted strings with commas / single quotes now work; the old version crashed on them)
            const call = createCall(app, expressionService, attrs['b-change']);

            element.addEventListener('change', () => call(scope, element));
        }
    }
}
