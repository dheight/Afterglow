'use strict';

window.AfterglowMapFeeds = (() => {
  const registry = {
    rss: {title:'RSS Reader', icon:'◔', caption:'Gaming, technology and world headlines', width:435, height:385, category:'Live feeds'},
    weathermap: {title:'Weather Map', icon:'◈', caption:'Regional wind, temperature and rain layers', width:485, height:416, category:'Live feeds'},
    redditslideshow: {title:'Reddit Slideshow', icon:'▣', caption:'Images from a public subreddit or user feed', width:470, height:415, category:'Live feeds'},
  };
  const feeds = {ars:'Ars Technica',redditGaming:'Reddit · r/gaming',redditTechnology:'Reddit · r/technology',twiv:'This Week in Videogames · Skill Up',bbc:'BBC World',verge:'The Verge'};
  for (const [id, title] of Object.entries(feeds)) {
    registry[`rss-${id}`] = { ...registry.rss, title, caption: 'Latest headlines from this RSS feed', category: 'RSS feeds' };
  }
  const layers = {
    wind: { field: 'wind_speed_10m', unit: 'km/h', stops: [[0,'#19475c'],[10,'#206f91'],[20,'#2c9c9a'],[35,'#e5aa4f'],[50,'#e06d6a']] },
    temperature: { field: 'temperature_2m', unit: '°F', stops: [[-20,'#5146a7'],[32,'#315fc8'],[50,'#2698b4'],[68,'#52a369'],[86,'#d9963e'],[100,'#d4504e']] },
    rain: { field: 'precipitation', unit: 'mm', stops: [[0,'transparent','Dry'],[.01,'#215e90','Trace'],[.5,'#1e9eaf'],[2,'#735ddb'],[5,'#bb60bf'],[10,'#ed78b0']] },
  };
  const imageHosts = ['cdn.arstechnica.net', 'i.ytimg.com'];
  const imageDomains = ['bbci.co.uk', 'vox-cdn.com', 'redd.it'];

  function articleImages(item, base) {
    const elements = (name) => Array.from(item.getElementsByTagNameNS('*', name));
    const images = [
      ...elements('thumbnail').map((media) => media.getAttribute('url')),
      ...elements('content').filter((media) => media.getAttribute('medium') === 'image' || media.getAttribute('type')?.startsWith('image/'))
        .map((media) => media.getAttribute('url')),
      ...[...elements('enclosure'), ...elements('link')].filter((media) => media.getAttribute('type')?.startsWith('image/'))
        .map((media) => media.getAttribute('url') || media.getAttribute('href')),
    ];
    const markup = (elements('description')[0] || elements('content')[0] || elements('summary')[0])?.textContent || '';
    for (const inline of markup.matchAll(/<img\b[^>]*\s+src\s*=\s*(["'])(.*?)\1/gi)) images.push(inline[2].replaceAll('&amp;', '&'));
    const allowed = new Set();
    for (const image of images) {
      if (!image) continue;
      try {
        const url = new URL(image, base);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
            (imageHosts.includes(url.hostname) || imageDomains.some((domain) => url.hostname.endsWith(`.${domain}`)))) allowed.add(url.href);
      } catch {}
    }
    return [...allowed];
  }

  function redditMediaLinks(entry) {
    const candidates = Array.from(entry.getElementsByTagNameNS('*', '*'))
      .filter(element => ['content', 'enclosure', 'link', 'thumbnail'].includes(element.localName))
      .map(element => element.getAttribute('url') || element.getAttribute('href'));
    const markup = entry.querySelector('content, description, summary')?.textContent || '';
    for (const match of markup.matchAll(/\b(?:src|href|poster)\s*=\s*(["'])(.*?)\1/gi)) {
      candidates.push(match[2].replaceAll('&amp;', '&'));
    }
    return candidates.filter(Boolean);
  }

  function redditVideos(candidates, base) {
    return [...new Set(candidates.flatMap(candidate => {
      try {
        const url = new URL(candidate, base);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
            ['v.redd.it', 'preview.redd.it', 'i.redd.it'].includes(url.hostname) &&
            (/\.(mp4|webm)$/i.test(url.pathname) || url.searchParams.get('format') === 'mp4')) return [url.href];
      } catch {}
      return [];
    }))];
  }

  function redGifsEmbed(candidates, base) {
    for (const candidate of candidates) {
      try {
        let url = new URL(candidate, base);
        if (['www.reddit.com', 'reddit.com', 'out.reddit.com'].includes(url.hostname) &&
            (url.hostname === 'out.reddit.com' || url.pathname === '/out')) {
          const target = url.searchParams.get('url');
          if (!target) continue;
          url = new URL(target);
        }
        if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
        const watch = ['redgifs.com', 'www.redgifs.com'].includes(url.hostname) &&
          url.pathname.match(/^\/(?:watch|ifr)\/([a-z0-9-]{1,100})\/?$/i);
        const poster = url.hostname === 'media.redgifs.com' &&
          url.pathname.match(/^\/([a-z0-9]{1,100})-(?:mobile|poster)\.jpg$/i);
        const id = watch?.[1] || poster?.[1];
        if (id) return 'https://www.redgifs.com/ifr/' + id.toLowerCase();
      } catch {}
    }
  }

  function safeRedditUrl(value, base) {
    try {
      const url = new URL(value, base);
      if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url.href;
    } catch {}
    return undefined;
  }

  function redditPageSlides(page, base = page?.base || 'https://www.reddit.com/') {
    const candidates = Array.isArray(page?.slides) ? page.slides : [];
    const slides = [];
    const seen = new Set();
    const add = (slide) => {
      const url = slide.embed || slide.video || slide.image;
      if (!url || seen.has(url)) return;
      seen.add(url);
      slides.push(slide);
    };
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const title = String(candidate.title || 'Reddit post').trim().slice(0, 500);
      const link = safeRedditUrl(candidate.link, base);
      const rawEmbed = safeRedditUrl(candidate.embed, base);
      const embed = rawEmbed && redGifsEmbed([rawEmbed], base);
      const rawVideo = safeRedditUrl(candidate.video, base);
      const video = rawVideo && redditVideos([rawVideo], base)[0];
      const rawImage = safeRedditUrl(candidate.image, base);
      const image = rawImage && /\.(?:gif|jpe?g|png|webp|avif)(?:$|[?#])/i.test(rawImage) ? rawImage : undefined;
      if (embed) add({ embed, image, title, link });
      else if (video) add({ video, image, title, link });
      else if (image) add({ image, title, link });
    }
    return slides;
  }

  function renderRedditSlideshow(content, widget, { node, button, api, save, isWidgetViewed }) {
    const state = widget.extra ??= {};
    const root = node('div', 'reddit-slideshow');
    const form = node('form', 'feed-toolbar');
    const source = node('input');
    source.setAttribute('aria-label', 'Subreddit or Reddit user');
    source.placeholder = 'r/news+games or u/username';
    source.required = true;
    source.maxLength = 270;
    source.value = state.redditSource || 'r/EarthPorn';
    const loadButton = node('button', '', 'Load');
    loadButton.type = 'submit';
    form.append(source, loadButton);
    const status = node('div', 'widget-caption');
    status.setAttribute('role', 'status');
    const image = node('img', 'reddit-slideshow-image');
    image.referrerPolicy = 'no-referrer';
    image.decoding = 'async';
    image.tabIndex = 0;
    const video = node('video', 'reddit-slideshow-image');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.tabIndex = 0;
    const embed = node('iframe', 'reddit-slideshow-image');
    embed.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    embed.setAttribute('allow', 'autoplay https://www.redgifs.com; fullscreen https://www.redgifs.com');
    embed.referrerPolicy = 'no-referrer';
    embed.setAttribute('allowfullscreen', '');
    const caption = node('strong', 'reddit-slide-caption');
    const controls = node('div', 'feed-toolbar');
    const previous = button('Previous');
    const next = button('Next');
    const play = button('Pause');
    const open = button('Open post');
    const presentation = button('Open in Presentation Mode');
    const timing = node('select');
    timing.setAttribute('aria-label', 'Reddit slide duration');
    for (const seconds of [5, 8, 15, 30]) {
      const option = node('option', '', seconds + ' seconds');
      option.value = seconds;
      timing.append(option);
    }
    timing.value = [5, 8, 15, 30].includes(state.redditSeconds) ? state.redditSeconds : 8;
    const position = node('span', 'widget-caption');
    position.setAttribute('aria-live', 'polite');
    controls.append(previous, play, next, position, timing, open, presentation);
    root.append(form, status, image, video, embed, caption, controls);
    content.append(root);
    let slides = [];
    let index = 0;
    let request = 0;
    let loading = false;
    let nextPage;
    let nextPageAt = 0;
    let nextPrefetchIndex = 8;
    const visitedPages = new Set();
    let playing = true;
    let nextSlideAt = 0;
    let nextRefreshAt = 0;
    let lastTick = Date.now();
    let wasViewed = false;

    function syncVideo(viewed = isWidgetViewed(root)) {
      const slide = slides[index];
      const embedSource = playing && viewed ? slide?.embed : undefined;
      embed.hidden = !embedSource;
      if (embedSource && embed.getAttribute('src') !== embedSource) {
        embed.title = slide.title;
        embed.src = embedSource;
      } else if (!embedSource) embed.removeAttribute('src');
      image.hidden = !slide?.image || Boolean(slide.video || embedSource);
      if (video.hidden || !playing || !viewed) video.pause();
      else if (video.paused) void video.play().catch(() => {});
    }

    function show() {
      const slide = slides[index];
      caption.hidden = !slide;
      video.hidden = !slide?.video;
      image.hidden = !slide?.image || Boolean(slide.video);
      if (!video.hidden && video.src !== slide.video) {
        if (slide.image) video.poster = slide.image;
        else video.removeAttribute('poster');
        video.src = slide.video;
        video.setAttribute('aria-label', slide.title);
      } else if (video.hidden && video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
      if (!image.hidden) {
        if (image.src !== slide.image) image.src = slide.image;
        image.alt = slide.title;
      } else image.removeAttribute('src');
      if (slide) caption.textContent = slide.title;
      syncVideo();
      previous.disabled = slides.length < 2;
      next.disabled = slides.length < 2 && !nextPage;
      open.disabled = !slide?.link;
      play.textContent = playing ? 'Pause' : 'Play';
      position.textContent = slide ? (index + 1) + ' / ' + slides.length : '';
      nextSlideAt = Date.now() + Number(timing.value) * 1000;
    }

    function advance(direction) {
      if (direction > 0 && index >= slides.length - 1 && nextPage && Date.now() >= nextPageAt) {
        if (!loading) void load(nextPage);
        nextSlideAt = Date.now() + 1000;
        return;
      }
      if (slides.length < 2) return;
      index = (index + direction + slides.length) % slides.length;
      show();
      if (direction > 0 && index >= nextPrefetchIndex && nextPage && Date.now() >= nextPageAt && !loading) {
        void load(nextPage);
      }
    }

    async function load(after) {
      if (!isWidgetViewed(root)) {
        request++;
        loading = false;
        nextRefreshAt = 0;
        return;
      }
      const id = ++request;
      const previousSlideCount = slides.length;
      loading = true;
      const feed = state.redditSource || 'r/EarthPorn';
      if (!slides.length) status.textContent = 'Loading Reddit feed...';
      if (!after) nextRefreshAt = Date.now() + 300000;
      try {
        if (!api?.fetchWidget) throw new Error('Reddit Slideshow requires the desktop app.');
        const page = await api.fetchWidget('redditSlideshow', { source: feed, after });
        if (typeof page?.feedError === 'string' && page.feedError) throw new Error(page.feedError);
        if (!root.isConnected || id !== request) return;
        const cursor = typeof page?.after === 'string' && /^t3_[a-z0-9]{1,20}$/i.test(page.after) ? page.after : undefined;
        if (after) visitedPages.add(after);
        if (after || !nextPage) nextPage = cursor && !visitedPages.has(cursor) ? cursor : undefined;
        const knownImages = new Set(slides.map(slide => slide.embed || slide.video || slide.image));
        const additions = redditPageSlides(page).filter(slide => {
          const url = slide.embed || slide.video || slide.image;
          if (knownImages.has(url)) return false;
          knownImages.add(url);
          return true;
        });
        const wasEmpty = !slides.length;
        slides = slides.concat(additions);
        nextPageAt = 0;
        if (after) nextPrefetchIndex = Math.max(0, Math.min(previousSlideCount + 8, slides.length - 2));
        else nextPrefetchIndex = Math.max(0, Math.min(8, slides.length - 2));
        status.textContent = slides.length ? '' : 'The Reddit page rendered no supported image or video posts.';
        if (wasEmpty) {
          show();
        } else if (after) {
          previous.disabled = slides.length < 2;
          next.disabled = slides.length < 2 && !nextPage;
          position.textContent = (index + 1) + ' / ' + slides.length;
        } else position.textContent = (index + 1) + ' / ' + slides.length;
      } catch (reason) {
        if (id === request) {
          nextPageAt = Date.now() + 30000;
          status.textContent = (slides.length ? 'Last slides retained. ' : '') +
            String(reason?.message || 'Reddit feed unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
        }
      } finally { if (id === request) loading = false; }
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      const feed = source.value.trim();
      if (!feed) return;
      if (state.redditSource !== feed) {
        slides = [];
        index = 0;
        nextPage = undefined;
        nextPageAt = 0;
        nextPrefetchIndex = 8;
        visitedPages.clear();
      }
      state.redditSource = feed;
      save();
      show();
      void load();
    });
    previous.addEventListener('click', () => advance(-1));
    next.addEventListener('click', () => advance(1));
    function togglePlaying() {
      playing = !playing;
      show();
    }
    play.addEventListener('click', togglePlaying);
    timing.addEventListener('change', () => { state.redditSeconds = Number(timing.value); save(); show(); });
    const mediaKeydown = event => {
      if (['ArrowLeft', 'PageUp'].includes(event.key)) advance(-1);
      else if (['ArrowRight', 'PageDown'].includes(event.key)) advance(1);
      else if (event.key === ' ') togglePlaying();
      else return;
      event.preventDefault();
    };
    image.addEventListener('keydown', mediaKeydown);
    video.addEventListener('keydown', mediaKeydown);
    open.addEventListener('click', () => {
      const link = slides[index]?.link;
      if (link) void api.openLink(link).catch(() => { status.textContent = 'Could not open the Reddit post.'; });
    });
    presentation.addEventListener('click', () => {
      const match = source.value.trim().match(/^\/?(?:r\/([a-z0-9_]{2,32}(?:\+[a-z0-9_]{2,32}){0,49})|(?:u|user)\/([a-z0-9_-]{2,32}))\/?$/i);
      if (!match) { status.textContent = 'Enter a subreddit or Reddit user.'; return; }
      const path = match[1] ? 'r/' + match[1] + '/' : 'user/' + match[2] + '/submitted/';
      void api.openLink('https://www.reddit.com/' + path + '?redditp=1')
        .catch(() => { status.textContent = 'Could not open Reddit in the default browser.'; });
    });
    image.addEventListener('error', () => { status.textContent = 'This Reddit image is unavailable.'; });
    video.addEventListener('error', () => { status.textContent = 'This Reddit video is unavailable.'; });
    const timer = setInterval(() => {
      if (!root.isConnected) { clearInterval(timer); return; }
      const now = Date.now();
      const viewed = isWidgetViewed(root);
      if (viewed !== wasViewed) syncVideo(viewed);
      if (!viewed || !wasViewed) nextSlideAt += now - lastTick;
      wasViewed = viewed;
      lastTick = now;
      if (!viewed) return;
      if (!loading && now >= nextRefreshAt) void load();
      if (playing && now >= nextSlideAt) advance(1);
    }, 1000);
    show();
    if (isWidgetViewed(root)) void load();
  }

  function selectFeedEntries(doc, choice) {
    const candidates = Array.from(doc.querySelectorAll('item, entry')).map(item => {
      const title = item.querySelector('title')?.textContent.trim();
      const timestamp = Date.parse(item.querySelector('pubDate,published,updated')?.textContent || '');
      return { item, title, timestamp };
    }).filter(({ title }) => title && (choice !== 'twiv' || /this week in video\s*games/i.test(title)));
    if (choice === 'twiv') candidates.sort((a, b) => {
      const left = Number.isFinite(a.timestamp) ? a.timestamp : -Infinity;
      const right = Number.isFinite(b.timestamp) ? b.timestamp : -Infinity;
      return right - left;
    });
    return choice === 'twiv' ? candidates.slice(0, 1) : candidates.slice(0, 20);
  }

  function render(content, widget, { node, button, api, save, getLayoutWidgets, isWidgetViewed }) {
    if (widget.type === 'redditslideshow') return renderRedditSlideshow(content, widget, { node, button, api, save, isWidgetViewed });
    const root = node('div','feed-widget');
    const tools = node('div','feed-toolbar');
    const select = node('select');
    const status = node('div','widget-caption');
    status.setAttribute('role','status');
    const data = node('div','feed-data');
    const refresh = button('Refresh');
    tools.append(select,refresh);
    root.append(tools,status,data);
    content.append(root);
    const fixedFeed = widget.type.startsWith('rss-') ? widget.type.slice(4) : undefined;
    const rss = widget.type === 'rss' || Boolean(fixedFeed);
    if (fixedFeed) select.remove();
    const state = widget.extra ??= {};
    const options = rss ? feeds : {wind:'Wind',temperature:'Temperature',rain:'Precipitation'};
    const zoom = node('select');
    if (!rss) {
      const zoomLevels = {local:'Local',metro:'Metro',regional:'Regional',wide:'Wide'};
      zoom.setAttribute('aria-label', 'Weather map zoom');
      for (const [value, label] of Object.entries(zoomLevels)) {
        const option = node('option', '', label);
        option.value = value;
        zoom.append(option);
      }
      zoom.value = Object.hasOwn(zoomLevels, state.zoom) ? state.zoom : 'regional';
      tools.insertBefore(zoom, refresh);
      zoom.addEventListener('change', () => {
        state.zoom = zoom.value;
        save();
        void load();
      });
    }
    for (const [value,label] of Object.entries(options)) {
      const option = node('option','',label);
      option.value = value;
      select.append(option);
    }
    select.setAttribute('aria-label',rss ? 'RSS feed' : 'Weather map layer');
    select.value = fixedFeed ?? (Object.hasOwn(options,state.choice) ? state.choice : Object.keys(options)[0]);
    let location;
    let request = 0;
    let model;
    let nextRefreshAt = 0;
    let loading = false;
    let disposeMap;
    let selectedCell = 12;
    let selectedCenter;
    select.addEventListener('change', () => {
      state.choice = select.value;
      save();
      if (!rss && model) drawMap(model);
      else void load();
    });
    refresh.addEventListener('click', () => void load());
    const preferredLocation = () => getLayoutWidgets?.().find(w => w.type === 'weather')?.location ||
      {name:'Boardman, OR',latitude:45.8399,longitude:-119.7006};
    async function load() {
      if (!isWidgetViewed(root)) {
        request++;
        loading = false;
        nextRefreshAt = 0;
        return;
      }
      const id = ++request;
      loading = true;
      nextRefreshAt = Date.now() + 600000;
      status.textContent = 'Updating…';
      try {
        if (!api?.fetchWidget) throw new Error('Live data requires the desktop app.');
        location = preferredLocation();
        const modelNow = await api.fetchWidget(rss ? 'rss' : widget.type,rss ? {id:select.value}
          : {latitude:location.latitude,longitude:location.longitude,zoom:zoom.value});
        if (id !== request) return;
        model = modelNow;
        status.textContent = '';
        if (rss) drawFeed(model);
        else drawMap(model);
      } catch (error) {
        if (id === request) {
          nextRefreshAt = Date.now() + 600000;
          status.textContent = String(error?.message || 'Could not load data.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
        }
      } finally { if (id === request) loading = false; }
    }
    function drawFeed({xml,base}) {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('The source did not return a readable RSS or Atom feed.');
      data.replaceChildren();
      const visible = selectFeedEntries(doc, select.value);
      for (const { item, title, timestamp } of visible) {
        const linkElement = item.querySelector('link');
        const raw = linkElement?.getAttribute('href') || linkElement?.textContent.trim();
        let url;
        try { url = raw && new URL(raw,base); } catch {}
        const row = node('article','feed-row');
        const [thumbnail] = articleImages(item, base);
        if (thumbnail) {
          const image = node('img','rss-thumbnail');
          image.alt = '';
          image.loading = 'lazy';
          image.decoding = 'async';
          image.referrerPolicy = 'no-referrer';
          image.addEventListener('error', () => image.remove(), { once: true });
          image.src = thumbnail;
          row.append(image);
        }
        if (url?.protocol === 'https:' && !url.username && !url.password) {
          const link = node('a','feed-link',title);
          link.href = url.href;
          link.addEventListener('click',event => { event.preventDefault(); void api.openLink(url.href).catch(() => { status.textContent = 'Could not open link.'; }); });
          row.append(link);
        } else row.append(node('strong','',title));
        if (Number.isFinite(timestamp)) row.append(node('small','widget-caption',new Date(timestamp).toLocaleString()));
        data.append(row);
      }
      if (!visible.length) data.append(node('p','widget-caption','No matching articles in the current feed.'));
    }
    function drawMap({center,cells,longitudeSpan = 27.5,latitudeSpan = 17}) {
      disposeMap?.();
      const centerKey = `${center.lat},${center.lon},${latitudeSpan}`;
      if (selectedCenter !== centerKey) selectedCell = 12;
      selectedCenter = centerKey;
      const layer = layers[select.value];
      const canvas = node('canvas','weather-map');
      canvas.setAttribute('aria-label','Regional weather around ' + location.name);
      canvas.tabIndex = 0;
      const detail = node('div','weather-map-reading');
      detail.setAttribute('aria-live', 'polite');
      const legend = node('div','weather-map-legend');
      legend.setAttribute('aria-label', `${options[select.value]} color scale`);
      for (const [minimum, color, label] of layer.stops) {
        const item = node('span', 'weather-legend-stop');
        const key = node('i');
        key.style.backgroundColor = color;
        item.append(key, node('span', '', label ?? String(minimum)));
        legend.append(item);
      }
      legend.append(node('span', 'weather-legend-unit', layer.unit));
      const map = node('div','weather-map-frame');
      const hud = node('div','weather-map-hud');
      const northSouthMiles = Math.round(latitudeSpan * 69);
      hud.append(node('strong','',location.name), detail, legend,
        node('small', '', `~${northSouthMiles.toLocaleString()} mi north to south · Open-Meteo model`));
      map.append(canvas,hud);
      data.replaceChildren(map);
      const xOffset = (lon) => ((lon - center.lon + 540) % 360) - 180;
      let mapRect;
      let targets = [];
      const updateDetails = () => {
        const cell = cells[selectedCell] || {};
        const metric = (value, suffix) => Number.isFinite(value) ? Math.round(value * 10) / 10 + suffix : '—';
        const compass = Number.isFinite(cell.wind_direction_10m) ? ['N','NE','E','SE','S','SW','W','NW'][Math.round(cell.wind_direction_10m / 45) % 8] : '';
        const position = selectedCell === 12 ? 'Map center' : Number.isFinite(cell.lat) && Number.isFinite(cell.lon)
          ? `${cell.lat.toFixed(1)}°, ${cell.lon.toFixed(1)}°` : 'Selected area';
        detail.replaceChildren(node('span', '', position), node('span', '', metric(cell.temperature_2m,'°F')),
          node('span', '', [compass, metric(cell.wind_speed_10m,' km/h')].filter(Boolean).join(' ')),
          node('span', '', metric(cell.precipitation,' mm precip.')));
      };
      const paint = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(devicePixelRatio || 1,2,2048 / Math.max(w,h));
        const pixelsWide = Math.round(w * dpr), pixelsHigh = Math.round(h * dpr);
        if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
        if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr,0,0,dpr,0,0);
        ctx.fillStyle='#06121e';ctx.fillRect(0,0,w,h);
        const aspect = longitudeSpan * Math.cos(center.lat * Math.PI / 180) / latitudeSpan;
        const mapWidth = Math.min(w, h * aspect);
        const mapHeight = mapWidth / aspect;
        const mapLeft = (w - mapWidth) / 2;
        const mapTop = (h - mapHeight) / 2;
        mapRect = { left: mapLeft, top: mapTop, width: mapWidth, height: mapHeight };
        const x = (lon) => mapLeft + mapWidth * (.5 + xOffset(lon) / longitudeSpan);
        const y = (lat) => mapTop + mapHeight * (.5 - (lat-center.lat) / latitudeSpan);
        ctx.save();
        ctx.beginPath();
        ctx.rect(mapLeft,mapTop,mapWidth,mapHeight);
        ctx.clip();
        ctx.strokeStyle='#568caa';ctx.lineWidth=1;
        for (const ring of window.AfterglowQuakeLand || []) {
          let last, split=false;
          ctx.beginPath();
          for (let i=0;i<ring.length;i+=2) {
            const px=x(ring[i]),py=y(ring[i+1]);
            if (last===undefined || Math.abs(last-px)>w*3) { if(last!==undefined) split=true;ctx.moveTo(px,py); }
            else ctx.lineTo(px,py);
            last=px;
          }
          if (!split) { ctx.fillStyle='#223544'; ctx.fill(); }
          ctx.stroke();
        }
        const boundaries = (paths, color) => {
          ctx.strokeStyle=color;
          ctx.lineWidth=.7;
          ctx.beginPath();
          for (const path of paths || []) {
            let prior;
            for (let i=0;i<path.length;i+=2) {
              const px=x(path[i]),py=y(path[i+1]);
              if (prior===undefined || Math.abs(prior-px)>w*3)ctx.moveTo(px,py);
              else ctx.lineTo(px,py);
              prior=px;
            }
          }
          ctx.stroke();
        };
        const cellWidth = mapWidth / 5, cellHeight = mapHeight / 5;
        targets = cells.map((cell, index) => ({ index, cell, x: x(cell.lon), y: y(cell.lat) }));
        ctx.globalAlpha = .55;
        for (const { cell, x: px, y: py } of targets) {
          const value = cell[layer.field];
          if (!Number.isFinite(value)) continue;
          ctx.fillStyle = layer.stops.findLast(([minimum]) => value >= minimum)?.[1] ?? layer.stops[0][1];
          ctx.fillRect(px - cellWidth / 2, py - cellHeight / 2, cellWidth + .5, cellHeight + .5);
        }
        ctx.globalAlpha = 1;
        boundaries(window.AfterglowBoundaries?.states,'#cedbe6');
        for (const { index, cell, x: px, y: py } of targets) {
          const value = cell[layer.field];
          if (!Number.isFinite(value)) continue;
          ctx.strokeStyle=index===selectedCell?'#ffe177':'#e6f4ff';
          ctx.lineWidth = index === selectedCell ? 2 : 1.2;
          ctx.beginPath();
          if (select.value==='wind' && Number.isFinite(cell.wind_direction_10m)) {
            const angle=(cell.wind_direction_10m+90)*Math.PI/180;
            const v=Math.max(6,Math.min(15,6+value*.13));
            const ax=px+Math.cos(angle)*v,ay=py+Math.sin(angle)*v;
            ctx.moveTo(px,py);ctx.lineTo(ax,ay);
            ctx.lineTo(ax+Math.cos(angle+2.5)*4,ay+Math.sin(angle+2.5)*4);
            ctx.moveTo(ax,ay);ctx.lineTo(ax+Math.cos(angle-2.5)*4,ay+Math.sin(angle-2.5)*4);
          } else if (index === selectedCell) ctx.arc(px,py,4,0,Math.PI*2);
          ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = '#e6f4ff';
        ctx.font = '11px system-ui';
        ctx.fillText('↑ N', mapLeft + 6, mapTop + 15);
        ctx.fillText('⊕', mapLeft + mapWidth / 2 + 6, mapTop + mapHeight / 2 - 6);
        updateDetails();
      };
      canvas.addEventListener('click',event => {
        const box=canvas.getBoundingClientRect();
        if (!mapRect || !box.width || !box.height) return;
        const px = (event.clientX - box.left) * canvas.clientWidth / box.width;
        const py = (event.clientY - box.top) * canvas.clientHeight / box.height;
        if (px < mapRect.left || px >= mapRect.left + mapRect.width || py < mapRect.top || py >= mapRect.top + mapRect.height) return;
        const nearest = targets.reduce((best, target) => Math.hypot(target.x - px, target.y - py) <
          Math.hypot(best.x - px, best.y - py) ? target : best, targets[0]);
        if (!nearest) return;
        selectedCell = nearest.index;
        paint();
      });
      canvas.addEventListener('keydown',event => {
        const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
        if (!delta) return;
        event.preventDefault();
        const column = Math.max(0, Math.min(4, selectedCell % 5 + delta[0]));
        const row = Math.max(0, Math.min(4, Math.floor(selectedCell / 5) + delta[1]));
        selectedCell = row * 5 + column;
        paint();
      });
      const observer=new ResizeObserver(paint);
      observer.observe(canvas);
      disposeMap=() => observer.disconnect();
      paint();
    }
    const updateLocation = () => {
      if (!root.isConnected) window.removeEventListener('afterglow-weather-location', updateLocation);
      else void load();
    };
    if (!rss) window.addEventListener('afterglow-weather-location', updateLocation);
    if (isWidgetViewed(root)) void load();
    const timer=setInterval(() => {
      if (!root.isConnected) { clearInterval(timer); disposeMap?.(); window.removeEventListener('afterglow-weather-location', updateLocation); }
      else if (!loading && isWidgetViewed(root) && Date.now() >= nextRefreshAt) void load();
    },1000);
  }
  return {registry,render,redditPageSlides,selectFeedEntries};
})();
