// ============================================================================
//  business-engine-framework - BApp (the central hub)
//
//  The app is the place where everything meets:
//    - registries:   service / directive / filter / function / controller / use(plugin)
//    - lifecycle:    mount, isolated contexts (one per mounted element), destroy
//    - scanning:     detectElements walks the DOM, compiles directives, binds {{ }}
//    - events:       on / broadcast between the parts of one context
//    - reactivity:   listenTo / watch / notify ... are the public face of the ReactiveEngine
//                    (core/reactivity). The app only forwards to it.
//
//  The core stays free of business knowledge. Anything specific (modules, dates, currencies, ...)
//  is added from outside with app.directive / app.filter / app.function / app.use (see extensions/).
//
//  Typical use:
//      const app = createBApp();               // see create-app.js
//      app.mount('#app', { name: 'Ali' });
// ============================================================================

import { trim } from './utils/string.util.js';
import { ReactiveEngine } from './core/reactivity/reactive-engine.js';

export class BApp {
    // {{ expression }} inside text and attributes (used with String.replace only; loops copy it)
    static INTERPOLATION = /{{\s*([^}]+)\s*}}/g;

    constructor() {
        this._services = {};
        this._controllers = {};
        this._directives = {};

        this._events = new Map();
        this._paramCache = new WeakMap();       // function -> parameter names (dependency injection)

        this._reactive = new ReactiveEngine(this);
    }

    //#region Registers Services & Directives & etc

    service(name, def) {
        const resolved = this._resolveDependencies(def);
        this._services[name] = new def(...resolved);
        return this;
    }

    directive(name, def) {
        this._directives[name] = def;
        return this;
    }

    // filter(value, args[]) - used as:  {{ value | name:arg1:arg2 }}
    filter(name, def) {
        const expressionService = this._services['expressionService'];
        expressionService.filters[name] = def;
        return this;
    }

    // function(...args) - used inside any expression:  {{ name(a, b) }}  b-if="!isEmpty(x)"
    // Can be registered from anywhere (extensions, pages, tests), also after startup.
    function(name, def) {
        if (typeof def !== 'function')
            throw new TypeError(`function "${name}" must be a function.`);

        const expressionService = this._services['expressionService'];
        expressionService.functions[name] = def;
        return this;
    }

    controller(name, def) {
        this._controllers[name] = def;
        return this;
    }

    // use(plugin) - a plugin registers several parts in one call.
    //   plugin = function(app, options)   or   { install(app, options) }
    use(plugin, options) {
        if (typeof plugin === 'function') plugin(this, options);
        else if (plugin && typeof plugin.install === 'function') plugin.install(this, options);
        else throw new TypeError('use(): a plugin must be a function or an object with install(app).');
        return this;
    }

    hasController(name) {
        return !!this._controllers[name];
    }

    // Build a controller (by registered name) or any class with its dependencies injected.
    // `context` is the app the class receives as `app` (default: this app).
    create(def, context) {
        const Class = typeof def === 'string' ? this._controllers[def] : def;
        if (!Class)
            throw new Error(`Controller ${def} not found`);

        return new Class(...this._resolveDependencies(Class, context));
    }

    //#endregion

    //#region Setup & Initializer

    // Start the app on one element. Returns the context that owns the page part:
    //   const view = app.mount('#app', scope);   ...   view.destroy();
    // options.controller  optional object handed to directives (b-click can call its methods)
    // options.context     optional context created earlier with createIsolatedContext()
    mount(target, scope, options = {}) {
        const element = typeof target === 'string' ? document.querySelector(target) : target;
        if (!element)
            throw new Error(`mount(): element "${target}" was not found.`);

        const context = options.context || this.createIsolatedContext();
        context.controller = options.controller;
        context.detectElements(element, scope, options.controller, true);

        return context;
    }

    createIsolatedContext() {
        const isolated = Object.create(Object.getPrototypeOf(this));

        // shared (read-only after startup)
        isolated._services = this._services;
        isolated._directives = this._directives;
        isolated._controllers = this._controllers;
        isolated._paramCache = this._paramCache;

        // private to this mounted element
        isolated._events = new Map();
        isolated._reactive = new ReactiveEngine(isolated);

        return isolated;
    }

    // Remove every listener created through this context (call when the mounted element is removed from the page)
    destroy() {
        this._reactive.destroy();
        this._events.clear();
    }

    //#endregion

    //#region Scan Elements

    detectElements(element, scope, controller, isRoot = true, skipSelfDirection = "") {
        if (!element || !element.attributes)
            return;

        if (!isRoot && element.hasAttribute('b-controller'))
            return;

        const attrs = element.attributes;
        const directives = [];
        let isTerminal = false;

        // collect directives
        for (let i = 0; i < attrs.length; i++) {
            const attr = attrs[i];
            if (attr.name === skipSelfDirection) continue;

            const defFactory = this._directives[attr.name];
            if (defFactory) {
                const resolved = this._resolveDependencies(defFactory);
                const def = defFactory(...resolved);
                directives.push({ name: attr.name, value: attr.value, def });
            }
        }

        // compile directives (without mutation public DOM)
        if (directives.length > 0) {
            directives.sort((a, b) => (b.def.priority || 0) - (a.def.priority || 0));

            for (const dir of directives) {
                if (typeof dir.def.compile === "function") {
                    if (!dir.def.terminal) this.bindAttributes(element, scope);

                    const stop = dir.def.compile(
                        this._getAttributesObject(element),
                        element,
                        scope,
                        controller
                    );

                    if (dir.def.terminal) {
                        isTerminal = true;
                        break;
                    }

                    if (stop === false)
                        return;
                }
            }
        }
        else
            this.bindAttributes(element, scope);

        // The terminal only closes further traversal.
        if (isTerminal)
            return;
        else
            this._bindTextNodes(element, scope); // Now that the scope is valid -> interpolation

        const children = Array.from(element.children);
        for (const child of children) {
            this.detectElements(child, scope, controller, false);
        }
    }

    // Public: turns a text with {{ }} into the final text using `scope`.
    //   app.interpolate('/page?id={{ row.Id }}', scope)  ->  '/page?id=9'     (a missing value gives '')
    // Errors inside one expression never break the page.
    interpolate(template, scope) {
        const expressionService = this._services['expressionService'];

        return template.replace(BApp.INTERPOLATION, (_, expr) => {
            try {
                return expressionService.evaluateExpression(trim(expr), scope) ?? '';
            } catch (error) {
                console.error(`Interpolation "{{ ${trim(expr)} }}" failed:`, error);
                return '';
            }
        });
    }

    // Public: re-run `render` whenever any path used inside the {{ }} of `template` changes
    watchTemplate(template, scope, render) {
        const expressionService = this._services['expressionService'];
        const seen = new Set();
        const re = new RegExp(BApp.INTERPOLATION.source, 'g');
        let match;

        while ((match = re.exec(template))) {
            const paths = expressionService.extractPropertyPaths(trim(match[1])) ?? [];
            for (const path of paths) {
                if (seen.has(path)) continue;
                seen.add(path);
                this.listenTo(path, scope, render);
            }
        }
    }

    // Reactive text interpolation. Put b-once on an element to evaluate its {{ }} one time only.
    _bindTextNodes(element, scope) {
        const once = element.hasAttribute('b-once');

        Array.from(element.childNodes).forEach(node => {
            if (node.nodeType !== 3 /* TEXT_NODE */ || node.__b_tpl !== undefined) return;

            const template = node.nodeValue;
            if (template.indexOf('{{') < 0) return;     // fast path: no interpolation

            node.__b_tpl = template;                    // also prevents binding the same node twice

            const render = () => {
                const text = this.interpolate(template, scope);
                if (node.nodeValue !== text) node.nodeValue = text;
            };

            render();
            if (!once) this.watchTemplate(template, scope, render);
        });
    }

    // Reactive attribute interpolation (class="btn {{type}}", href="/p/{{id}}", ...).
    // Attributes that are directives (b-model, b-for, ...) are evaluated once: a directive has
    // already consumed its value and cannot be re-compiled.
    bindAttributes(element, scope) {
        const once = element.hasAttribute('b-once');

        for (const attr of Array.from(element.attributes)) {
            if (attr.value.indexOf('{{') < 0) continue;     // fast path

            const name = attr.name;
            const template = attr.value;
            const bound = element.__b_attrs || (element.__b_attrs = {});
            if (bound[name]) continue;                      // already bound (value may legitimately contain "{{")
            bound[name] = true;

            let prevClasses = null;

            const render = () => {
                const value = this.interpolate(template, scope);

                if (name === 'class' && prevClasses !== null) {
                    // diff instead of overwrite: keep classes that b-class added
                    const next = value.split(/\s+/).filter(Boolean);
                    for (const c of prevClasses) if (next.indexOf(c) < 0) element.classList.remove(c);
                    for (const c of next) element.classList.add(c);
                    prevClasses = next;
                } else if (name === 'style' && element.style) {
                    // keep the display value that b-show / b-hide manage
                    const display = element.style.display;
                    element.setAttribute('style', value);
                    if (display && !element.style.display) element.style.display = display;
                } else {
                    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
                    if (name === 'class') prevClasses = value.split(/\s+/).filter(Boolean);
                }
            };

            render();
            if (!once && !this._directives[name]) this.watchTemplate(template, scope, render);
        }
    }

    //#endregion

    //#region Reactive Data & Paths (forwarded to the ReactiveEngine)

    // Listen to a path ("a.b.c", "rows[0].name", "row[col.Name]").
    // callback(newValue, oldValue, ...args). Returns a function that removes the listener.
    listenTo(expr, scope, callback, ...args) {
        return this._reactive.listen(expr, scope, callback, args);
    }

    // Everything subscribed with `scope` (or a child of it) is removed when the returned function is called.
    createScopeLife(scope) {
        return this._reactive.createScopeLife(scope);
    }

    // Deep watch of an object (fires when children registered through linkParent change)
    watch(expr, scope, callback) {
        return this._reactive.watch(expr, scope, callback);
    }

    resolvePropReference(path, scope) {
        return this._reactive.resolvePropReference(path, scope);
    }

    // Write a value by path. Listeners are notified by the setter when the value really changes.
    updateModel(expr, value, scope) {
        this._reactive.updateModel(expr, value, scope);
    }

    // Manually tell listeners that `expr` changed (e.g. after mutating an object in place)
    notify(expr, scope) {
        this._reactive.notify(expr, scope);
    }

    notifyResolved(parent, key, force = true) {
        this._reactive.notifyResolved(parent, key, force);
    }

    linkParent(child, parent) {
        this._reactive.linkParent(child, parent);
    }

    //#endregion

    //#region Broadcasting Data

    on(eventName, callback) {
        if (!this._events.has(eventName))
            this._events.set(eventName, new Set());

        const listeners = this._events.get(eventName);
        listeners.add(callback);

        return () => listeners.delete(callback);
    }

    broadcast(eventName, ...args) {
        const listeners = this._events.get(eventName);
        if (!listeners) return;

        for (const callback of Array.from(listeners)) {
            try {
                callback(...args);
            } catch (error) {
                console.error(`Error in listener for "${eventName}":`, error);
            }
        }
    }

    clearListeners(eventName) {
        if (eventName)
            this._events.delete(eventName);
        else
            this._events.clear();
    }

    //#endregion

    //#region Private Methods

    _resolveDependencies(fn, context) {
        context = context ?? this;
        const paramNames = this._getParamNames(fn);
        return paramNames.map(name => name === 'app' ? context : this._services[name]);
    }

    // Parameter names are read from the function source once and cached.
    // If you ever minify with name mangling, declare `Fn.$inject = ['app', 'expressionService']` instead.
    _getParamNames(func) {
        if (func.$inject) return func.$inject;

        let names = this._paramCache.get(func);
        if (!names) {
            const fnStr = func.toString().replace(/\/\*[\s\S]*?\*\//g, '');
            names = fnStr.slice(fnStr.indexOf('(') + 1, fnStr.indexOf(')')).match(/([^\s,]+)/g) || [];
            this._paramCache.set(func, names);
        }
        return names;
    }

    _getAttributesObject(el) {
        return Array.from(el.attributes).reduce((acc, a) => {
            acc[a.name.replace(/^data-/, '')] = a.value;
            return acc;
        }, {});
    }

    //#endregion
}
