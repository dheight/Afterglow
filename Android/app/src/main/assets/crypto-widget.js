'use strict';

window.AfterglowCrypto = (() => {
  const price = (value) => new Intl.NumberFormat(undefined, {
    style: 'currency', currency: 'USD', maximumFractionDigits: value < .01 ? 8 : value < 1 ? 4 : 2,
  }).format(value);
  const percent = (value) => value === null ? '—' : new Intl.NumberFormat(undefined, {
    style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2,
  }).format(value / 100);
  const date = (timestamp) => new Date(timestamp).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  const storageKey = 'afterglow.crypto-market.v1';
  const snapshotMaxAge = 24 * 60 * 60 * 1000;

  function readSnapshot() {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey));
      if (!Array.isArray(value?.rows) || value.rows.length < 1 || !Number.isFinite(value.fetchedAt) ||
          Date.now() - value.fetchedAt > snapshotMaxAge) return null;
      return { ...value, stale: true };
    } catch {
      return null;
    }
  }

  function render(content, widget, { node, button, api, labelButton, friendlyError, save }) {
    const config = widget.extra ??= {};
    const watchlist = new Set(Array.isArray(config.cryptoWatchlist) ? config.cryptoWatchlist : []);
    const root = node('section', 'crypto-dashboard');
    const toolbar = node('div', 'crypto-toolbar');
    const source = node('span', 'widget-caption', 'Top 50 by market cap · USD');
    const refresh = button('↻', 'icon-button');
    labelButton(refresh, 'Refresh crypto markets');
    const status = node('div', 'widget-caption');
    status.classList.add('crypto-status');
    status.setAttribute('role', 'status');
    const tabs = node('div', 'crypto-tabs');
    tabs.setAttribute('aria-label', 'Sort crypto markets');
    const list = node('div', 'crypto-rows');
    const chart = node('section', 'crypto-detail');
    chart.hidden = true;
    toolbar.append(source, tabs, refresh, status);
    root.append(toolbar, list, chart);
    content.append(root);

    let market = readSnapshot();
    let mode = 'market';
    let selection;
    let chartRequest = 0;
    let lastAttempt = 0;
    const filters = [['market', 'Market'], ['gainers', 'Gainers'], ['losers', 'Losers'], ['watchlist', 'Watchlist']];

    for (const [id, text] of filters) {
      const tab = button(text);
      tab.dataset.cryptoFilter = id;
      tab.addEventListener('click', () => {
        mode = id;
        paintMarket();
      });
      tabs.append(tab);
    }

    function marketStatus(snapshot, message) {
      source.textContent = snapshot ? snapshot.provider + ' · Top ' + snapshot.universe : 'Top 50 · USD';
      source.title = snapshot ? snapshot.provider + ' · Top ' + snapshot.universe + ' by market cap · USD' : 'Top 50 by market cap · USD';
      status.textContent = message || (snapshot ? (snapshot.stale ? 'Cached · ' : 'Updated · ') + date(snapshot.fetchedAt) : '');
      status.title = message || (snapshot ? (snapshot.stale ? 'Cached prices from ' : 'Market data updated ') + date(snapshot.fetchedAt) : '');
      status.hidden = !status.textContent;
    }

    function paintMarket() {
      for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.cryptoFilter === mode));
      if (!market) return;
      let rows = market.rows;
      if (mode === 'gainers') rows = rows.filter((asset) => asset.change > 0).sort((a, b) => b.change - a.change);
      if (mode === 'losers') rows = rows.filter((asset) => asset.change < 0).sort((a, b) => a.change - b.change);
      if (mode === 'watchlist') rows = rows.filter((asset) => watchlist.has(market.provider + ':' + asset.id));
      const visible = rows.slice(0, mode === 'market' || mode === 'watchlist' ? 20 : 10);
      list.replaceChildren();
      if (!visible.length) {
        const empty = { gainers: 'No gainers in this snapshot.', losers: 'No losers in this snapshot.',
          watchlist: 'Open a chart and select the star to watch an asset.' };
        list.append(node('p', 'widget-caption', empty[mode] || 'No assets in this snapshot.'));
        return;
      }
      for (const asset of visible) {
        const row = button('', 'crypto-row');
        row.dataset.cryptoAsset = asset.id;
        labelButton(row, 'Show price chart for ' + asset.name);
        const name = node('span', 'crypto-name', asset.name);
        name.append(node('small', 'widget-caption', asset.symbol + ' · #' + asset.rank));
        const value = node('span', 'crypto-value', price(asset.price));
        value.append(node('small', asset.change > 0 ? 'positive' : asset.change < 0 ? 'negative' : 'widget-caption', percent(asset.change)));
        row.append(name, value);
        row.addEventListener('click', () => openChart(asset, market.provider));
        list.append(row);
      }
    }

    async function refreshMarkets() {
      if (refresh.disabled) return;
      lastAttempt = Date.now();
      refresh.disabled = true;
      if (!market) marketStatus(null, 'Loading market prices…');
      try {
        if (!api?.fetchWidget) throw new Error('Desktop data service unavailable.');
        const next = await api.fetchWidget('cryptoMarkets');
        if (!Array.isArray(next?.rows)) throw new Error('Market data was incomplete.');
        market = next;
        if (!market.stale) {
          try { localStorage.setItem(storageKey, JSON.stringify(market)); } catch { /* Optional snapshot. */ }
        }
        marketStatus(market);
        paintMarket();
      } catch (error) {
        marketStatus(market && { ...market, stale: true }, market ? 'Cached prices from ' + date(market.fetchedAt) :
          friendlyError(error, 'Crypto markets are temporarily unavailable.'));
      } finally {
        refresh.disabled = false;
      }
    }

    function openChart(asset, provider) {
      selection = { asset, provider };
      tabs.hidden = refresh.hidden = status.hidden = list.hidden = true;
      chart.hidden = false;
      const heading = node('div', 'crypto-chart-heading');
      const back = button('←', 'icon-button');
      labelButton(back, 'Back to crypto markets');
      const watchKey = provider + ':' + asset.id;
      const watch = button('', 'icon-button crypto-watch');
      const syncWatch = () => {
        const active = watchlist.has(watchKey);
        watch.textContent = active ? '★' : '☆';
        watch.setAttribute('aria-pressed', String(active));
        labelButton(watch, active ? 'Remove ' + asset.name + ' from watchlist' : 'Watch ' + asset.name);
      };
      watch.addEventListener('click', () => {
        if (!watchlist.delete(watchKey)) watchlist.add(watchKey);
        config.cryptoWatchlist = [...watchlist];
        save();
        syncWatch();
        if (mode === 'watchlist') paintMarket();
      });
      syncWatch();
      heading.append(back, node('strong', '', asset.name + ' · ' + asset.symbol), watch);
      const ranges = node('div', 'crypto-tabs');
      ranges.setAttribute('aria-label', 'Price history range');
      const state = node('div', 'widget-caption');
      state.setAttribute('role', 'status');
      const plot = node('div', 'crypto-plot');
      chart.replaceChildren(heading, ranges, state, plot);
      const load = async (days) => {
        const request = ++chartRequest;
        for (const range of ranges.children) range.setAttribute('aria-pressed', String(Number(range.dataset.cryptoRange) === days));
        state.textContent = 'Loading price history…';
        plot.replaceChildren();
        try {
          const result = await api.fetchWidget('cryptoChart', { id: asset.id, provider, days });
          if (request !== chartRequest || !selection) return;
          const prices = result.prices;
          if (!Array.isArray(prices) || prices.length < 2) throw new Error('No price history is available for this range.');
          state.textContent = result.stale ? 'Cached ' + provider + ' history from ' + date(result.fetchedAt) : provider + ' · USD price history';
          renderChart(plot, prices, asset.symbol, node);
        } catch (error) {
          if (request === chartRequest) state.textContent = friendlyError(error, 'Price history is unavailable for this range.');
        }
      };
      for (const days of [1, 7, 30]) {
        const range = button(days + 'D');
        range.dataset.cryptoRange = String(days);
        range.addEventListener('click', () => void load(days));
        ranges.append(range);
      }
      back.addEventListener('click', () => {
        const prior = selection?.asset.id;
        selection = undefined;
        chartRequest++;
        chart.hidden = true;
        chart.replaceChildren();
        tabs.hidden = list.hidden = false;
        refresh.hidden = false;
        marketStatus(market);
        const restored = [...list.children].find((row) => row.dataset.cryptoAsset === prior);
        (restored || tabs.firstElementChild).focus();
      });
      back.focus();
      void load(1);
    }

    refresh.addEventListener('click', refreshMarkets);
    content.refreshIfStale = () => {
      if (Date.now() - lastAttempt >= 300000) void refreshMarkets();
    };
    if (market) marketStatus(market);
    paintMarket();
    void refreshMarkets();
  }

  function renderChart(plot, prices, symbol, node) {
    const values = prices.map(([, value]) => value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const start = prices[0][0];
    const duration = prices.at(-1)[0] - start || 1;
    const span = high - low || 1;
    const stats = node('div', 'crypto-chart-stats');
    const rangeChange = values[0] > 0 ? (values.at(-1) / values[0] - 1) * 100 : null;
    stats.append(node('span', 'widget-caption', 'Low ' + price(low)),
      node('span', 'widget-caption', 'High ' + price(high)),
      node('span', rangeChange > 0 ? 'positive' : rangeChange < 0 ? 'negative' : 'widget-caption', percent(rangeChange)));

    const svg = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
    const graphic = svg('svg');
    graphic.setAttribute('viewBox', '0 0 320 114');
    graphic.setAttribute('preserveAspectRatio', 'none');
    graphic.setAttribute('role', 'img');
    graphic.setAttribute('aria-label', symbol + ' price history in US dollars');
    const points = prices.map(([time, value]) => [
      2 + (time - start) / duration * 316,
      low === high ? 56 : 104 - (value - low) / span * 96,
    ]);
    const trend = svg('polyline');
    trend.setAttribute('class', values.at(-1) >= values[0] ? 'crypto-chart-line positive' : 'crypto-chart-line negative');
    trend.setAttribute('points', points.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' '));
    const axis = svg('path');
    axis.setAttribute('d', 'M0,8 H320 M0,56 H320 M0,104 H320');
    axis.setAttribute('class', 'crypto-chart-grid');
    const marker = svg('line');
    marker.setAttribute('class', 'crypto-chart-cursor');
    marker.setAttribute('y1', '0');
    marker.setAttribute('y2', '114');
    graphic.append(axis, trend, marker);
    const detail = node('output', 'crypto-chart-readout');
    const scrub = node('input', 'crypto-chart-scrub');
    scrub.type = 'range';
    scrub.min = '0';
    scrub.max = String(prices.length - 1);
    scrub.value = scrub.max;
    scrub.setAttribute('aria-label', 'Inspect a chart price');
    const select = (index) => {
      const [timestamp, value] = prices[index];
      const x = points[index][0].toFixed(1);
      marker.setAttribute('x1', x);
      marker.setAttribute('x2', x);
      scrub.value = String(index);
      detail.value = price(value) + ' · ' + date(timestamp);
      scrub.setAttribute('aria-valuetext', detail.value);
    };
    graphic.addEventListener('pointermove', (event) => {
      const bounds = graphic.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width * 320;
      let index = 0;
      for (let i = 1; i < points.length; i++) {
        if (Math.abs(points[i][0] - x) < Math.abs(points[index][0] - x)) index = i;
      }
      select(index);
    });
    scrub.addEventListener('input', () => select(Number(scrub.value)));
    select(prices.length - 1);
    plot.append(detail, graphic, scrub, stats);
  }

  return { render };
})();
