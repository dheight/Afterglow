'use strict';

window.AfterglowMapFeeds = (() => {
  const registry = {
    rss: {title:'RSS Reader', icon:'◔', caption:'Gaming, technology and world headlines', width:435, height:385, category:'Live feeds'},
    weathermap: {title:'Weather Map', icon:'◈', caption:'Regional wind, temperature and rain layers', width:485, height:416, category:'Live feeds'},
    redditslideshow: {title:'RedGIFs Slideshow', icon:'▣', caption:'Browse RedGIFs by included tags', width:470, height:415, category:'Live feeds'},
  };
  const feeds = {ars:'Ars Technica',twiv:'This Week in Videogames · Skill Up',bbc:'BBC World',verge:'The Verge'};
  const retiredFeeds = {
    redditGaming: 'Reddit discontinued native RSS feeds. This saved widget can no longer load its feed.',
    redditTechnology: 'Reddit discontinued native RSS feeds. This saved widget can no longer load its feed.',
  };
  for (const [id, title] of Object.entries(feeds)) {
    registry[`rss-${id}`] = { ...registry.rss, title, caption: 'Latest headlines from this RSS feed', category: 'RSS feeds' };
  }
  for (const id of Object.keys(retiredFeeds)) {
    const title = id === 'redditGaming' ? 'Reddit · r/gaming (retired)' : 'Reddit · r/technology (retired)';
    registry[`rss-${id}`] = { ...registry.rss, title, caption: retiredFeeds[id], category: 'RSS feeds', legacy: true };
  }
  const layers = {
    wind: { field: 'wind_speed_10m', unit: 'km/h', stops: [[0,'#19475c'],[10,'#206f91'],[20,'#2c9c9a'],[35,'#e5aa4f'],[50,'#e06d6a']] },
    temperature: { field: 'temperature_2m', unit: '°F', stops: [[-20,'#5146a7'],[32,'#315fc8'],[50,'#2698b4'],[68,'#52a369'],[86,'#d9963e'],[100,'#d4504e']] },
    rain: { field: 'precipitation', unit: 'mm', stops: [[0,'transparent','Dry'],[.01,'#215e90','Trace'],[.5,'#1e9eaf'],[2,'#735ddb'],[5,'#bb60bf'],[10,'#ed78b0']] },
  };
  const imageHosts = ['cdn.arstechnica.net', 'i.ytimg.com'];
  const imageDomains = ['bbci.co.uk', 'vox-cdn.com'];
  const redgifsTagPattern = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u;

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

  function redgifsItem(candidate) {
    if (!candidate || typeof candidate !== 'object' || typeof candidate.id !== 'string') return undefined;
    const id = candidate.id.match(/^[a-z0-9-]{1,100}$/i)?.[0]?.toLowerCase();
    if (!id) return undefined;
    const tags = Array.isArray(candidate.tags) ? candidate.tags.filter(tag => typeof tag === 'string').map(tag => tag.trim().slice(0, 40)).filter(Boolean) : [];
    return {
      id,
      title: typeof candidate.title === 'string' ? candidate.title.trim().slice(0, 180) || 'RedGIFs' : 'RedGIFs',
      tags,
      username: typeof candidate.username === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,39}$/u.test(candidate.username) ? candidate.username : undefined,
      embed: 'https://www.redgifs.com/ifr/' + id,
      link: 'https://www.redgifs.com/watch/' + id,
    };
  }

  function renderRedgifsSlideshow(content, widget, { node, button, api, save, isWidgetViewed }) {
    const state = widget.extra ??= {};
    let selectedTags = Array.isArray(state.redgifsTags)
      ? [...new Set(state.redgifsTags.filter(tag => typeof tag === 'string' && redgifsTagPattern.test(tag.trim())).map(tag => tag.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')))].slice(0, 3)
      : [];
    const root = node('div', 'redgifs-slideshow');
    const status = node('div', 'widget-caption');
    status.setAttribute('role', 'status');
    const embed = node('iframe', 'redgifs-slideshow-player');
    embed.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    embed.setAttribute('allow', 'autoplay https://www.redgifs.com; fullscreen https://www.redgifs.com');
    embed.referrerPolicy = 'no-referrer';
    embed.setAttribute('allowfullscreen', '');
    const caption = node('strong', 'redgifs-slide-caption');
    const controls = node('div', 'feed-toolbar');
    const previous = button('Previous');
    const play = button('Pause');
    const next = button('Next');
    const position = node('span', 'widget-caption');
    position.setAttribute('aria-live', 'polite');
    const timing = node('select');
    timing.setAttribute('aria-label', 'RedGIFs slide duration');
    for (const seconds of [5, 8, 15, 30]) {
      const option = node('option', '', seconds + ' seconds');
      option.value = seconds;
      timing.append(option);
    }
    timing.value = [5, 8, 15, 30].includes(state.redgifsSeconds) ? state.redgifsSeconds
      : [5, 8, 15, 30].includes(state.redditSeconds) ? state.redditSeconds : 8;
    const open = button('Open RedGIF');
    const follow = button('Follow');
    follow.disabled = true;
    const categories = button('Categories');
    categories.setAttribute('aria-expanded', 'false');
    const categoryPanel = node('div', 'redgifs-category-popover');
    categoryPanel.hidden = true;
    const categoryHeading = node('strong', '', 'Choose a feed mode, category, and optional tags.');
    const sourceSelect = node('select', 'redgifs-source');
    sourceSelect.setAttribute('aria-label', 'RedGIFs feed source');
    const followedNote = node('div', 'widget-caption', 'All followed uses enabled users. Choose a username for that person’s slideshow.');
    const followedHeading = node('strong', '', 'Followed users · toggle users included in All followed.');
    const followedChoices = node('div', 'redgifs-followed-users');
    const sort = node('select', 'redgifs-sort');
    sort.setAttribute('aria-label', 'RedGIFs feed mode');
    for (const [value, label] of [['trending', 'Trending'], ['top', 'Top'], ['latest', 'Recent']]) {
      const option = node('option', '', label);
      option.value = value;
      sort.append(option);
    }
    const categoryEntry = node('input', 'redgifs-category-entry');
    categoryEntry.maxLength = 80;
    categoryEntry.placeholder = 'Search categories';
    categoryEntry.setAttribute('aria-label', 'Search RedGIFs categories');
    const categoryChoices = node('div', 'redgifs-category-choices');
    const selectedCategoryView = node('div', 'redgifs-selected-category');
    const tagHeading = node('strong', '', 'Optional tag filters (any selected tag may match).');
    const selectedList = node('div', 'redgifs-selected-tags');
    const tagEntry = node('input', 'redgifs-tag-entry');
    tagEntry.maxLength = 40;
    tagEntry.placeholder = 'Enter a RedGIFs tag';
    tagEntry.setAttribute('aria-label', 'Enter a RedGIFs tag');
    const addTag = button('Add tag');
    const suggestionsHeading = node('div', 'widget-caption', 'Available tags in these results (list may be incomplete)');
    const suggestions = node('div', 'redgifs-tag-suggestions');
    const done = button('Done');
    const closePopover = () => {
      categoryPanel.hidden = true;
      categories.setAttribute('aria-expanded', 'false');
    };
    const renderTagChoices = () => {
      const globalMode = selectedSource === 'all';
      for (const control of [categoryEntry, tagEntry, addTag]) control.disabled = !globalMode || selectedTags.length >= 3;
      selectedCategoryView.hidden = !globalMode;
      categoryChoices.hidden = !globalMode;
      tagHeading.hidden = !globalMode;
      selectedList.hidden = !globalMode;
      suggestionsHeading.hidden = !globalMode;
      suggestions.hidden = !globalMode;
      followedNote.hidden = globalMode;
      categories.textContent = selectedCategory ? 'Category: ' + selectedCategory
        : selectedTags.length ? 'Categories (' + selectedTags.length + '/3)' : 'Categories';
      selectedList.replaceChildren(...selectedTags.map(tag => {
        const remove = button('× ' + tag);
        remove.setAttribute('aria-label', 'Remove tag ' + tag);
        remove.addEventListener('click', () => setTags(selectedTags.filter(value => value.toLowerCase() !== tag.toLowerCase())));
        return remove;
      }));
      const choices = [...new Set(availableTags)].filter(tag => !selectedTags.some(value => value.toLowerCase() === tag.toLowerCase())).slice(0, 60);
      addTag.disabled = !globalMode || selectedTags.length >= 3;
      tagEntry.disabled = !globalMode || selectedTags.length >= 3;
      suggestions.replaceChildren(...choices.map(tag => {
        const label = node('label', 'redgifs-tag-option');
        const checkbox = node('input');
        checkbox.type = 'checkbox';
        checkbox.checked = false;
        checkbox.disabled = !globalMode || selectedTags.length >= 3;
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) setTags([...selectedTags, tag]);
        });
        label.append(checkbox, node('span', '', tag));
        return label;
      }));
      selectedCategoryView.replaceChildren();
      if (selectedCategory) {
        const clear = button('× ' + selectedCategory);
        clear.setAttribute('aria-label', 'Remove category ' + selectedCategory);
        clear.addEventListener('click', () => setCategory(''));
        selectedCategoryView.append(clear);
      }
      const query = categoryEntry.value.trim().toLocaleLowerCase('en-US');
      const categoryMatches = availableCategories.filter(title => !query || title.toLocaleLowerCase('en-US').includes(query)).slice(0, 30);
      categoryChoices.replaceChildren(...categoryMatches.map(title => {
        const choice = button(title);
        choice.setAttribute('aria-pressed', String(selectedCategory.toLocaleLowerCase('en-US') === title.toLocaleLowerCase('en-US')));
        choice.addEventListener('click', () => setCategory(selectedCategory.toLocaleLowerCase('en-US') === title.toLocaleLowerCase('en-US') ? '' : title));
        return choice;
      }));
    };
    categoryPanel.append(categoryHeading, sourceSelect, followedNote, followedHeading, followedChoices, sort, selectedCategoryView, categoryEntry, categoryChoices, tagHeading, selectedList, tagEntry, addTag, suggestionsHeading, suggestions, done);
    controls.append(previous, play, next, position, timing, open, follow, categories, categoryPanel);
    root.append(status, embed, caption, controls);
    content.append(root);
    const document = content.ownerDocument;
    let slides = [];
    let index = 0;
    let request = 0;
    let loading = false;
    let nextPage;
    let nextPageAt = 0;
    let nextPrefetchIndex = 8;
    let nextPageFailed = false;
    let nextPageRetryUsed = false;
    let playing = true;
    let nextSlideAt = 0;
    let nextRefreshAt = 0;
    let lastTick = Date.now();
    let wasViewed = false;
    let availableTags = [];
    let availableCategories = [];
    let selectedSort = ['recent', 'latest'].includes(state.redgifsSort) ? 'latest'
      : state.redgifsSort === 'top' ? 'top' : 'trending';
    let selectedCategory = typeof state.redgifsCategory === 'string' ? state.redgifsCategory : '';
    let selectedSource = typeof state.redgifsSource === 'string' ? state.redgifsSource : 'all';
    let followedUsers = [...new Map((Array.isArray(state.redgifsFollowedUsers) ? state.redgifsFollowedUsers : [])
      .filter(item => item && typeof item.username === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,39}$/u.test(item.username.trim()))
      .map(item => [item.username.trim().toLocaleLowerCase('en-US'), { username: item.username.trim(), enabled: item.enabled !== false }])).values()].slice(0, 20);
    state.redgifsFollowedUsers = followedUsers;
    sort.value = selectedSort;
    function renderFollowedUsers() {
      const options = [['all', 'Trending feed'], ['followed', 'All followed users'], ...followedUsers.map(item => ['user:' + item.username, item.username])];
      if (!followedUsers.length && selectedSource !== 'all') selectedSource = 'all';
      sourceSelect.replaceChildren(...options.map(([value, label]) => {
        const option = node('option', '', label); option.value = value; return option;
      }));
      sourceSelect.value = options.some(([value]) => value === selectedSource) ? selectedSource : 'all';
      const rows = followedUsers.map(item => {
        const label = node('label', 'redgifs-followed-user');
        const checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.checked = item.enabled;
        checkbox.setAttribute('aria-label', 'Include ' + item.username + ' in All followed');
        checkbox.addEventListener('change', () => {
          item.enabled = checkbox.checked;
          state.redgifsFollowedUsers = followedUsers;
          save();
          if (selectedSource === 'followed') restartSelection();
        });
        const name = node('span', '', item.username);
        const remove = button('×'); remove.setAttribute('aria-label', 'Unfollow ' + item.username);
        remove.addEventListener('click', () => {
          followedUsers = followedUsers.filter(user => user !== item);
          state.redgifsFollowedUsers = followedUsers;
          if (selectedSource === 'user:' + item.username) selectedSource = 'all';
          state.redgifsSource = selectedSource;
          save(); renderFollowedUsers(); restartSelection();
        });
        label.append(checkbox, name, remove); return label;
      });
      followedChoices.replaceChildren(...rows);
      followedHeading.hidden = followedUsers.length === 0;
      followedChoices.hidden = followedUsers.length === 0;
    }
    const visitedPages = new Set();
    const seenIds = new Set();

    function syncPlayer(viewed = isWidgetViewed(root)) {
      const slide = slides[index];
      const source = playing && viewed ? slide?.embed : undefined;
      embed.hidden = !source;
      if (source && embed.getAttribute('src') !== source) {
        embed.title = slide.title;
        embed.src = source;
      } else if (!source) embed.removeAttribute('src');
    }

    function show() {
      const slide = slides[index];
      caption.hidden = !slide;
      if (slide) caption.textContent = slide.title;
      syncPlayer();
      previous.disabled = slides.length < 2;
      next.disabled = slides.length < 2 && !nextPage;
      open.disabled = !slide;
      const currentUser = slide?.username;
      const existingFollow = currentUser && followedUsers.find(item => item.username.toLocaleLowerCase('en-US') === currentUser.toLocaleLowerCase('en-US'));
      follow.disabled = !currentUser;
      follow.textContent = existingFollow ? 'Following · Unfollow' : 'Follow';
      follow.setAttribute('aria-pressed', String(Boolean(existingFollow)));
      play.textContent = playing ? 'Pause' : 'Play';
      position.textContent = slide ? (index + 1) + ' / ' + slides.length : '';
      nextSlideAt = Date.now() + Number(timing.value) * 1000;
    }

    function advance(direction, manual = false) {
      if (direction > 0 && index >= slides.length - 1 && nextPage) {
        const canRetryFailedPage = nextPageFailed && manual && !nextPageRetryUsed;
        if (!loading && (canRetryFailedPage || (!nextPageFailed && Date.now() >= nextPageAt))) {
          if (canRetryFailedPage) nextPageRetryUsed = true;
          void load(nextPage);
        }
        nextSlideAt = Date.now() + 1000;
        return;
      }
      if (slides.length < 2) return;
      index = (index + direction + slides.length) % slides.length;
      show();
      if (direction > 0 && index >= nextPrefetchIndex && nextPage && !nextPageFailed && Date.now() >= nextPageAt && !loading) void load(nextPage);
    }

    async function load(after) {
      if (!isWidgetViewed(root)) {
        request++;
        loading = false;
        nextRefreshAt = 0;
        return;
      }
      const id = ++request;
      const previousCount = slides.length;
      const requestedTags = [...selectedTags];
      const requestedSort = selectedSort;
      const requestedCategory = selectedCategory;
      const requestedSource = selectedSource;
      const activeUsers = followedUsers.filter(item => item.enabled).map(item => item.username);
      loading = true;
      if (!slides.length) status.textContent = 'Loading RedGIFs…';
      if (!after) nextRefreshAt = Date.now() + 300000;
      try {
        if (!api?.fetchWidget) throw new Error('RedGIFs slideshow requires the desktop app.');
        const source = requestedSource === 'followed' ? { type: 'followed' }
          : requestedSource.startsWith('user:') ? { type: 'user', username: requestedSource.slice(5) } : { type: 'all' };
        const page = await api.fetchWidget('redgifsSlideshow', { tags: requestedTags, sort: requestedSort, category: source.type === 'all' ? requestedCategory || undefined : undefined, source, users: source.type === 'followed' ? activeUsers : undefined, after });
        if (typeof page?.feedError === 'string' && page.feedError) throw new Error(page.feedError);
        if (!root.isConnected || id !== request) return;
        if (JSON.stringify(requestedTags) !== JSON.stringify(selectedTags) || requestedSort !== selectedSort || requestedCategory !== selectedCategory || requestedSource !== selectedSource || JSON.stringify(activeUsers) !== JSON.stringify(followedUsers.filter(item => item.enabled).map(item => item.username))) return;
        availableTags = Array.isArray(page?.suggestions)
          ? page.suggestions.filter(tag => typeof tag === 'string' && redgifsTagPattern.test(tag.trim())).map(tag => tag.trim()).slice(0, 60)
          : [];
        renderTagChoices();
        const cursor = typeof page?.after === 'string' && /^p[1-9]\d{0,2}o(?:0|[1-9]\d{0,3})s[a-f0-9]{10}$/.test(page.after) ? page.after : undefined;
        if (after) visitedPages.add(after);
        nextPage = cursor && cursor !== after && !visitedPages.has(cursor) ? cursor : undefined;
        const additions = (Array.isArray(page?.items) ? page.items : []).map(redgifsItem).filter(item => {
          if (!item || seenIds.has(item.id)) return false;
          seenIds.add(item.id);
          return true;
        });
        const wasEmpty = !slides.length;
        if (additions.length) slides = slides.concat(additions).slice(0, 1000);
        else nextPage = undefined;
        nextPageFailed = false;
        nextPageRetryUsed = false;
        nextPageAt = 0;
        nextPrefetchIndex = after ? Math.max(0, Math.min(previousCount + 8, slides.length - 2)) : Math.max(0, Math.min(8, slides.length - 2));
        status.textContent = slides.length ? '' : (selectedSource === 'followed' ? 'No RedGIFs were found for enabled followed users.' : selectedCategory ? 'No RedGIFs were found in this category.' : selectedTags.length ? 'No RedGIFs matched all selected tags.' : 'No RedGIFs are available right now.');
        if (wasEmpty) show();
        else {
          previous.disabled = slides.length < 2;
          next.disabled = slides.length < 2 && !nextPage;
          position.textContent = (index + 1) + ' / ' + slides.length;
        }
      } catch (error) {
        if (id === request) {
          if (after) {
            nextPageFailed = true;
            nextPageAt = Infinity;
          } else {
            nextPageAt = Date.now() + 30000;
          }
          status.textContent = (slides.length ? 'Last slides retained. ' : '') +
            String(error?.message || 'RedGIFs is temporarily unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
        }
      } finally {
        if (id === request) loading = false;
      }
    }

    function restartSelection() {
      request++;
      loading = false;
      slides = [];
      index = 0;
      nextPage = undefined;
      nextPageAt = 0;
      nextPrefetchIndex = 8;
      nextPageFailed = false;
      nextPageRetryUsed = false;
      visitedPages.clear();
      seenIds.clear();
      nextRefreshAt = 0;
      show();
      renderTagChoices();
      if (isWidgetViewed(root)) void load();
    }

    function setTags(values) {
      selectedTags = [...new Set(values.map(value => value.trim().replace(/\s+/g, ' ').slice(0, 40)).filter(value => redgifsTagPattern.test(value)).map(value => value.toLocaleLowerCase('en-US')))].slice(0, 3);
      state.redgifsTags = selectedTags;
      save();
      restartSelection();
    }

    function setCategory(value) {
      selectedCategory = typeof value === 'string' ? availableCategories.find(title => title.toLocaleLowerCase('en-US') === value.toLocaleLowerCase('en-US')) || '' : '';
      state.redgifsCategory = selectedCategory;
      save();
      restartSelection();
    }

    function setSort(value) {
      selectedSort = value === 'latest' || value === 'recent' ? 'latest' : value === 'top' ? 'top' : 'trending';
      state.redgifsSort = selectedSort;
      sort.value = selectedSort;
      save();
      restartSelection();
    }

    function setSource(value) {
      selectedSource = value === 'followed' || value.startsWith('user:') ? value : 'all';
      state.redgifsSource = selectedSource;
      selectedCategory = '';
      state.redgifsCategory = '';
      renderFollowedUsers(); renderTagChoices(); save(); restartSelection();
    }

    const addEnteredTag = () => {
      const value = tagEntry.value.trim();
      if (!value || selectedTags.length >= 3) return;
      setTags([...selectedTags, value]);
      tagEntry.value = '';
    };
    addTag.addEventListener('click', addEnteredTag);
    sort.addEventListener('change', () => setSort(sort.value));
    sourceSelect.addEventListener('change', () => setSource(sourceSelect.value));
    categoryEntry.addEventListener('input', renderTagChoices);
    tagEntry.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); addEnteredTag(); }
    });
    categories.addEventListener('click', () => {
      categoryPanel.hidden = !categoryPanel.hidden;
      categories.setAttribute('aria-expanded', String(!categoryPanel.hidden));
    });
    done.addEventListener('click', closePopover);
    const outside = event => {
      if (!categoryPanel.hidden && event.target !== categories && !categoryPanel.contains(event.target)) closePopover();
    };
    const escape = event => { if (event.key === 'Escape' && !categoryPanel.hidden) closePopover(); };
    document?.addEventListener?.('pointerdown', outside);
    document?.addEventListener?.('keydown', escape);
    previous.addEventListener('click', () => advance(-1, true));
    next.addEventListener('click', () => advance(1, true));
    play.addEventListener('click', () => { playing = !playing; show(); });
    timing.addEventListener('change', () => { state.redgifsSeconds = Number(timing.value); save(); show(); });
    open.addEventListener('click', () => {
      const link = slides[index]?.link;
      if (link) void api.openLink(link).catch(() => { status.textContent = 'Could not open this RedGIF.'; });
    });
    follow.addEventListener('click', () => {
      const username = slides[index]?.username;
      if (!username) return;
      const key = username.toLocaleLowerCase('en-US');
      const existing = followedUsers.find(item => item.username.toLocaleLowerCase('en-US') === key);
      followedUsers = existing ? followedUsers.filter(item => item !== existing) : [...followedUsers, { username, enabled: true }].slice(-20);
      state.redgifsFollowedUsers = followedUsers;
      if (existing && selectedSource === 'user:' + existing.username) selectedSource = 'all';
      state.redgifsSource = selectedSource;
      renderFollowedUsers(); save(); show();
      if (selectedSource === 'followed' || selectedSource.startsWith('user:')) restartSelection();
    });
    timing.value = [5, 8, 15, 30].includes(state.redgifsSeconds) ? state.redgifsSeconds
      : [5, 8, 15, 30].includes(state.redditSeconds) ? state.redditSeconds : 8;
    renderFollowedUsers();
    renderTagChoices();
    if (api?.fetchWidget) {
      void api.fetchWidget('redgifsCategories', {}).then(result => {
        if (!root.isConnected || result?.feedError) return;
        availableCategories = Array.isArray(result?.categories)
          ? [...new Set(result.categories.filter(title => typeof title === 'string' && title.length <= 80))]
          : [];
        if (selectedCategory && !availableCategories.some(title => title.toLocaleLowerCase('en-US') === selectedCategory.toLocaleLowerCase('en-US'))) {
          setCategory('');
          return;
        }
        renderTagChoices();
      }).catch(() => {});
    }
    const timer = setInterval(() => {
      if (!root.isConnected) {
        clearInterval(timer);
        document?.removeEventListener?.('pointerdown', outside);
        document?.removeEventListener?.('keydown', escape);
        syncPlayer(false);
        return;
      }
      const now = Date.now();
      const viewed = isWidgetViewed(root);
      if (viewed !== wasViewed) syncPlayer(viewed);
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
    if (widget.type === 'redditslideshow') return renderRedgifsSlideshow(content, widget, { node, button, api, save, isWidgetViewed });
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
    if (fixedFeed && retiredFeeds[fixedFeed]) {
      select.remove();
      status.textContent = retiredFeeds[fixedFeed];
      refresh.disabled = true;
      return;
    }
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
  return {registry,render,redgifsItem,selectFeedEntries};
})();
