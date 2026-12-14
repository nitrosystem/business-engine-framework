/** @typedef {import('../../services/date.service.js').DateService} DateService */
/** @typedef {import('../../services/expression.service.js').ExpressionService} ExpressionService */

// ----------------------------------------------------------------------------
//  Persian calendar module (business level, optional).
//
//  It is a normal service: the DI container gives it the services it asks for by name,
//  and it plugs itself into the core:
//    - registers the 'persian' calendar in dateService
//    - adds the expression function  jdate(value, format, locale)
//
//  In your startup file:
//      app.service('dateService', DateService);
//      app.service('persianCalendar', PersianCalendarService);   // <- remove this line, no Persian dates
//
//  Usage:
//      <span b-date="item.CreatedOn" calendar="persian" format="D MMMM YYYY"></span>
//      {{ jdate(item.CreatedOn) }}                      -> ۱۴۰۵/۰۹/۱۰
//      {{ jdate(item.CreatedOn, 'D MMMM YYYY') }}       -> ۱۰ آذر ۱۴۰۵
//      {{ date(item.CreatedOn, 'YYYY/MM/DD', 'persian', 'en') }}
// ----------------------------------------------------------------------------

import { PersianCalendar } from './persian-calendar.js';

export class PersianCalendarService {
    /**
     * @param {DateService} dateService
     * @param {ExpressionService} expressionService
     */
    constructor(dateService, expressionService) {
        dateService.registerCalendar('persian', PersianCalendar);

        if (expressionService && expressionService.functions)
            expressionService.functions.jdate = (value, format, locale) =>
                dateService.format(value, format || 'YYYY/MM/DD', { calendar: 'persian', locale });
    }
}
