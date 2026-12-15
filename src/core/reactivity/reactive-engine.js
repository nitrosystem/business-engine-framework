// ============================================================================
//  ReactiveEngine - the reactivity of business-engine-framework (one instance per app context)
//
//  How it works (short version):
//   1. A property becomes reactive LAZILY: only when somebody listens to it.
//      We replace it with a getter/setter pair (works for primitives, objects
//      and arrays alike) and keep a Set of subscribers for it.
//   2. listen("a.b.c") creates a PathWatch. It subscribes to EVERY level of
//      the path (a, a.b, a.b.c). When an ancestor object is replaced, the
//      deeper levels are re-bound to the new objects, and the callback runs.
//   3. If the final value is an array, its mutators (push, splice, ...) are
//      patched ON THAT INSTANCE ONLY (not on Array.prototype) so push() notifies.
//   4. Every subscription can be disposed. b-for uses this so that removed
//      rows do not leave listeners behind.
//
//  The engine knows nothing about the DOM or directives: it only needs the app for
//  its services (the expression service evaluates dynamic keys such as row[col.Name]).
//  PathWatch, makeReactive and observeArray are private to this file.
// ============================================================================

import { trim } from '../../utils/string.util.js';
import { hasOwn, isRef } from '../../utils/object.util.js';
import { parsePath, stripFilter } from './path-parser.js';

//#region Private: shared registries and reactive primitives

// Shared by all app contexts on purpose: when the same object is observed from two contexts,
// both must use the SAME subscriber list (a property can be turned into an accessor only once).
const REG = new WeakMap();          // object -> Map<key, entry>   entry = { subs:Set, version, ok }
const ARR = new WeakMap();          // array  -> Set<sub>          who listens to this array's mutations

const ARRAY_MUTATORS = ['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin'];

const normKey = (k) => (typeof k === 'symbol' ? k : String(k));

function getEntry(engine, obj, key) {
    let map = REG.get(obj);
    if (!map) REG.set(obj, (map = new Map()));

    let entry = map.get(key);
    if (entry) return entry;

    entry = { subs: new Set(), version: 0, ok: false };
    map.set(key, entry);
    makeReactive(engine, obj, key, entry);
    return entry;
}

// Replace obj[key] with a getter/setter. Silently skips what cannot be intercepted
// (arrays, frozen objects, existing accessors, inherited members such as DOM props).
// Skipped entries still hold subscribers, so a manual notify() keeps working.
function makeReactive(engine, obj, key, entry) {
    if (Array.isArray(obj)) return;     // arrays are observed through their mutators instead

    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (desc) {
        if (desc.get || desc.set || !desc.configurable || !desc.writable) return;
    } else if (key in obj || !Object.isExtensible(obj)) {
        return;
    }

    let value = desc ? desc.value : undefined;

    Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: desc ? desc.enumerable : true,
        get() {
            return value;
        },
        set(next) {
            if (Object.is(next, value)) return;
            value = next;
            entry.version++;
            engine.notifyResolved(obj, key, false);
        }
    });
    entry.ok = true;
}

function observeArray(arr, sub) {
    let subs = ARR.get(arr);
    if (!subs) {
        subs = new Set();
        ARR.set(arr, subs);

        for (const name of ARRAY_MUTATORS) {
            const original = Array.prototype[name];
            try {
                Object.defineProperty(arr, name, {
                    configurable: true,
                    writable: true,
                    enumerable: false,
                    value: function () {
                        const result = original.apply(this, arguments);
                        const set = ARR.get(this);
                        if (set) for (const s of Array.from(set)) if (s.alive) s.fire(false);
                        return result;
                    }
                });
            } catch (e) { /* frozen array: nothing to patch */ }
        }
    }
    subs.add(sub);
}

function unobserveArray(arr, sub) {
    const subs = ARR.get(arr);
    if (subs) subs.delete(sub);
}

//#endregion

//#region Private: PathWatch - one listener on one path

class PathWatch {
    constructor(engine, expr, scope, callback, args) {
        this.engine = engine;
        this.expr = expr;
        this.scope = scope;
        this.callback = callback;
        this.args = args;
        this.segments = parsePath(trim(stripFilter(expr)));
        this.last = this.segments.length - 1;
        this.levels = [];           // levels[i] = { owner, key, entry, sub, ownerArr, leafArr, deps }
        this.alive = this.last >= 0 && !this.segments.invalid;
        this.value = undefined;

        if (!this.alive) return;
        this.rebind(0);
        this.value = this.read();
    }

    // current value of the full path (undefined if some ancestor is missing)
    read() {
        const lv = this.levels[this.last];
        return lv ? lv.owner[lv.key] : undefined;
    }

