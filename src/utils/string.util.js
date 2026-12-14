// Small pure string helpers.
// NOTE: use these instead of String.prototype.trim / startsWith / endsWith:
// old DNN pages (MS Ajax) overwrite those native methods.

export const trim = (s) => String(s).replace(/^\s+|\s+$/g, '');
