'use strict';

(() => {
  const feeds = window.AfterglowAndroidFeeds;
  const cache = new Map();
  function apiResult(key, ttl, loader) {
    const saved = cache.get(key);
    if (saved && saved.until > Date.now()) return saved.result;
    const entry = { until: Infinity, result: Promise.resolve().then(loader) };
    cache.set(key, entry);
    if (cache.size > 160) cache.delete(cache.keys().next().value);
    entry.result.then(() => { entry.until = Date.now() + ttl; }, () => {
      if (cache.get(key) === entry) cache.delete(key);
    });
    return entry.result;
  }

  async function feedFetch(url, options = {}) {
    const headers = {};
    if (new URL(url).hostname === 'api.redgifs.com') {
      const source = new Headers(options.headers);
      for (const name of ['Authorization', 'x-customheader']) {
        const value = source.get(name);
        if (value) headers[name] = value;
      }
    }
    return fetch('/public-feed?' + new URLSearchParams({ url }), {
      signal: options.signal ?? AbortSignal.timeout(10000),
      credentials: 'omit',
      headers,
    });
  }

  async function jsonFetch(url, provider, options) {
    const response = await feedFetch(url, options);
    if (!response.ok) throw new Error(provider + ' is unavailable (HTTP ' + response.status + ').');
    return response.json();
  }

  function openLink(address) {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password) return Promise.reject(new Error('Use an HTTPS link.'));
    location.assign('/open-link?' + new URLSearchParams({ url: url.href }));
    return Promise.resolve();
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="https:"]');
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    void openLink(link.href).catch(() => {});
  });

  const network = { jsonFetch, apiResult, fetch: feedFetch };
  const airTraffic = feeds.createAirTraffic(network);
  const finance = feeds.createFinanceData(network);
  const steam = feeds.createSteamWidgetData(network);
  const crypto = feeds.createCryptoData({ jsonFetch, demoKey: '' });
  const redgifs = window.AfterglowAndroidRedgifs(network);
  const handlers = {
    airtraffic: airTraffic,
    financeStocks: finance.stocks, financeTreasury: finance.treasury,
    steamStore: steam.store, steamNews: steam.news, steamMostPlayed: steam.mostPlayed,
    steamPlayerCount: args => steam.playerCount(args?.appId),
    steamPlayerHistory: args => ({ history: steam.playerHistory(args?.appId) }),
    cryptoMarkets: crypto.markets, cryptoChart: crypto.chart,
    redgifsSlideshow: redgifs.search, redgifsCategories: () => ({ categories: redgifs.categories() }),
    radioMetadata: () => ({ available: false }),
    jellyfinThemeArtwork: () => ({}),
  };
  for (const type of ['airquality', 'weatheralerts', 'quakes', 'githubstatus', 'releases', 'radioStations', 'scannerStations']) {
    handlers[type] = args => feeds.fetchPublicWidget(type, args, network);
  }
  for (const type of ['rss', 'weathermap']) {
    handlers[type] = async args => {
      const result = await feeds.fetchMapFeed(type, args, network);
      return type === 'rss' ? { ...result, base: new URL(result.base, location.href).searchParams.get('url') ?? result.base } : result;
    };
  }
  for (const type of ['spaceIss', 'spaceLaunches', 'spaceCatalog']) {
    handlers[type] = args => feeds.fetchSpace(type, args, network);
  }
  const hn = 'https://hacker-news.firebaseio.com/v0/';
  handlers.news = () => apiResult('news', 120000, async () => {
    const ids = await jsonFetch(hn + 'topstories.json', 'Hacker News');
    const stories = await Promise.all(ids.filter(Number.isSafeInteger).slice(0, 8).map(id =>
      jsonFetch(hn + 'item/' + id + '.json', 'Hacker News').catch(() => null)));
    return stories.filter(story => story && !story.deleted && story.title);
  });
  handlers.weatherSearch = args => {
    const name = args?.name?.trim();
    if (!name || name.length < 2 || name.length > 100) throw new Error('Enter a city name between 2 and 100 characters.');
    return jsonFetch('https://geocoding-api.open-meteo.com/v1/search?' +
      new URLSearchParams({ name, count: 6, language: 'en' }), 'Open-Meteo');
  };
  handlers.weather = async args => {
    const { latitude, longitude } = args ?? {};
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
        !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Error('Invalid weather coordinates.');
    const query = new URLSearchParams({
      latitude, longitude, timezone: 'auto', forecast_days: 3, temperature_unit: 'fahrenheit',
      current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
      daily: 'sunrise,sunset,temperature_2m_max,temperature_2m_min,weather_code',
    });
    return apiResult('weather:' + query, 120000, async () => {
      const data = await jsonFetch('https://api.open-meteo.com/v1/forecast?' + query, 'Open-Meteo');
      if (!data.current || !data.daily) throw new Error('Open-Meteo returned incomplete weather data.');
      return data;
    });
  };

  window.overlayAPI = Object.freeze({
    async fetchWidget(type, args) {
      if (!Object.hasOwn(handlers, type)) throw new Error('This feed is unavailable on Android.');
      return handlers[type](args);
    },
    openLink,
    openStory: id => Number.isSafeInteger(id) ? openLink('https://news.ycombinator.com/item?id=' + id) : Promise.resolve(),
  });
})();