    // (re)bind levels starting at `from`. Stops at the first missing ancestor;
    // the level before it is subscribed, so it will call us again when it appears.
    rebind(from) {
        for (let i = this.levels.length - 1; i >= from; i--) this.unbindLevel(i);
        this.levels.length = Math.min(this.levels.length, from);

        for (let i = this.levels.length; i <= this.last; i++) {
            if (!this.bindLevel(i)) break;
        }
    }

    bindLevel(i) {
        const engine = this.engine;
        const seg = this.segments[i];
        let owner, key;

        if (i === 0) {
            key = engine.segKey(seg, this.scope);
            owner = engine.ownerOf(this.scope, key);
        } else {
            const prev = this.levels[i - 1];
            owner = prev.owner[prev.key];
            if (!isRef(owner)) return false;
            key = engine.segKey(seg, this.scope);
        }

        const entry = getEntry(engine, owner, key);
        const sub = { alive: true, fire: (force) => this.onLevel(i, force) };
        entry.subs.add(sub);

        const lv = { owner, key, entry, sub, ownerArr: null, leafArr: null, deps: null };

        // items[0] / items.length: the owner is an array -> follow its mutations
        if (Array.isArray(owner)) {
            lv.ownerArr = owner;
            observeArray(owner, sub);
        }

        // last level holding an array -> follow its mutations (push, splice, ...)
        if (i === this.last) this.syncLeaf(lv);

        // row[col.Name]: also depend on the paths used inside the brackets
        if (seg.expr !== undefined) {
            const paths = engine.expressionService.extractPropertyPaths(seg.expr) || [];
            lv.deps = paths.map(p => new PathWatch(engine, p, this.scope, () => this.onKeyChange(i), []));
        }

        this.levels.push(lv);
        return true;
    }

    unbindLevel(i) {
        const lv = this.levels[i];
        if (!lv) return;

        lv.sub.alive = false;
        lv.entry.subs.delete(lv.sub);
        if (lv.ownerArr) unobserveArray(lv.ownerArr, lv.sub);
        if (lv.leafArr) unobserveArray(lv.leafArr, lv.sub);
        if (lv.deps) for (const d of lv.deps) d.dispose();
    }

    syncLeaf(lv) {
        if (!lv) return;
        const v = lv.owner[lv.key];
        const arr = Array.isArray(v) ? v : null;
        if (arr === lv.leafArr) return;

        if (lv.leafArr) unobserveArray(lv.leafArr, lv.sub);
        lv.leafArr = arr;
        if (arr) observeArray(arr, lv.sub);
    }

    // level i changed (value replaced, array mutated, or manual notify)
    onLevel(i, force) {
        if (!this.alive) return;

        if (i < this.last) this.rebind(i + 1);      // deeper owners may be different objects now
        else this.syncLeaf(this.levels[i]);

        this.emit(force);
    }

    // the computed key of a dynamic segment changed, e.g. col.Name in row[col.Name]
    onKeyChange(i) {
        if (!this.alive) return;
        this.rebind(i);
        this.emit(false);
    }

    emit(force) {
        const v = this.read();
        const old = this.value;

        // same primitive as before -> nothing to tell (objects/arrays always pass: they may be mutated)
        if (!force && v === old && (v === null || typeof v !== 'object')) return;

        this.value = v;
        try {
            this.callback(v, old, ...this.args);
        } catch (error) {
            console.error(`Listener for "${this.expr}" failed:`, error);
        }
    }

    dispose() {
        if (!this.alive) return;
        this.alive = false;
        for (let i = this.levels.length - 1; i >= 0; i--) this.unbindLevel(i);
        this.levels.length = 0;
    }
}

//#endregion

export class ReactiveEngine {
    // app: the app context this engine belongs to (used only to reach its services)
    constructor(app) {
        this._app = app;

        this._life = Symbol('be-life');         // hidden slot on a scope: the "lifetime" bag of a b-for row
        this._disposers = new Set();            // every live listener without a row-scope (see destroy)
        this._parentLinks = new WeakMap();      // child(object) -> parent(object)
        this._ancestorWatchers = new Map();     // target(object) -> Set<callback> (deep watch)
    }

    get expressionService() {
        return this._app._services['expressionService'];
    }

    // number of live listeners created without a row (handy to check for leaks in tests)
    get listenerCount() {
        return this._disposers.size;
    }

    //#region Listening

    // Listen to a path ("a.b.c", "rows[0].name", "row[col.Name]").
    // callback(newValue, oldValue, ...args). Returns a function that removes the listener.
    // Listeners created with a b-for row scope are removed automatically with that row.
    listen(expr, scope, callback, args = []) {
        const watch = new PathWatch(this, expr, scope, callback, args);

        const life = scope ? scope[this._life] : undefined;
        const bag = life ? life.subs : this._disposers;
        const dispose = () => {
            bag.delete(dispose);
            watch.dispose();
        };
        bag.add(dispose);

        return dispose;
    }

