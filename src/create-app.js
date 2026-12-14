// ----------------------------------------------------------------------------
//  create-app.js - "batteries included" app: BApp + the generic services and directives.
//
//  BApp alone is empty (it needs expressionService to work). createBApp() gives a ready app:
//      const app = createBApp();
//      app.mount('#app', scope);
//  Add your own parts afterwards with app.service / directive / filter / function / use.
//  Nothing here knows about any business (modules, API, paging ...).
// ----------------------------------------------------------------------------

import { BApp } from './app.js';

import { GlobalService } from './services/global.service.js';
import { ExpressionService } from './services/expression.service.js';
import { DateService } from './services/date.service.js';

import { BindModel } from './directives/data/b-model.directive.js';
import { BindText } from './directives/data/b-text.directive.js';
import { BindHtml } from './directives/data/b-html.directive.js';
import { BindElement } from './directives/data/b-element.directive.js';
import { BindDate } from './directives/data/b-date.directive.js';
import { BindLink } from './directives/data/b-link.directive.js';
import { BindClass } from './directives/conditional/b-class.directive.js';
import { BindStyle } from './directives/conditional/b-style.directive.js';
import { BindIf } from './directives/conditional/b-if.directive.js';
import { BindShow } from './directives/conditional/b-show.directive.js';
import { BindHide } from './directives/conditional/b-hide.directive.js';
import { BindDisabled } from './directives/conditional/b-disabled.directive.js';
import { BindReadonly } from './directives/conditional/b-readonly.directive.js';
import { BindMaxLength } from './directives/conditional/b-maxlength.directive.js';
import { BindFor } from './directives/list/b-for.directive.js';
import { BindClick } from './directives/events/b-click.directive.js';
import { BindChange } from './directives/events/b-change.directive.js';

export function createBApp() {
    const app = new BApp();

    // services (expressionService must come before dateService)
    app.service('globalService', GlobalService);
    app.service('expressionService', ExpressionService);
    app.service('dateService', DateService);

    // directives
    app.directive('b-model', BindModel);
    app.directive('b-text', BindText);
    app.directive('b-html', BindHtml);
    app.directive('b-element', BindElement);
    app.directive('b-date', BindDate);
    app.directive('b-link', BindLink);
    app.directive('b-class', BindClass);
    app.directive('b-style', BindStyle);
    app.directive('b-if', BindIf);
    app.directive('b-show', BindShow);
    app.directive('b-hide', BindHide);
    app.directive('b-disabled', BindDisabled);
    app.directive('b-readonly', BindReadonly);
    app.directive('b-maxlength', BindMaxLength);
    app.directive('b-for', BindFor);
    app.directive('b-click', BindClick);
    app.directive('b-change', BindChange);

    return app;
}
