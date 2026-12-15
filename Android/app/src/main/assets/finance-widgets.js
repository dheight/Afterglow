'use strict';

window.AfterglowFinance = (() => {
  const registry = {
    stocks: { title: 'Stocks', icon: '▥', caption: 'Public delayed stock watchlist · Nasdaq', width: 380, height: 360 },
    treasury: { title: 'Treasury Yields', icon: '⌁', caption: 'Official daily U.S. Treasury yield curve', width: 370, height: 350 },
  };
  const symbolPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;
  const defaultSymbols = ['AAPL', 'AMD', 'AMZN', 'AVGO', 'CAT', 'COST', 'GOOGL', 'JPM', 'KO', 'LLY', 'MA', 'META', 'MSFT', 'NFLX', 'NVDA', 'ORCL', 'TSLA', 'V', 'WMT', 'XOM'];
  const previousDefaults = ['AAPL', 'MSFT', 'NVDA', 'SPY'];
  const number = (value, digits = 2) => Number.isFinite(value) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value) : '—';
  const money = (value) => Number.isFinite(value) ? new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: value < 1 ? 4 : 2 }).format(value) : '—';
  const percent = (value) => Number.isFinite(value) ? new Intl.NumberFormat(undefined, { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 }).format(value / 100) : '—';
  const timestamp = (value) => Number.isFinite(value) ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

  function render(content, widget, context) {
    if (widget.type === 'stocks') renderStocks(content, widget, context);
    else if (widget.type === 'treasury') renderTreasury(content, widget, context);
  }

  function createBase(content, context, title, subtitle) {
    const { node, button, labelButton } = context;
    const root = node('section', 'finance-dashboard');
    const toolbar = node('div', 'finance-toolbar');
    const source = node('span', 'widget-caption finance-source', subtitle);
    const refresh = button('↻', 'icon-button');
    labelButton(refresh, 'Refresh ' + title);
    const status = node('div', 'widget-caption finance-status');
    status.setAttribute('role', 'status');
    toolbar.append(source, refresh, status);
    const body = node('div', 'finance-body');
    root.append(toolbar, body);
    content.append(root);
    return { root, source, refresh, status, body, content, toolbar, ...context };
  }

  function renderStocks(content, widget, context) {
    const view = createBase(content, context, 'stock watchlist', 'Nasdaq · delayed');
    view.root.classList.add('finance-dashboard-stocks');
    view.body.classList.add('finance-body-stocks');
    const { node, button, api, save } = view;
    const config = widget.extra ??= {};
    const existingDefaults = Array.isArray(config.symbols) && config.symbols.length === previousDefaults.length &&
      config.symbols.every((symbol, index) => String(symbol).toUpperCase() === previousDefaults[index]);
    if (!Array.isArray(config.symbols) || existingDefaults) config.symbols = [...defaultSymbols];
    const symbols = () => [...new Set((Array.isArray(config.symbols) ? config.symbols : [])
      .map((item) => String(item).trim().toUpperCase()).filter((item) => symbolPattern.test(item)))].slice(0, 20);
    const filter = node('div', 'finance-tabs');
    filter.setAttribute('aria-label', 'Filter stocks');
    const list = node('div', 'finance-rows finance-stock-rows');
    view.body.append(list);
    let mode = 'watchlist';
    let rows = [];
    let unavailableSymbols = [];
    let requestNo = 0;
    let lastLoaded = 0;
    const filters = [['watchlist', 'Watchlist'], ['gainers', 'Gainers'], ['losers', 'Losers']];
    for (const [id, label] of filters) {
      const tab = button(label);
      tab.dataset.filter = id;
      tab.addEventListener('click', () => { mode = id; paint(); });
      filter.append(tab);
    }
    const addForm = node('form', 'finance-add-form');
    addForm.hidden = true;
    const ticker = node('input'); ticker.placeholder = 'Ticker'; ticker.maxLength = 10; ticker.setAttribute('aria-label', 'Add a stock ticker');
    const add = button('+'); add.type = 'submit';
    addForm.append(ticker, add);
    addForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = ticker.value.trim().toUpperCase();
      if (!symbolPattern.test(value)) { showStatus('Enter a valid ticker symbol.'); return; }
      const next = symbols();
      if (next.length >= 20 && !next.includes(value)) { showStatus('The watchlist supports up to 20 tickers.'); return; }
      if (!next.includes(value)) next.push(value);
      config.symbols = next; ticker.value = ''; addForm.hidden = true; showStatus(''); save(); void load();
    });
    const addToggle = button('+', 'icon-button');
    addToggle.setAttribute('aria-label', 'Add stock ticker');
    addToggle.addEventListener('click', () => {
      addForm.hidden = !addForm.hidden;
      if (!addForm.hidden) ticker.focus();
    });
    view.toolbar.insertBefore(filter, view.refresh);
    view.toolbar.insertBefore(addToggle, view.refresh);
    view.toolbar.insertBefore(addForm, view.refresh);

    function showStatus(text) {
      view.status.textContent = text;
      view.status.title = text;
      view.status.hidden = !text;
    }

    function paint() {
      for (const tab of filter.children) tab.setAttribute('aria-pressed', String(tab.dataset.filter === mode));
      const visible = mode === 'gainers' ? [...rows].filter((row) => row.change > 0).sort((a, b) => b.change - a.change)
        : mode === 'losers' ? [...rows].filter((row) => row.change < 0).sort((a, b) => a.change - b.change)
          : symbols().map((symbol) => rows.find((row) => row.symbol === symbol) ||
            (unavailableSymbols.includes(symbol) ? { symbol, unavailable: true } : null)).filter(Boolean);
      list.replaceChildren();
      if (!visible.length) { list.append(node('p', 'widget-caption', rows.length ? 'No stocks in this view.' : 'No quotes loaded for this watchlist.')); return; }
      for (const row of visible) {
        const item = node('div', 'finance-row finance-stock-row' + (row.unavailable ? ' finance-stock-row-unavailable' : ''));
        item.dataset.ticker = row.symbol;
        const name = node('span', 'finance-name', row.company || row.symbol);
        name.append(node('small', 'widget-caption', row.unavailable ? row.symbol + ' · quote unavailable' : row.symbol + (row.lastTrade ? ' · ' + row.lastTrade : '') + (row.stale ? ' · cached' : '')));
        const quote = node('span', 'finance-quote', row.unavailable ? '—' : money(row.price));
        quote.append(node('small', row.unavailable ? 'widget-caption' : row.change > 0 ? 'positive' : row.change < 0 ? 'negative' : 'widget-caption', row.unavailable ? 'Unavailable' : percent(row.change)));
        const remove = button('×', 'finance-remove');
        remove.setAttribute('aria-label', 'Remove ' + row.symbol);
        remove.addEventListener('click', (event) => {
          event.stopPropagation(); config.symbols = symbols().filter((symbol) => symbol !== row.symbol); save(); void load();
        });
        item.append(name, quote, remove);
        list.append(item);
      }
    }

    async function load() {
      const token = ++requestNo;
      lastLoaded = Date.now();
      view.refresh.disabled = true;
      if (!rows.length) showStatus('Loading public stock quotes…');
      try {
        const data = await api.fetchWidget('financeStocks', { symbols: symbols() });
        if (token !== requestNo) return;
        rows = Array.isArray(data.rows) ? data.rows : [];
        unavailableSymbols = Array.isArray(data.unavailable) ? data.unavailable.map((symbol) => String(symbol).toUpperCase()) : [];
        const unavailable = data.unavailable?.length ? ' · unavailable: ' + data.unavailable.join(', ') : '';
        showStatus((data.stale ? 'Cached · ' : '') + rows.length + '/' + symbols().length + ' · ' + timestamp(data.fetchedAt) + unavailable);
        paint();
      } catch (error) {
        if (token === requestNo) {
          unavailableSymbols = symbols().filter((symbol) => !rows.some((row) => row.symbol === symbol));
          showStatus(error?.message || 'Public stock quotes are unavailable.');
          paint();
        }
      } finally { if (token === requestNo) view.refresh.disabled = false; }
    }
    view.refresh.addEventListener('click', load);
    content.refreshIfStale = () => { if (Date.now() - lastLoaded >= 60 * 60 * 1000) void load(); };
    void load();
  }

  function renderTreasury(content, widget, context) {
    const view = createBase(content, context, 'Treasury yields', 'Daily · U.S. Treasury');
    view.body.classList.add('finance-body-treasury');
    const { node, api } = view;
    const graph = node('div', 'finance-yield-curve');
    const list = node('div', 'finance-rows');
    view.body.append(graph, list);
    let lastAttempt = 0;
    async function load() {
      lastAttempt = Date.now(); view.refresh.disabled = true;
      if (!list.children.length) { view.status.textContent = 'Loading…'; view.status.title = 'Loading daily yield curve…'; }
      try {
        const data = await api.fetchWidget('financeTreasury');
        if (!Array.isArray(data.rates) || !data.rates.length) throw new Error('Treasury returned no yield points.');
        view.status.textContent = (data.stale ? 'Cached · ' : '') + data.date;
        view.status.title = (data.stale ? 'Cached · ' : 'Daily par yields · ') + data.date + ' · indicative, interpolated rates';
        graph.replaceChildren(); list.replaceChildren();
        const usable = data.rates.filter((rate) => Number.isFinite(rate.yield));
        const low = Math.min(...usable.map((rate) => rate.yield)); const high = Math.max(...usable.map((rate) => rate.yield));
        for (const rate of usable) {
          const bar = node('div', 'finance-yield-point');
          const scale = high === low ? 100 : Math.max(10, (rate.yield - low) / (high - low) * 100);
          bar.style.setProperty('--yield-scale', scale + '%');
          bar.title = rate.tenor + ': ' + number(rate.yield, 3) + '%';
          bar.append(node('span', 'finance-yield-bar'), node('small', '', rate.tenor));
          graph.append(bar);
          const row = node('div', 'finance-row finance-readonly');
          const label = node('span', 'finance-name', rate.tenor);
          const value = node('span', 'finance-quote', number(rate.yield, 3) + '%');
          value.append(node('small', rate.change > 0 ? 'positive' : rate.change < 0 ? 'negative' : 'widget-caption',
            Number.isFinite(rate.change) ? (rate.change > 0 ? '+' : '') + number(rate.change * 100, 1) + ' bp' : '—'));
          row.append(label, value); list.append(row);
        }
      } catch (error) { view.status.textContent = error?.message || 'Treasury yields unavailable'; view.status.title = view.status.textContent; }
      finally { view.refresh.disabled = false; }
    }
    view.refresh.addEventListener('click', load);
    content.refreshIfStale = () => { if (Date.now() - lastAttempt > 6 * 60 * 60 * 1000) void load(); };
    void load();
  }

  return { registry, render };
})();
