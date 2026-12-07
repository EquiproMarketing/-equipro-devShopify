class CartDrawer {
    constructor() {
      this.drawer = document.getElementById('CartDrawer');
      this.overlay = document.getElementById('CartDrawerOverlay');
      this.closeBtn = document.getElementById('CartDrawerClose');
      this.continueBtn = document.getElementById('CartDrawerContinue');

      this.pending = false;
      this.unsynced = false;
      this.refreshVersion = 0;
      this.checkoutSubmitting = false;
      this.init();
    }

    init() {
      if (this.closeBtn) this.closeBtn.addEventListener('click', () => this.close());
      if (this.overlay) this.overlay.addEventListener('click', () => this.close());


      this.bindEvents();
      window.addEventListener('pageshow', () => { this.checkoutSubmitting = false; });
    }

    focusableElements() {
      return [...this.drawer.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]')]
        .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert], [hidden]') && element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
    }

    focusInside(preferred) {
      const elements = this.focusableElements();
      (elements.includes(preferred) ? preferred : elements.includes(this.closeBtn) ? this.closeBtn : elements[0] || this.drawer).focus({ preventScroll: true });
    }

    open(trigger = this.pendingTrigger || document.activeElement) {
      if (document.querySelector('#QuoteModal.is-open')) return;
      if (this.drawer && this.overlay) {
        if (this.drawer.classList.contains('is-open')) return;
        this.returnFocus = trigger && !this.drawer.contains(trigger) ? trigger : null;
        this.previousOverflow = document.body.style.overflow;
        this.previousTabIndex = this.drawer.getAttribute('tabindex');
        this.drawer.setAttribute('tabindex', '-1');
        this.drawer.classList.add('is-open');
        this.drawer.setAttribute('aria-hidden', 'false');
        this.drawer.removeAttribute('inert');
        this.overlay.classList.add('is-active');
        document.body.style.overflow = 'hidden';
        this.focusListeners = new AbortController();
        const options = { capture: true, signal: this.focusListeners.signal };
        document.addEventListener('keydown', event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close();
          } else if (event.key === 'Tab') {
            const elements = this.focusableElements();
            const index = elements.indexOf(document.activeElement);
            if (!elements.length || index === -1 || (event.shiftKey ? index === 0 : index === elements.length - 1)) {
              event.preventDefault();
              this.focusInside(event.shiftKey ? elements[elements.length - 1] : elements[0]);
            }
          }
        }, options);
        document.addEventListener('focusin', event => {
          if (document.querySelector('#QuoteModal.is-open')) this.close(false);
          else if (!this.drawer.contains(event.target)) this.focusInside();
        }, options);
        this.focusInside();
      }
    }

    close(restoreFocus = true) {
      if (this.drawer && this.overlay && this.drawer.classList.contains('is-open')) {
        this.focusListeners?.abort();
        this.focusListeners = null;
        this.drawer.classList.remove('is-open');
        this.overlay.classList.remove('is-active');
        if (!document.querySelector('#QuoteModal.is-open')) {
          document.body.style.overflow = this.previousOverflow;
          if (restoreFocus) {
            const usable = element => element?.isConnected && !element.matches(':disabled') && !element.closest('[inert], [hidden]') && element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
            const fallback = [...document.querySelectorAll('a[href]')].find(element => !this.drawer.contains(element) && usable(element) && new URL(element.href).pathname === window.Shopify.routes.root + 'cart');
            const target = usable(this.returnFocus) ? this.returnFocus : fallback;
            if (target) target.focus({ preventScroll: true });
            else {
              const main = document.querySelector('main, #MainContent') || document.body;
              const tabIndex = main.getAttribute('tabindex');
              main.setAttribute('tabindex', '-1');
              main.focus({ preventScroll: true });
              if (tabIndex === null) main.removeAttribute('tabindex'); else main.setAttribute('tabindex', tabIndex);
            }
          }
        }
        this.returnFocus = null;
        this.drawer.setAttribute('aria-hidden', 'true');
        this.drawer.setAttribute('inert', '');
        if (this.previousTabIndex === null) this.drawer.removeAttribute('tabindex');
        else this.drawer.setAttribute('tabindex', this.previousTabIndex);
      }
    }

    bindEvents() {
      document.addEventListener('click', (e) => {
        if (e.target.closest('#CartDrawerContinue')) this.close();
        if (e.target.closest('#CartFeedbackRetry')) this.run(() => this.refreshDrawer(), true);
        // Cart-page controls share the same transaction/recovery owner as the drawer.
        const pageControl = e.target.closest('.js-qty-change, .js-remove-cart-item');
        const page = document.getElementById('main-cart-container');
        if (pageControl && page?.contains(pageControl)) {
          e.preventDefault();
          if (pageControl.disabled || this.pending || this.unsynced) return;
          const { key, action } = pageControl.dataset;
          if (!key) return;
          if (pageControl.classList.contains('js-remove-cart-item')) {
            this.updateQuantity(key, 0, pageControl.closest('[data-line-item-key]'));
          } else {
            const input = pageControl.parentElement.querySelector('input[type="number"]');
            const quantity = input?.value.trim() ? Number(input.value) : NaN;
            if (!Number.isSafeInteger(quantity) || quantity < 1 || !['plus', 'minus'].includes(action)) {
              this.feedback(this.errorMessage());
              return;
            }
            this.updateQuantity(key, quantity + (action === 'plus' ? 1 : -1), pageControl.closest('[data-line-item-key]'), quantity);
          }
          return;
        }
        // Modificar cantidad (+ / -)
        if (e.target.classList.contains('js-qty-btn')) {
          const key = e.target.getAttribute('data-key');
          const action = e.target.getAttribute('data-action');
          const input = e.target.parentElement.querySelector('.js-qty-input');
          const current = input.value.trim() ? Number(input.value) : NaN;
          if (!['plus', 'minus'].includes(action)) return;
          this.updateQuantity(key, current + (action === 'plus' ? 1 : -1), input.closest('.cart-drawer-item'), current);
        }

        // Eliminar producto
        if (e.target.classList.contains('js-remove-item')) {
          const key = e.target.getAttribute('data-key');
          this.updateQuantity(key, 0, e.target.closest('.cart-drawer-item'));
        }
      });
      document.addEventListener('change', e => {
        if (e.target.matches('.js-qty-input')) this.updateQuantity(e.target.dataset.key, e.target.value === '' ? NaN : Number(e.target.value), e.target.closest('.cart-drawer-item'));
      });
      document.addEventListener('submit', e => {
        if (e.target.id === 'CartDrawerCheckout') {
          if (e.defaultPrevented || this.pending || this.unsynced || this.checkoutSubmitting) {
            e.preventDefault();
            return;
          }
          this.checkoutSubmitting = true;
          return; // Shopify handles the localized native cart POST.
        }
        const url = new URL(e.target.action, window.location.href);
        if ((this.pending || this.unsynced) && url.origin === window.location.origin && [window.Shopify.routes.root + 'cart/add', window.Shopify.routes.root + 'cart'].includes(url.pathname)) e.preventDefault();
      });
    }

    feedback(message) {
      const region = document.getElementById('CartFeedback');
      if (region) { region.textContent = message; region.hidden = !message; }
      const retry = document.getElementById('CartFeedbackRetry');
      if (retry) retry.hidden = !this.unsynced;
    }

    errorMessage(kind = 'error') {
      return document.getElementById('CartFeedback')?.dataset[kind] || 'Unable to update cart.';
    }

    async request(url, options = {}) {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000), ...options, headers: { Accept: 'application/json', ...options.headers } });
      let data;
      try { data = await response.json(); } catch { throw new Error(this.errorMessage()); }
      if (!response.ok) {
        const errors = data?.errors && typeof data.errors === 'object' ? Object.values(data.errors).flat().filter(value => typeof value === 'string').join(' ') : data?.errors;
        const message = [data?.description, data?.message, errors].find(value => typeof value === 'string' && value.trim());
        const error = new Error(message || this.errorMessage());
        error.status = response.status;
        throw error;
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(this.errorMessage());
      return data;
    }

    async run(work, recovery = false, confirmsChange, currency) {
      if (this.pending || (this.unsynced && !recovery)) return false;
      this.pending = true;
      this.refreshVersion += 1;
      this.pendingTrigger = document.activeElement;
      const page = document.getElementById('main-cart-container');
      const row = this.pendingTrigger?.closest('[data-line-item-key]');
      if (page?.contains(row)) {
        this.pageFocusRequest = {
          trigger: this.pendingTrigger, key: row.dataset.lineItemKey,
          tagName: this.pendingTrigger.tagName, action: this.pendingTrigger.dataset.action,
          remove: this.pendingTrigger.classList.contains('js-remove-cart-item'), cancelled: false
        };
      } else if (!recovery || this.pendingTrigger?.id !== 'CartFeedbackRetry') this.pageFocusRequest = null;
      const intent = this.pageFocusRequest;
      const trackFocus = event => {
        if (intent && event.target !== intent.trigger && event.target !== document.body && event.target.id !== 'CartFeedbackRetry') intent.cancelled = true;
      };
      document.addEventListener('focusin', trackFocus);
      this.feedback('');
      const controls = [...document.querySelectorAll('.js-add-to-cart-btn, .js-qty-btn, .js-remove-item, .js-qty-input, .js-qty-change, .js-remove-cart-item, #CartFeedbackRetry, button[name="checkout"]')].filter(control => !control.disabled);
      controls.forEach(control => { control.disabled = true; });
      try {
        const cart = await work();
        if (cart === false) return false; // Caller reconciled and requested a fresh user action.
        if (confirmsChange && !confirmsChange(cart)) {
          this.feedback(this.errorMessage());
          return false;
        }
        this.feedback('');
        return true;
      }
      catch (error) {
        this.unsynced = true;
        if (currency) this.unverifiedCurrency = currency;
        if (!recovery) {
          let recoveredCart;
          try { recoveredCart = await this.refreshDrawer({ currency }); } catch {}
          if (recoveredCart && !this.unsynced && confirmsChange?.(recoveredCart)) {
            this.feedback('');
            return true;
          }
        }
        this.feedback(this.unsynced ? this.errorMessage('refreshError') : error.message || this.errorMessage());
        return false;
      } finally {
        document.removeEventListener('focusin', trackFocus);
        if (!this.unsynced) this.pageFocusRequest = null;
        controls.forEach(control => { if (control.isConnected) control.disabled = false; });
        this.syncPageCheckout();
        if (this.unsynced && intent && !intent.cancelled && document.activeElement === document.body &&
            intent.trigger.isConnected && !intent.trigger.disabled && !this.drawer?.classList.contains('is-open')) {
          intent.trigger.focus({ preventScroll: true });
        }
        this.pending = false;
        this.pendingTrigger = null;
      }
    }

    syncPageCheckout() {
      const checkout = document.querySelector('#main-cart-form button[name="checkout"]');
      if (this.pageCheckoutLock && (this.pageCheckoutLock !== checkout || !this.unsynced)) {
        this.pageCheckoutLock.disabled = false;
        this.pageCheckoutLock = null;
      }
      if (this.unsynced && checkout && !checkout.disabled) {
        checkout.disabled = true;
        this.pageCheckoutLock = checkout;
      }
    }

    updateQuantity(key, quantity, origin, observedQuantity) {
      if (!Number.isSafeInteger(quantity) || quantity < 0) { this.feedback(this.errorMessage()); return Promise.resolve(false); }
      const { country, routes, currency: marketCurrency } = window.Shopify;
      const root = routes.root;
      const currency = marketCurrency?.active;
      const sameMarket = () => window.Shopify.routes.root === root && window.Shopify.country === country &&
        window.Shopify.currency?.active === currency;
      let acknowledged;
      const confirmsChange = cart => acknowledged && sameMarket() && cart.currency === currency &&
        cart.items.length === acknowledged.size && cart.items.every(item => acknowledged.get(item.key) === item.quantity);

      return this.run(async () => {
        const pageRow = origin?.hasAttribute('data-line-item-key');
        const rows = pageRow ? document.querySelectorAll('#main-cart-container [data-line-item-key]') :
          this.drawer.querySelectorAll('#CartDrawerBody .cart-drawer-item');
        const targets = [...rows].filter(row => (pageRow ? row.dataset.lineItemKey : row.dataset.key) === key);
        const row = targets[0];
        const originalQuantity = Number(row?.querySelector('input[type="number"]')?.defaultValue);
        const validIntent = targets.length === 1 && (!origin || origin === row) &&
          Number.isSafeInteger(originalQuantity) && originalQuantity > 0 &&
          (observedQuantity === undefined || observedQuantity === originalQuantity);

        const subtotals = [document.getElementById('CartDrawerSubtotal')];
        if (document.getElementById('main-cart-container')) subtotals.push(document.getElementById('cart-subtotal'));
        const displayedTotals = subtotals.map(element => element?.textContent.trim() || '');
        const version = this.refreshVersion;
        const before = await this.request(root + 'cart.js', { cache: 'no-store' });
        const state = this.cartState(before);
        if (version !== this.refreshVersion || !sameMarket() || !country || !currency || before.currency !== currency ||
            !Number.isSafeInteger(before.total_price) || before.total_price < 0) throw new Error(this.errorMessage());
        const canApply = validIntent && row.isConnected && state.lines.get(key) === originalQuantity &&
          displayedTotals.every(text => this.subtotalMatches(text, before));
        if (!canApply || !this.renderedLinesMatch(state)) {
          // Replace inconsistent HTML from the same validated read; do not repeat the cart GET.
          await this.#renderCart(before, version, currency);
          if (!canApply || !sameMarket()) {
            this.feedback(document.documentElement.lang.toLowerCase().startsWith('fr')
              ? 'Le panier a changé. Vérifiez-le et refaites votre modification.'
              : 'Your cart changed. Review it and make your change again.');
            return false;
          }
        }

        // change.js can acknowledge the operation with zero-quantity historical rows.
        // Only the subsequent strict read and rendered sections may confirm the outcome.
        await this.request(root + 'cart/change.js', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: key, quantity })
        });
        if (quantity === 0) state.lines.delete(key); else state.lines.set(key, quantity);
        acknowledged = state.lines;
        return this.refreshDrawer({ currency });
      }, false, confirmsChange, currency);
    }

    renderedLinesMatch(state) {
      const count = document.getElementById('CartDrawerCount')?.textContent.trim();
      if (count !== '(' + state.count + ')') return false;
      try {
        this.validateLines(this.drawer.querySelectorAll('#CartDrawerBody .cart-drawer-item'), state, 'key', '.js-qty-input', 'defaultValue');
        const page = document.getElementById('main-cart-container');
        if (page) this.validateLines(page.querySelectorAll('[data-line-item-key]'), state, 'lineItemKey', 'input[type="number"]', 'defaultValue');
        return true;
      } catch { return false; }
    }

    cartState(cart) {
      const failed = () => new Error(this.errorMessage('refreshError'));
      if (!Array.isArray(cart.items) || !Number.isSafeInteger(cart.item_count)) throw failed();
      const lines = new Map();
      let count = 0;
      for (const item of cart.items) {
        const { key, quantity } = item ?? {};
        if (typeof key !== 'string' || !key || lines.has(key) || !Number.isSafeInteger(quantity) || quantity < 1) throw failed();
        lines.set(key, quantity);
        count += quantity;
      }
      if (count !== cart.item_count) throw failed();
      return { lines, count };
    }

    validateLines(rows, state, keyField, inputSelector, valueField = 'value') {
      const remaining = new Map(state.lines);
      const failed = () => new Error(this.errorMessage('refreshError'));
      for (const row of rows) {
        const key = row.dataset[keyField];
        const quantity = Number(row.querySelector(inputSelector)?.[valueField]);
        if (!remaining.has(key) || remaining.get(key) !== quantity) throw failed();
        remaining.delete(key);
      }
      if (remaining.size) throw failed();
    }

    validatePageSection(section, sectionId, state) {
      const failed = () => new Error(this.errorMessage('refreshError'));
      if (typeof section !== 'string') throw failed();
      const html = new DOMParser().parseFromString(section, 'text/html');
      const page = html.getElementById('main-cart-container');
      if (!page || page.dataset.cartSectionId !== sectionId) throw failed();
      const pageForm = page.querySelector('#main-cart-form');
      const empty = page.querySelector('[data-cart-empty]');
      if (state.count === 0 ? pageForm || !empty : !pageForm?.querySelector('#cart-subtotal') || empty) throw failed();
      this.validateLines(page.querySelectorAll('[data-line-item-key]'), state, 'lineItemKey', 'input[type="number"]');
      return page;
    }

    subtotalMatches(text, cart) {
      // Both supported markets use two decimal places. Shopify renders the currency code
      // with the shop's money format; whitespace and symbol placement vary by language.
      const compact = text.replace(/\s/g, '');
      const match = /^(?:\$)?([0-9.,]+)(?:\$)?([A-Z]{3})$/.exec(compact);
      if (!match || match[2] !== cart.currency) return false;
      return ['en-CA', 'fr-CA'].some(locale => [true, false].some(useGrouping =>
        (cart.total_price / 100).toLocaleString(locale, {
          minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping
        }).replace(/\s/g, '') === match[1]));
    }

    async refreshDrawer({ currency = this.unverifiedCurrency } = {}) {
      const version = ++this.refreshVersion;
      const cart = await this.request(window.Shopify.routes.root + 'cart.js', { cache: 'no-store' });
      return this.#renderCart(cart, version, currency);
    }

    async #renderCart(cart, version, currency) {
      const url = new URL(window.location.href);
      const page = document.getElementById('main-cart-container');
      const pageSection = page?.dataset.cartSectionId;
      if (page && !pageSection) throw new Error(this.errorMessage('refreshError'));
      if (version !== this.refreshVersion) throw new Error(this.errorMessage('refreshError'));
      const state = this.cartState(cart);
      if (currency && (cart.currency !== currency || window.Shopify.currency?.active !== currency ||
          !Number.isSafeInteger(cart.total_price) || cart.total_price < 0)) throw new Error(this.errorMessage('refreshError'));
      url.searchParams.set('sections', pageSection ? 'cart-drawer,' + pageSection : 'cart-drawer');
      // Request section rendering, rather than the cart/product JSON representation.
      const sections = await this.request(url.toString(), { cache: 'no-store', headers: { Accept: 'text/html' } });
      if (version !== this.refreshVersion || (currency && window.Shopify.currency?.active !== currency)) throw new Error(this.errorMessage('refreshError'));
      if (typeof sections['cart-drawer'] !== 'string') throw new Error(this.errorMessage('refreshError'));
      const html = new DOMParser().parseFromString(sections['cart-drawer'], 'text/html');
      const newBody = html.getElementById('CartDrawerBody');
      const newCount = html.getElementById('CartDrawerCount');
      const newFooter = html.getElementById('CartDrawerFooter');
      const body = document.getElementById('CartDrawerBody');
      const count = document.getElementById('CartDrawerCount');
      const footer = document.getElementById('CartDrawerFooter');
      if (!newBody || !newCount || !body || !count || !this.drawer) throw new Error(this.errorMessage('refreshError'));
      const renderedCount = Number(newCount.textContent.trim().match(/^\((\d+)\)$/)?.[1]);
      const empty = newBody.querySelector('.cart-drawer__empty');
      if (renderedCount !== state.count ||
          (state.count === 0 ? !empty || newFooter : empty || !newFooter?.querySelector('#CartDrawerSubtotal'))) {
        throw new Error(this.errorMessage('refreshError'));
      }
      this.validateLines(newBody.querySelectorAll('.cart-drawer-item'), state, 'key', '.js-qty-input');
      let newPage;
      const active = document.activeElement;
      const currentPageFocus = page?.contains(active) ? active : null;
      const savedFocus = this.pageFocusRequest;
      const restoreSaved = savedFocus && !savedFocus.cancelled && !this.drawer.classList.contains('is-open') &&
        (active === document.body || active === savedFocus.trigger || active?.id === 'CartFeedbackRetry');
      const pageFocus = this.drawer.classList.contains('is-open') ? null : currentPageFocus ? {
        key: currentPageFocus.closest('[data-line-item-key]')?.dataset.lineItemKey,
        tagName: currentPageFocus.tagName, action: currentPageFocus.dataset.action,
        remove: currentPageFocus.classList.contains('js-remove-cart-item')
      } : restoreSaved ? savedFocus : null;
      if (page) newPage = this.validatePageSection(sections[pageSection], pageSection, state);
      if (state.count) {
        const subtotal = newFooter.querySelector('#CartDrawerSubtotal').textContent.trim();
        if (!subtotal || (currency && !this.subtotalMatches(subtotal, cart)) || (newPage && newPage.querySelector('#cart-subtotal').textContent.trim() !== subtotal)) {
          throw new Error(this.errorMessage('refreshError'));
        }
      }
      const focused = this.drawer.contains(document.activeElement) ? document.activeElement : null;
      body.innerHTML = newBody.innerHTML;
      count.textContent = newCount.textContent;
      if (footer) { if (newFooter) footer.replaceWith(newFooter); else footer.remove(); }
      else if (newFooter) body.after(newFooter);
      document.querySelectorAll('.site-header__cart-count').forEach(badge => { badge.textContent = newCount.textContent.replace(/[()]/g, '').trim(); });
      if (this.drawer.classList.contains('is-open') && (!this.drawer.contains(document.activeElement) || document.activeElement.matches(':disabled'))) {
        const replacement = focused && this.focusableElements().find(element =>
          (focused.id && element.id === focused.id) ||
          (focused.dataset.key && element.dataset.key === focused.dataset.key && element.tagName === focused.tagName && element.dataset.action === focused.dataset.action) ||
          (focused.tagName === 'A' && element.tagName === 'A' && element.getAttribute('href') === focused.getAttribute('href')));
        this.focusInside(replacement);
      }
      if (page) {
        page.innerHTML = newPage.innerHTML;
        if (pageFocus) {
          const row = [...page.querySelectorAll('[data-line-item-key]')].find(item => item.dataset.lineItemKey === pageFocus.key);
          const replacement = row && [...row.querySelectorAll('button, input, a')].find(item =>
            !item.disabled && item.tagName === pageFocus.tagName && item.dataset.action === pageFocus.action &&
            (pageFocus.tagName !== 'BUTTON' || item.classList.contains('js-remove-cart-item') === pageFocus.remove));
          if (replacement) replacement.focus({ preventScroll: true });
          else {
            page.setAttribute('tabindex', '-1');
            page.focus({ preventScroll: true });
          }
        }
      }
      this.unsynced = false;
      this.unverifiedCurrency = null;
      this.syncPageCheckout();
      if (typeof CustomEvent === 'function') {
        const groupedLines = cart.items.flatMap(item => {
          const props = item.properties;
          if (!props?._equipro_configuration_id) return [];
          return [{
            key: item.key, variantId: item.variant_id, sku: item.sku, quantity: item.quantity,
            configurationId: props._equipro_configuration_id, version: props._equipro_configuration_version,
            role: props._equipro_configuration_role, ruleId: props._equipro_rule_id, perUnit: props._equipro_units_per_equipment
          }];
        });
        document.dispatchEvent(new CustomEvent('cart:reconciled', {
          detail: { authoritative: true, currency: cart.currency, groupedLines }
        }));
      }
      return cart;
    }

  }

  // Inicializar globalmente para poder invocarlo desde los botones de Add to Cart
  window.cartDrawer = new CartDrawer();

  document.addEventListener('DOMContentLoaded', () => {
    // Solo intercepta clics en /cart si vienen de enlaces fuera de la página de carrito activa
    const isCartPage = window.location.pathname.includes('/cart');

    if (!isCartPage) {
      const cartLinks = document.querySelectorAll('a[href="/cart"], a[href*="/cart"]');
      cartLinks.forEach(link => {
        if (!link.closest('#CartDrawer')) {
          link.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.cartDrawer) window.cartDrawer.open();
          });
        }
      });
    }
  });
