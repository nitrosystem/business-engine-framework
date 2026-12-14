// Small pure object helpers.

export const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// object or function (something that can hold properties)
export const isRef = (v) => v !== null && (typeof v === 'object' || typeof v === 'function');
