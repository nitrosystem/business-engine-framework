// ----------------------------------------------------------------------------
//  call-expression.lib.js - shared by b-click and b-change
//
//  "fn.set('a, b', row.Id, {"k":1})"  ->  calls scope.fn.set('a, b', <row.Id>, {k:1}, element)
//
//  - Arguments are split on top-level commas only (commas inside quotes, (), [], {} do not split)
//  - A literal (string / number / true / false / null / JSON object) is used as is,
//    anything else is evaluated against the scope
//  - The DOM element is always passed as the LAST argument
//  - If the target is not a function nothing happens (no error)
//
//  NOTE: no String.prototype.trim here (DNN's old MS Ajax overrides it): see utils/string.util.js
// ----------------------------------------------------------------------------

import { trim } from '../utils/string.util.js';

// Splits "a, 'x, y', {k: 1, j: 2}, fn(1, 2)" on top-level commas only
export function splitArgs(text) {
    const out = [];
    let current = '';
    let depth = 0;
    let quote = '';

    for (let i = 0; i < text.length; i++) {
        const c = text.charAt(i);

        if (quote) {
            current += c;
            if (c === '\\') current += text.charAt(++i);      // escaped char (keeps \' inside strings)
            else if (c === quote) quote = '';
            continue;
        }

        if (c === '"' || c === "'") quote = c;
        else if (c === '(' || c === '[' || c === '{') depth++;
        else if (c === ')' || c === ']' || c === '}') depth--;
        else if (c === ',' && depth === 0) {
            out.push(current);
            current = '';
            continue;
        }

        current += c;
    }
    out.push(current);

    return out.map(trim).filter(s => s !== '');
}

// Returns the literal value, or `undefined` if the text is NOT a literal (then it is evaluated on the scope)
function parseArgLiteral(expression) {
    // string wrapped in single or double quotes
    const strMatch = expression.match(/^(['"])([\s\S]*)\1$/);
    if (strMatch) {
        const quote = strMatch[1];
        const escapeRegex = quote === "'" ? /\\'/g : /\\"/g;

        return strMatch[2]
            .replace(/\\\\/g, '\u0000')          // protect escaped backslashes
            .replace(escapeRegex, quote)         // unescape the string's own quote
            .replace(/\u0000/g, '\\');           // restore backslashes
    }

    // number, boolean, null or a simple JSON object
    if (/^\d+(\.\d+)?$|^(true|false|null)$|^{[^}]*}$/i.test(expression)) {
        try {
            return JSON.parse(expression);
        } catch (e) {
            return undefined;                    // e.g. {a: 1} is not JSON: let the expression service evaluate it
        }
    }

    return undefined;
}

// Parses "fn(args)" ONCE and returns call(scope, element)
export function createCall(app, expressionService, expr) {
    const fnName = trim(expr.split('(')[0]);
    const argsExpr = expr.indexOf('(') >= 0
        ? expr.substring(expr.indexOf('(') + 1, expr.lastIndexOf(')'))
        : '';
    const argTexts = argsExpr ? splitArgs(argsExpr) : [];

    return function call(scope, element) {
        const args = argTexts.map(text => {
            const literal = parseArgLiteral(text);
            return literal !== undefined ? literal : expressionService.evaluateExpression(text, scope);
        });

        args.push(element);

        // resolve the target from the scope chain (e.g. "fn.set" -> parent object + key)
        const { parent, key } = app.resolvePropReference(fnName, scope);
        if (parent && typeof parent[key] === 'function')
            parent[key](...args);
    };
}
