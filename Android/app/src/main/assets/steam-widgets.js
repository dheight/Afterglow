'use strict';

window.AfterglowSteamWidgets = (() => {
  const registry = {
    steam: { title: 'Steam', icon: '◉', caption: 'Public Steam news, releases, popular games, and featured sales', width: 420, height: 440 },
    dealsgg: { title: 'Deals.gg', icon: '％', caption: 'Price comparisons and bundles for your Steam games', width: 370, height: 390 },
  };
  const labels = { releases: 'New releases', popular: 'Popular', mostPlayed: 'Most played', sales: 'Sales', discounts: 'Big discounts', news: 'News' };
  const money = (minor, currency = 'USD') => Number.isSafeInteger(minor) && minor >= 0
    ? new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100) : '';
  const dealMoney = (amount, currency = 'USD') => Number.isFinite(amount)
    ? new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount) : '—';

  function externalLink(node, api, title, url, className = '') {
    const link = node('a', className, title);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.addEventListener('click', (event) => {
      if (!api?.openLink) return;
      event.preventDefault();
      api.openLink(url).catch(() => {});
    });
    return link;
  }

  function makeHistoryGraphic(node, api, appId, history) {
    const figure = node('figure', 'steam-player-history');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 120 32');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Local hourly Steam player-count history');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', 'currentColor');
    line.setAttribute('stroke-width', '2');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    svg.append(line);
    const caption = node('figcaption', '', 'Collecting local hourly samples…');
    const historyLink = externalLink(node, api, 'SteamCharts history ↗', 'https://steamcharts.com/app/' + encodeURIComponent(appId), 'steam-history-link');
    figure.append(svg, caption, historyLink);
    function update(samples) {
      const points = Array.isArray(samples) ? samples.slice(-48) : [];
      if (points.length < 3) {
        line.setAttribute('points', '');
        caption.textContent = points.length
          ? `Local history · ${points.length} hourly sample${points.length === 1 ? '' : 's'}; trend appears after 3`
          : 'Local history · hourly samples begin now (not retroactive)';
        return;
      }
      const values = points.map((sample) => sample.playerCount);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = Math.max(1, max - min);
      line.setAttribute('points', points.map((sample, index) => {
        const x = points.length === 1 ? 60 : index * 116 / (points.length - 1) + 2;
        const y = 29 - ((sample.playerCount - min) / span) * 24;
        return x.toFixed(1) + ',' + y.toFixed(1);
      }).join(' '));
      const started = new Date(points[0].sampledAt).toLocaleString();
      caption.textContent = `Local history · ${points.length} hourly samples since ${started}`;
    }
    update(history);
    return { figure, update };
  }

  function renderSteam(content, widget, context) {
    const { node, button, api, save } = context;
    const state = widget.extra ??= {};
    if (!labels[state.mode]) state.mode = 'releases';
    const root = node('section', 'extra-widget steam-dashboard');
    const nav = node('nav', 'steam-tabs');
    nav.setAttribute('aria-label', 'Steam categories');
    const status = node('div', 'widget-caption steam-status'); status.setAttribute('role', 'status');
    const refreshChart = button('Refresh chart');
    refreshChart.classList.add('steam-chart-refresh');
    refreshChart.hidden = state.mode !== 'mostPlayed';
    const list = node('div', 'steam-grid');
    const storeLink = externalLink(node, api, 'Steam Store', 'https://store.steampowered.com/');
    root.append(nav, storeLink, status, refreshChart, list);
    content.append(root);
    let catalog;
    let mostPlayed;
    let generation = 0;
    let refreshVisibleCounts = [];

    async function draw(forceMostPlayed = false) {
      const token = ++generation;
      refreshChart.hidden = state.mode !== 'mostPlayed';
      refreshChart.disabled = forceMostPlayed;
      if (forceMostPlayed) mostPlayed = undefined;
      for (const tab of nav.children) tab.setAttribute('aria-pressed', String(tab.dataset.mode === state.mode));
      list.replaceChildren();
      list.classList.toggle('steam-news-list', state.mode === 'news');
      refreshVisibleCounts = [];
      status.textContent = state.mode === 'news' ? '' : 'Loading Steam catalog…';
      if (state.mode === 'news') { await drawNews(token); return; }
      try {
        const games = state.mode === 'mostPlayed'
          ? ((mostPlayed ||= await api.fetchWidget('steamMostPlayed', { force: forceMostPlayed })).games || [])
          : ((catalog ||= await api.fetchWidget('steamStore'))[state.mode] || []);
        if (token !== generation) return;
        const visibleGames = Array.isArray(games) ? games.slice(0, 20) : [];
        if (!visibleGames.length) { status.textContent = 'No Steam items are available in this category.'; return; }
        status.textContent = state.mode === 'discounts' ? 'Largest discounts among Steam featured specials · not all-store discounts.'
          : state.mode === 'mostPlayed' ? `${mostPlayed.stale ? 'Cached ' : ''}Steam Top 100 · current concurrent players · updated ${new Date(mostPlayed.fetchedAt).toLocaleTimeString()}.` : '';
        for (const [gameIndex, game] of visibleGames.entries()) {
          const card = node('article', 'steam-game-card');
          card.tabIndex = 0;
          if (state.mode === 'mostPlayed') card.append(node('span', 'steam-chart-rank', '#' + (gameIndex + 1)));
          if (game.image) {
            const image = node('img', 'steam-game-image'); image.src = game.image; image.alt = ''; image.loading = 'lazy';
            image.referrerPolicy = 'no-referrer';
            card.append(image);
          }
          const title = externalLink(node, api, game.name, game.storeUrl, 'steam-game-title');
          card.append(title);
          const liveCount = node('span', 'steam-live-count');
          if (state.mode === 'mostPlayed' && Number.isSafeInteger(game.playerCount)) {
            liveCount.textContent = Number(game.playerCount).toLocaleString() + ' playing now';
            liveCount.title = 'Steam Most Played chart snapshot · ' + (mostPlayed.fetchedAt ? new Date(mostPlayed.fetchedAt).toLocaleTimeString() : '');
          } else {
            liveCount.textContent = 'Loading current players…';
            liveCount.title = 'Current Steam-connected player count';
          }
          const updatePlayers = async () => {
            if (liveCount.dataset.loading === 'true') return;
            const lastAttempt = Number(liveCount.dataset.completedAt || 0);
            if (lastAttempt && Date.now() - lastAttempt < 4 * 60 * 1000) return;
            liveCount.dataset.loading = 'true';
            try {
              const result = await api.fetchWidget('steamPlayerCount', { appId: Number(game.appId || game.id) });
              liveCount.textContent = Number(result.playerCount).toLocaleString() + ' playing now';
              liveCount.title = 'Current Steam players · updated ' + new Date(result.fetchedAt).toLocaleTimeString();
              graph.update(result.history);
            } catch {
              if (Number.isSafeInteger(game.playerCount)) {
                liveCount.textContent = Number(game.playerCount).toLocaleString() + ' playing now';
                liveCount.title = 'Current count refresh unavailable; showing the Most Played chart snapshot';
              } else {
                liveCount.textContent = 'Player count unavailable';
                liveCount.title = 'Steam could not provide a current player count for this game';
              }
            } finally {
              liveCount.dataset.loading = 'false';
              liveCount.dataset.completedAt = String(Date.now());
            }
          };
          card.append(liveCount);
          const graph = makeHistoryGraphic(node, api, game.appId || game.id, []);
          card.append(graph.figure);
          refreshVisibleCounts.push(updatePlayers);
          void api.fetchWidget('steamPlayerHistory', { appId: Number(game.appId || game.id) })
            .then((history) => { if (Array.isArray(history?.history)) graph.update(history.history); }).catch(() => {});
          void updatePlayers();
          if (state.mode === 'mostPlayed' && Number.isSafeInteger(game.peakToday)) {
            card.append(node('small', 'steam-peak-today', 'Peak today · ' + game.peakToday.toLocaleString()));
          }
          const details = node('div', 'steam-game-details');
          if (game.discount > 0) details.append(node('strong', 'steam-discount', '-' + game.discount + '%'));
          const current = money(game.finalPrice, game.currency);
          const original = money(game.originalPrice, game.currency);
          if (current) details.append(node('span', 'steam-current-price', current));
          if (original && game.discount > 0) details.append(node('s', 'steam-original-price', original));
          card.append(details);
          const links = node('div', 'steam-game-links');
          links.append(externalLink(node, api, 'Steam', game.storeUrl), externalLink(node, api, 'SteamDB ↗', game.steamDbUrl));
          card.append(links);
          list.append(card);
        }
      } catch (error) {
        if (token === generation) status.textContent = error?.message || 'Steam catalog is unavailable.';
      } finally {
        if (token === generation) refreshChart.disabled = false;
      }
    }

    async function drawNews(token) {
      status.textContent = 'Loading Steam news…';
      list.replaceChildren();
      list.append(node('strong', 'steam-news-heading', 'Featured on Steam · public news'));
      try {
        const stories = await api.fetchWidget('steamNews');
        if (token !== generation) return;
        status.textContent = stories.length ? '' : 'No public Steam news items are available right now.';
        for (const story of stories) {
          const card = node('article', 'steam-news-card');
          if (story.image) {
            const image = node('img', 'steam-news-image');
            image.src = story.image;
            image.alt = '';
            image.loading = 'lazy';
            image.decoding = 'async';
            card.append(image);
          }
          const body = node('div', 'steam-news-body');
          const title = externalLink(node, api, story.title, story.url, 'steam-news-link');
          body.append(title);
          const byline = [story.source, story.date ? new Date(story.date * 1000).toLocaleDateString() : ''].filter(Boolean).join(' · ');
          if (byline) body.append(node('small', 'steam-news-byline', byline));
          if (story.summary) body.append(node('p', 'steam-news-summary', story.summary));
          card.append(body);
          list.append(card);
        }
      } catch (error) { if (token === generation) status.textContent = error?.message || 'Steam news is unavailable.'; }
    }

    for (const [mode, label] of Object.entries(labels)) {
      const tab = button(label); tab.dataset.mode = mode;
      tab.addEventListener('click', () => { state.mode = mode; refreshChart.hidden = mode !== 'mostPlayed'; save(); void draw(); });
      nav.append(tab);
    }
    refreshChart.addEventListener('click', () => { void draw(true); });
    const playerRefreshTimer = setInterval(() => {
      if (!root.isConnected) { clearInterval(playerRefreshTimer); return; }
      if (document.visibilityState === 'hidden' || !root.getClientRects().length) return;
      for (const refresh of refreshVisibleCounts) void refresh();
    }, 5 * 60 * 1000);
    const chartRefreshTimer = setInterval(() => {
      if (!root.isConnected) { clearInterval(chartRefreshTimer); return; }
      if (document.visibilityState === 'hidden' || !root.getClientRects().length || state.mode !== 'mostPlayed') return;
      void draw();
    }, 15 * 60 * 1000);
    void draw();
  }

  function renderDeals(content, widget, context) {
    const { node, button, api, save, report } = context;
    const state = widget.extra ??= {};
    state.appIds = Array.isArray(state.appIds) ? state.appIds : [];
    state.mode = state.mode === 'bundles' ? 'bundles' : 'prices';
    state.region = typeof state.region === 'string' ? state.region : 'us';
    const root = node('section', 'extra-widget ggdeals-dashboard');
    const status = node('div', 'widget-caption ggdeals-status'); status.setAttribute('role', 'status');
    const controls = node('div', 'ggdeals-controls');
    const appInput = node('input'); appInput.placeholder = 'Steam App ID'; appInput.inputMode = 'numeric'; appInput.maxLength = 10; appInput.setAttribute('aria-label', 'Steam App ID');
    const add = button('Add');
    const mode = node('select'); mode.setAttribute('aria-label', 'GG.deals view');
    for (const [value, label] of [['prices', 'Prices'], ['bundles', 'Bundles']]) { const option = node('option', '', label); option.value = value; mode.append(option); }
    mode.value = state.mode;
    const region = node('select'); region.setAttribute('aria-label', 'Price region');
    for (const [value, label] of [['us', 'United States'], ['ca', 'Canada'], ['gb', 'United Kingdom'], ['au', 'Australia'], ['de', 'Germany'], ['fr', 'France'], ['pl', 'Poland']]) {
      const option = node('option', '', label); option.value = value; region.append(option);
    }
    region.value = ['us', 'ca', 'gb', 'au', 'de', 'fr', 'pl'].includes(state.region) ? state.region : 'us';
    const keyForm = node('form', 'ggdeals-key-form');
    const keyInput = node('input'); keyInput.type = 'password'; keyInput.autocomplete = 'new-password'; keyInput.placeholder = 'GG.deals API key'; keyInput.setAttribute('aria-label', 'GG.deals API key');
    const keySubmit = button('Save key'); keySubmit.type = 'submit'; keyForm.append(keyInput, keySubmit);
    const keyStatus = node('div', 'widget-caption ggdeals-key-status');
    const appChips = node('div', 'ggdeals-apps');
    const cards = node('div', 'ggdeals-list');
    const attribution = externalLink(node, api, 'Price and bundle data by GG.deals ↗', 'https://gg.deals/api/', 'ggdeals-attribution');
    controls.append(appInput, add, mode, region);
    root.append(controls, appChips, keyForm, keyStatus, status, cards, attribution);
    content.append(root);
    let requestNo = 0;
    let configured = false;

    function appIds() { return [...new Set(state.appIds.map((value) => String(value).trim()).filter((value) => appIdPattern.test(value) && Number(value) <= 0xffffffff))].slice(0, 20); }
    function showApps() {
      appChips.replaceChildren();
      for (const id of appIds()) {
        const chip = node('span', 'ggdeals-app-chip'); chip.append(node('span', '', '#' + id));
        const remove = button('×'); remove.setAttribute('aria-label', 'Remove Steam App ID ' + id);
        remove.addEventListener('click', () => { state.appIds = appIds().filter((item) => item !== id); save(); showApps(); void load(); });
        chip.append(remove); appChips.append(chip);
      }
    }
    async function loadConfig() {
      try {
        const config = await api.getGGDealsConfig();
        configured = Boolean(config?.configured);
        keyStatus.textContent = configured ? (config.persistent ? 'API key encrypted in app settings.' : 'API key held for this session only.') : 'Add your free GG.deals API key. No global deal feed is available through its documented API.';
        keyForm.hidden = configured;
      } catch { keyStatus.textContent = 'GG.deals key status is unavailable.'; }
      clearKey.hidden = !configured;
    }
    keyForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const config = await api.setGGDealsKey(keyInput.value);
        keyInput.value = ''; configured = Boolean(config?.configured);
        keyStatus.textContent = configured ? (config.persistent ? 'API key encrypted in app settings.' : 'API key held for this session only.') : 'Enter a GG.deals API key.';
        keyForm.hidden = configured;
        clearKey.hidden = !configured;
        await load();
      } catch (error) { keyStatus.textContent = error?.message || 'Could not save GG.deals API key.'; }
    });
    const clearKey = button('Clear API key'); clearKey.hidden = true;
    clearKey.addEventListener('click', async () => { try { await api.setGGDealsKey(''); configured = false; clearKey.hidden = true; keyForm.hidden = false; keyStatus.textContent = 'GG.deals API key cleared.'; cards.replaceChildren(); } catch { keyStatus.textContent = 'Could not clear GG.deals API key.'; } });
    root.insertBefore(clearKey, status);
    mode.addEventListener('change', () => { state.mode = mode.value; save(); void load(); });
    region.addEventListener('change', () => { state.region = region.value; save(); void load(); });
    add.addEventListener('click', () => {
      const id = appInput.value.trim();
      if (!appIdPattern.test(id) || Number(id) > 0xffffffff) { status.textContent = 'Enter a valid Steam App ID.'; return; }
      if (!appIds().includes(id)) state.appIds = [...appIds(), id].slice(0, 20);
      appInput.value = ''; save(); showApps(); void load();
    });

    async function load() {
      const token = ++requestNo;
      cards.replaceChildren();
      status.textContent = !configured ? 'Configure a GG.deals key to load prices.' : appIds().length ? 'Loading GG.deals data…' : 'Add Steam App IDs to compare prices or find bundles.';
      if (!configured || !appIds().length) { if (!appIds().length) status.textContent = configured ? 'Add Steam App IDs to compare prices or find bundles.' : status.textContent; return; }
      try {
        const data = state.mode === 'bundles'
          ? await api.fetchWidget('ggDealsBundles', { appIds: appIds(), region: region.value })
          : await api.fetchWidget('ggDealsPrices', { appIds: appIds(), region: region.value });
        if (token !== requestNo) return;
        status.textContent = '';
        if (state.mode === 'bundles') {
          for (const bundle of data) {
            const row = node('article', 'ggdeals-row');
            row.append(externalLink(node, api, bundle.title, bundle.url, 'ggdeals-title'));
            row.append(node('small', 'widget-caption', bundle.gameTitle + (bundle.dateTo && !bundle.endDateUnknown ? ' · ends ' + bundle.dateTo.slice(0, 10) : ' · end date unavailable')));
            const cheapest = bundle.tiers.map((tier) => tier.price).filter(Number.isFinite).sort((a, b) => a - b)[0];
            if (Number.isFinite(cheapest)) row.append(node('strong', 'ggdeals-price', dealMoney(cheapest, bundle.tiers.find((tier) => tier.price === cheapest)?.currency)));
            cards.append(row);
          }
          if (!data.length) status.textContent = 'No bundle data found for these games.';
        } else {
          for (const item of data) {
            const row = node('article', 'ggdeals-row');
            row.append(externalLink(node, api, item.title || ('Steam App ' + item.appId), item.url || 'https://gg.deals/', 'ggdeals-title'));
            if (item.unavailable) { row.append(node('small', 'widget-caption', 'No price data for this app ID.')); cards.append(row); continue; }
            row.append(node('small', 'widget-caption', 'Retail ' + dealMoney(item.currentRetail, item.currency) + ' · historical low ' + dealMoney(item.historicalRetail, item.currency)));
            row.append(node('small', 'widget-caption', 'Keyshops ' + dealMoney(item.currentKeyshops, item.currency) + ' · historical low ' + dealMoney(item.historicalKeyshops, item.currency)));
            cards.append(row);
          }
        }
      } catch (error) { if (token === requestNo) status.textContent = error?.message || 'GG.deals data is unavailable.'; }
    }
    clearKey.hidden = !configured;
    showApps();
    void loadConfig().then(() => { clearKey.hidden = !configured; return load(); });
  }

  function render(content, widget, context) {
    if (widget.type === 'steam') return renderSteam(content, widget, context);
    if (widget.type === 'dealsgg') return renderDeals(content, widget, context);
  }
  return { registry, render };
})();
