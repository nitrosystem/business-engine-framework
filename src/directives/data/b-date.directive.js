// <span b-date="item.CreatedOn"></span>                                         -> 2026-12-01 14:30
// <span b-date="item.CreatedOn" format="DD MMM YYYY"></span>                     -> 01 Dec 2026
// <span b-date="item.CreatedOn" relative="true"></span>                          -> 5 minutes ago
// <span b-date="item.CreatedOn" calendar="persian"></span>                       -> needs the persian calendar module
// Extra attributes: locale="fa|en|..."  digits="native|latn|..."
/** @typedef {import('../../app.js').BApp} BApp */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */
/** @typedef {import('../../services/date.service.js').DateService} DateService */

/**
 * @param {BApp} app
 * @param {ExpressionService} expressionService
 * @param {DateService} dateService
 */
export function BindDate(app, expressionService, dateService) {
    return {
        compile: function (attrs, element, scope) {
            if (element.__b_date_processed) return;
            element.__b_date_processed = true;

            const expr = attrs['b-date'];
            const options = { calendar: attrs.calendar, locale: attrs.locale, digits: attrs.digits };
            const relative = attrs.relative === 'true';

            const render = () => {
                const value = expressionService.evaluateExpression(expr, scope);

                try {
                    element.textContent = relative
                        ? dateService.relative(value, options)
                        : dateService.format(value, attrs.format, options);
                } catch (error) {
                    element.textContent = value ?? '';

                    console.error(error);
                }
            }

            render();

            if (attrs.listen !== 'false')
                (expressionService.extractPropertyPaths(expr) ?? []).forEach(path => app.listenTo(path, scope, render));
        }
    }
}
