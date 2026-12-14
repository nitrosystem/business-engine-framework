// ----------------------------------------------------------------------------
//  path-parser.js - turns a property path into segments (pure, no app/DOM knowledge)
//
//  "a.b[0].c['x y'][row.Id]"
//     -> [{key:'a'},{key:'b'},{key:'0'},{key:'c'},{key:'x y'},{expr:'row.Id'}]
//
//   {key}  = static segment
//   {expr} = dynamic segment, evaluated against the scope every time (e.g. Item[Column.Name])
//
//  The returned array has `invalid = true` when the text is an expression and not a path
//  ("a + b", "!flag", "fn(x)"): such a path is ignored by the reactive engine.
//  Results are cached per path text, so every path is parsed only once.
// ----------------------------------------------------------------------------

import { trim } from '../../utils/string.util.js';

// characters that cannot be part of an unquoted path key
const INVALID_KEY = /[\s+\-*\/%<>=!&|?:,()'"`~^;{}]/;

const cache = new Map();

export function parsePath(path) {
    let cached = cache.get(path);
    if (cached) return cached;

    const segs = [];
    const n = path.length;
    let buf = '';
    let i = 0;

    const flush = () => {
        const k = trim(buf);
        if (k) {
            segs.push({ key: k });
            if (INVALID_KEY.test(k)) segs.invalid = true;
        }
        buf = '';
    };

    while (i < n) {
        const ch = path.charAt(i);

        if (ch === '.') {
            flush();
            i++;
        } else if (ch === '[') {
            flush();

            // find the matching "]" (supports quotes and nested brackets)
            let depth = 1, j = i + 1, quote = '';
            while (j < n && depth > 0) {
                const c = path.charAt(j);
                if (quote) {
                    if (c === quote) quote = '';
                } else if (c === '"' || c === "'") quote = c;
                else if (c === '[') depth++;
                else if (c === ']') depth--;
                j++;
            }

            const inner = trim(path.slice(i + 1, j - 1));
            const q = inner.charAt(0);

            if ((q === '"' || q === "'") && inner.length > 1 && inner.charAt(inner.length - 1) === q)
                segs.push({ key: inner.slice(1, -1) });      // Item["Name"]
            else if (/^\d+$/.test(inner))
                segs.push({ key: inner });                   // Item[0]
            else
                segs.push({ expr: inner });                  // Item[Column.Name]

            i = j;
        } else {
            buf += ch;
            i++;
        }
    }
    flush();

    cache.set(path, segs);
    return segs;
}

// "items | orderBy:'x'"  ->  "items"   (a single "|" starts a filter, "||" does not)
export function stripFilter(expr) {
    const i = expr.search(/[^|]\|(?!\|)/);
    return i < 0 ? expr : expr.slice(0, i + 1);
}