    // Used by b-for: everything subscribed with `scope` (or a child of it) is removed
    // when the returned function is called.
    createScopeLife(scope) {
        const parent = scope[this._life];                   // inherited from the outer row, if any
        const subs = new Set();
        const bag = parent ? parent.subs : this._disposers;

        const dispose = () => {
            bag.delete(dispose);
            const list = Array.from(subs);
            subs.clear();
            for (const fn of list) fn();
        };

        Object.defineProperty(scope, this._life, { value: { subs }, enumerable: false, configurable: true });
        bag.add(dispose);
        return dispose;
    }

    // Deep watch of an object (fires when children registered through linkParent change)
    watch(expr, scope, callback) {
        const { parent, key } = this.resolvePropReference(expr, scope);
        if (!parent) return () => { };

        const target = parent[key];

        // primitive final value: the path listener is enough
        if (typeof target !== 'object' || target === null)
            return this.listen(expr, scope, callback);

        if (!this._ancestorWatchers.has(target))
            this._ancestorWatchers.set(target, new Set());

        this._ancestorWatchers.get(target).add(callback);

        return () => this._ancestorWatchers.get(target)?.delete(callback);
    }

    linkParent(child, parent) {
        if (!child || typeof child !== 'object') return;
        this._parentLinks.set(child, parent);
    }

    // Remove every listener created through this engine (when a module is removed from the page)
    destroy() {
        for (const dispose of Array.from(this._disposers)) dispose();
        this._disposers.clear();
    }

    //#endregion

    //#region Paths

    // The scope of a b-for row is Object.create(parentScope). A one-segment path such as "search"
    // must live on the object that really owns it, not on the row (otherwise the row gets its own copy).
    // Unknown names go to the root scope (the last object before Object.prototype).
    ownerOf(scope, key) {
        let o = scope;
        let top = scope;
        while (o && o !== Object.prototype) {
            if (hasOwn(o, key)) return o;
            top = o;
            o = Object.getPrototypeOf(o);
        }
        return top;
    }

    segKey(seg, scope) {
        return seg.expr !== undefined
            ? normKey(this.expressionService.evaluateExpression(seg.expr, scope))
            : seg.key;
    }

    resolvePropReference(path, scope) {
        const none = { parent: undefined, key: undefined };
        if (!path) return none;

        const segs = parsePath(path);
        if (!segs.length || segs.invalid) return none;

        const last = segs.length - 1;
        const first = this.segKey(segs[0], scope);

        if (last === 0) return { parent: this.ownerOf(scope, first), key: first };

        let parent = scope[first];
        for (let i = 1; i < last; i++) {
            if (!isRef(parent)) return none;
            parent = parent[this.segKey(segs[i], scope)];
        }

        if (!isRef(parent)) return none;
        return { parent, key: this.segKey(segs[last], scope) };
    }

    //#endregion

    //#region Writing and notifying

    // Write a value by path. The reactive setter notifies listeners when the value really changes
    // (to force a notification after changing an object in place, use notify()).
    updateModel(expr, value, scope) {
        if (!expr) return;

        const { parent, key } = this.resolvePropReference(expr, scope);
        if (parent) parent[key] = value;
    }

    // Manually tell listeners that `expr` changed (e.g. after mutating an object in place)
    notify(expr, scope) {
        const { parent, key } = this.resolvePropReference(expr, scope);
        if (parent) this._runSubs(parent, key, true);
    }

    _runSubs(parent, key, force) {
        if (!parent) return;
        const entry = REG.get(parent)?.get(normKey(key));
        if (!entry) return;

        // iterate over a copy: listeners may re-bind (add/remove subscriptions) while running
        for (const sub of Array.from(entry.subs)) {
            if (sub.alive) sub.fire(force);
        }
    }

    // force=true  -> manual notify: listeners run even if the value is "the same"
    // force=false -> called by a setter, the value really changed
    notifyResolved(parent, key, force = true) {
        this._runSubs(parent, key, force);

        // Ascending the chain of registered parents (deep watch)
        const value = parent ? parent[key] : undefined;
        const seen = new Set();
        let cur = parent;
        while (cur && !seen.has(cur)) {
            seen.add(cur);
            const callbacks = this._ancestorWatchers.get(cur);
            if (callbacks) callbacks.forEach(callback => callback(value, cur));
            cur = this._parentLinks.get(cur);
        }
    }

    //#endregion
}
