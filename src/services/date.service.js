/** @typedef {import('./expression.service.js').ExpressionService} ExpressionService */

// ----------------------------------------------------------------------------
//  DateService - date infrastructure of the core (no moment.js)
//
//  Core knows: parsing, Gregorian calendar, formatting with moment-style tokens, month / weekday names
//  and digits for any locale (through Intl), relative time.
//  Core does NOT know any other calendar. A calendar is plugged in by a business module:
//
//      dateService.registerCalendar('persian', calendar);
//
//  calendar = {
//      fromDate(date)                 -> { year, month, day }        month is 1-based
//      toDate(year, month, day)       -> Date                        (optional: needed to parse input in that calendar)
//      monthName(month, locale, style)-> string                      style: 'long' | 'short'
//      defaults: { locale, format }                                  (optional)
//  }
//
//  Format tokens (same meaning as in moment):
//      YYYY YY  MMMM MMM MM M  DD D  dddd ddd  HH H  hh h  mm m  ss s  SSS  A a
//      [text] = literal text, e.g. "DD [of] MMMM"
//
//  format(value, format, { calendar, locale, digits })
//      digits: 'native' (default: the locale's own digits, e.g. 'fa' -> ۱۲۳), 'latn' (1 2 3)
//              or any Intl numbering system name ('arab', 'deva', ...)
//
//  Registered as the expression function  date(value, format, calendar, locale):
//      {{ date(item.CreatedOn, 'DD MMM YYYY') }}
//
//  NOTE: no String.prototype.startsWith/endsWith/trim here (DNN's old MS Ajax overrides them).
// ----------------------------------------------------------------------------

import { trim } from '../utils/string.util.js';

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
const ASPNET = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/;
const CALENDAR_INPUT = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const TOKENS = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|m|ss|s|SSS|A|a/g;
const DEFAULT_FORMAT = 'YYYY-MM-DD HH:mm';

const pad = (n, len = 2) => {
    let s = String(Math.abs(n));
    while (s.length < len) s = '0' + s;
    return s;
};

export class DateService {
    /**
     * @param {ExpressionService} expressionService
     */
    constructor(expressionService) {
        this._calendars = new Map();
        this._cache = new Map();         // Intl formatters / digit maps (created once)

        this.registerCalendar('gregory', {
            fromDate: (d) => ({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }),
            toDate: (y, m, d) => new Date(y, m - 1, d),
            monthName: (month, locale, style) => this._intlName(new Date(2000, month - 1, 15), locale, 'month', style)
        });

        if (expressionService && expressionService.functions)
            expressionService.functions.date = (value, format, calendar, locale) =>
                this.format(value, format, { calendar, locale });
    }

    //#region Calendars

    registerCalendar(name, calendar) {
        if (!calendar || typeof calendar.fromDate !== 'function' || typeof calendar.monthName !== 'function')
            throw new TypeError(`calendar "${name}" needs fromDate() and monthName().`);

        this._calendars.set(name, calendar);
        return this;
    }

    hasCalendar(name) {
        return this._calendars.has(name);
    }

    getCalendar(name) {
        const calendar = this._calendars.get(name || 'gregory');
        if (!calendar) throw new Error(`Calendar "${name}" is not registered.`);
        return calendar;
    }

    //#endregion

    //#region Parse

    // Date, number (ms), "2026-12-01", "2026-12-01 14:30", ISO with Z/offset, ASP.NET "/Date(…)/".
    // Anything else falls back to the browser's parser. Empty / invalid -> null.
    // Without a time zone the time is LOCAL (like moment), also for date-only values.
    // With `calendarName`, a text such as "1405/09/10" or "1405-09-10 14:30" is read in THAT calendar.
    parse(value, calendarName) {
        if (value === null || value === undefined || value === '') return null;

        let date;
        if (value instanceof Date) {
            date = new Date(value.getTime());
        } else if (typeof value === 'number') {
            date = new Date(value);
        } else {
            const text = trim(value);
            let m;

            const calendar = calendarName && calendarName !== 'gregory' ? this.getCalendar(calendarName) : null;

            if (calendar && typeof calendar.toDate === 'function' && (m = CALENDAR_INPUT.exec(text))) {
                date = calendar.toDate(+m[1], +m[2], +m[3]);
                date.setHours(+(m[4] || 0), +(m[5] || 0), +(m[6] || 0), 0);
            } else if ((m = ASPNET.exec(text))) {
                date = new Date(Number(m[1]));
            } else if ((m = ISO.exec(text))) {
                const [, y, mo, d, h = '0', mi = '0', s = '0', frac = '0', tz] = m;
                const ms = Number((frac + '00').slice(0, 3));

                if (tz) {
                    let offset = 0;                                   // minutes
                    if (tz.toUpperCase() !== 'Z') {
                        const sign = tz.charAt(0) === '-' ? -1 : 1;
                        const digits = tz.slice(1).replace(':', '');
                        offset = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
                    }
                    date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, ms) - offset * 60000);
                } else {
                    date = new Date(+y, +mo - 1, +d, +h, +mi, +s, ms);
                }
            } else {
                date = new Date(text);
            }
        }

        return isNaN(date.getTime()) ? null : date;
    }

    //#endregion

    //#region Format

    format(value, format, options) {
        const o = options || {};
        const date = this.parse(value);
        if (!date) return '';

        const calendar = this.getCalendar(o.calendar);
        const defaults = calendar.defaults || {};
        const locale = o.locale || defaults.locale || 'en';
        const fmt = format || defaults.format || DEFAULT_FORMAT;
        const digitMap = this._digitMap(locale, o.digits);
        const p = calendar.fromDate(date);

        return fmt.replace(TOKENS, (token, literal) => {
            if (literal !== undefined) return literal;

            const h = date.getHours();
            let text;
            let isName = false;

            switch (token) {
                case 'YYYY': text = pad(p.year, 4); break;
                case 'YY': text = pad(p.year % 100); break;
                case 'MMMM': text = calendar.monthName(p.month, locale, 'long'); isName = true; break;
                case 'MMM': text = calendar.monthName(p.month, locale, 'short'); isName = true; break;
                case 'MM': text = pad(p.month); break;
                case 'M': text = String(p.month); break;
                case 'DD': text = pad(p.day); break;
                case 'D': text = String(p.day); break;
                case 'dddd': text = this._intlName(date, locale, 'weekday', 'long'); isName = true; break;
                case 'ddd': text = this._intlName(date, locale, 'weekday', 'short'); isName = true; break;
                case 'HH': text = pad(h); break;
                case 'H': text = String(h); break;
                case 'hh': text = pad(h % 12 || 12); break;
                case 'h': text = String(h % 12 || 12); break;
                case 'mm': text = pad(date.getMinutes()); break;
                case 'm': text = String(date.getMinutes()); break;
                case 'ss': text = pad(date.getSeconds()); break;
                case 's': text = String(date.getSeconds()); break;
                case 'SSS': text = pad(date.getMilliseconds(), 3); break;
                case 'A': text = this._dayPeriod(date, locale); isName = true; break;
                case 'a': text = this._dayPeriod(date, locale).toLowerCase(); isName = true; break;
                default: return token;
            }

            return digitMap && !isName ? text.replace(/[0-9]/g, (d) => digitMap[d]) : text;
        });
    }

    // "5 minutes ago" / "in 3 days" (browser-localized; wording can differ slightly from moment's)
    relative(value, options) {
        const o = options || {};
        const date = this.parse(value);
        if (!date) return '';

        const defaults = this.getCalendar(o.calendar).defaults || {};
        const locale = o.locale || defaults.locale || 'en';
        const seconds = Math.round((date.getTime() - Date.now()) / 1000);
        const abs = Math.abs(seconds);
        const rtf = this._intl('rtf:' + locale, () => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }),
            () => new Intl.RelativeTimeFormat('en', { numeric: 'auto' }));

        if (abs < 60) return rtf.format(seconds, 'second');
        if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
        if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
        if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), 'day');
        if (abs < 86400 * 365) return rtf.format(Math.round(seconds / (86400 * 30)), 'month');
        return rtf.format(Math.round(seconds / (86400 * 365)), 'year');
    }

    //#endregion

    //#region Private: Intl helpers (formatters are created once and cached)

    _intl(key, create, fallback) {
        let value = this._cache.get(key);
        if (!value) {
            try { value = create(); } catch (e) { value = fallback(); }
            this._cache.set(key, value);
        }
        return value;
    }

    // month / weekday name; always Gregorian dates, Latin digits
    _intlName(date, locale, kind, style) {
        const fmt = this._intl(`name:${locale}:${kind}:${style}`, () => {
            const options = { calendar: 'gregory', numberingSystem: 'latn' };
            options[kind] = style;
            return new Intl.DateTimeFormat(locale, options);
        }, () => new Intl.DateTimeFormat('en', { [kind]: style }));

        return fmt.format(date);
    }

    _dayPeriod(date, locale) {
        const fmt = this._intl(`period:${locale}`,
            () => new Intl.DateTimeFormat(locale, { hour: 'numeric', hour12: true, calendar: 'gregory', numberingSystem: 'latn' }),
            () => new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: true }));

        const part = fmt.formatToParts(date).filter(x => x.type === 'dayPeriod')[0];
        return part ? part.value : (date.getHours() < 12 ? 'AM' : 'PM');
    }

    // { '0': '۰', ... } or null when Latin digits are wanted
    _digitMap(locale, digits) {
        let system = digits || 'native';

        if (system === 'native') {
            try {
                system = new Intl.NumberFormat(locale).resolvedOptions().numberingSystem;
            } catch (e) {
                system = 'latn';
            }
        }
        if (system === 'latn') return null;

        return this._intl('digits:' + system, () => {
            const fmt = new Intl.NumberFormat('en', { numberingSystem: system, useGrouping: false });
            const map = {};
            for (let d = 0; d < 10; d++) map[String(d)] = fmt.format(d);
            return map;
        }, () => null);
    }

    //#endregion
}
