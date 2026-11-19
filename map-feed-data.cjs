'use strict'

const presets = {
  ars: 'https://feeds.arstechnica.com/arstechnica/index',
  redditGaming: 'https://www.reddit.com/r/gaming/.rss',
  redditTechnology: 'https://www.reddit.com/r/technology/.rss',
  twiv: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCZ7AeeVbyslLM_8-nVy2B8Q',
  bbc: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  verge: 'https://www.theverge.com/rss/index.xml',
}


async function fetchRss(feed, fetch) {
  const response = await fetch(feed, {
    credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(7500),
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', 'User-Agent': 'AfterglowOverlay/1.3' },
  })
  if (!response.ok || !response.body) throw new Error('This feed is unavailable (HTTP ' + response.status + ').')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let xml = ''
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 1024 * 1024) {
      await reader.cancel()
      throw new Error('The feed exceeds 1 MB.')
    }
    xml += decoder.decode(value, { stream: true })
  }
  return { xml: xml + decoder.decode(), base: response.url || feed }
}

function safeRedditMediaUrl(value, base = 'https://www.reddit.com/') {
  try {
    const url = new URL(String(value).replaceAll('&amp;', '&'), base)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined
    return url.href
  } catch { return undefined }
}

function redditImageUrl(value, base) {
  const url = safeRedditMediaUrl(value, base)
  if (!url || !/\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])/i.test(url)) return undefined
  try {
    return ['i.redd.it', 'preview.redd.it', 'external-preview.redd.it', 'media.redgifs.com'].includes(new URL(url).hostname) ? url : undefined
  } catch { return undefined }
}

function redditVideoUrl(value, base) {
  const url = safeRedditMediaUrl(value, base)
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    return ['v.redd.it', 'preview.redd.it', 'i.redd.it'].includes(parsed.hostname) &&
      (/\.(?:mp4|webm)$/i.test(parsed.pathname) || parsed.searchParams.get('format') === 'mp4') ? url : undefined
  } catch { return undefined }
}

function redditRedgifsUrl(values, base) {
  for (const value of values) {
    const safe = safeRedditMediaUrl(value, base)
    if (!safe) continue
    try {
      const url = new URL(safe)
      const match = ['redgifs.com', 'www.redgifs.com'].includes(url.hostname) && url.pathname.match(/^\/(?:watch|ifr)\/([a-z0-9-]{1,100})\/?$/i)
      if (match) return 'https://www.redgifs.com/ifr/' + match[1].toLowerCase()
      const poster = url.hostname === 'media.redgifs.com' && url.pathname.match(/^\/([a-z0-9]{1,100})-(?:mobile|poster)\.jpg$/i)
      if (poster) return 'https://www.redgifs.com/ifr/' + poster[1].toLowerCase()
    } catch {}
  }
}

function redditHtmlUrl(source, after) {
  const url = new URL('/' + source.replace(/^\//, '').replace(/\/$/, '') + '/', 'https://www.reddit.com')
  url.searchParams.set('count', '10')
  if (after) url.searchParams.set('after', after)
  return url.href
}

function redditHostUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (url.hostname === 'reddit.com' || url.hostname.endsWith('.reddit.com')) ? url : undefined
  } catch { return undefined }
}

function decodeHtml(value) {
  return String(value).replace(/&(#x[\da-f]{1,6}|#\d{1,7}|amp|quot|apos|lt|gt);/gi, (entity, code) => {
    if (code[0] === '#') {
      const hex = code[1]?.toLowerCase() === 'x'
      const number = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10)
      try { return Number.isFinite(number) && number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : '\uFFFD' } catch { return '\uFFFD' }
    }
    return ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[code.toLowerCase()] || entity
  })
}

function parseTag(source) {
  let index = 0
  const length = source.length
  let closing = false
  if (source[index] === '/') { closing = true; index++ }
  while (/\s/.test(source[index] || '')) index++
  const nameStart = index
  while (index < length && /[\w:-]/.test(source[index])) index++
  if (index === nameStart) return null
  const tag = source.slice(nameStart, index).toLowerCase()
  const attrs = Object.create(null)
  while (!closing && index < length) {
    while (/\s/.test(source[index] || '')) index++
    if (source[index] === '/' || index >= length) break
    const attrStart = index
    while (index < length && !/[\s=/>]/.test(source[index])) index++
    if (index === attrStart) { index++; continue }
    const name = source.slice(attrStart, index).toLowerCase()
    while (/\s/.test(source[index] || '')) index++
    let value = ''
    if (source[index] === '=') {
      index++
      while (/\s/.test(source[index] || '')) index++
      const quote = source[index] === '"' || source[index] === "'" ? source[index++] : ''
      const valueStart = index
      if (quote) {
        while (index < length && source[index] !== quote) index++
        value = source.slice(valueStart, index)
        if (source[index] === quote) index++
      } else {
        while (index < length && !/[\s>]/.test(source[index])) index++
        value = source.slice(valueStart, index)
      }
    }
    if (!Object.hasOwn(attrs, name)) attrs[name] = decodeHtml(value)
  }
  return { tag, attrs, closing, selfClosing: /\/\s*$/.test(source) }
}

function parseHtmlTree(html) {
  const root = { tag: '#root', attrs: Object.create(null), children: [] }
  const stack = [root]
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
  let index = 0
  let tokenCount = 0
  while (index < html.length) {
    const opening = html.indexOf('<', index)
    if (opening < 0) break
    const text = html.slice(index, opening)
    if (text) stack[stack.length - 1].children.push(decodeHtml(text))
    if (html.startsWith('<!--', opening)) {
      const end = html.indexOf('-->', opening + 4)
      index = end < 0 ? html.length : end + 3
      continue
    }
    let end = opening + 1
    let quote = ''
    while (end < html.length) {
      const char = html[end]
      if (quote) { if (char === quote) quote = '' }
      else if (char === '"' || char === "'") quote = char
      else if (char === '>') break
      end++
    }
    if (end >= html.length) break
    index = end + 1
    const descriptor = parseTag(html.slice(opening + 1, end))
    if (!descriptor) continue
    if (++tokenCount > 80000) throw new Error('Reddit page contains too many HTML elements.')
    if (descriptor.closing) {
      for (let position = stack.length - 1; position > 0; position--) {
        if (stack[position].tag === descriptor.tag) { stack.length = position; break }
      }
      continue
    }
    const node = { tag: descriptor.tag, attrs: descriptor.attrs, children: [], parent: stack[stack.length - 1] }
    stack[stack.length - 1].children.push(node)
    if (!descriptor.selfClosing && !voidTags.has(descriptor.tag)) stack.push(node)
    if (descriptor.tag === 'script' || descriptor.tag === 'style') {
      const close = html.toLowerCase().indexOf('</' + descriptor.tag, index)
      if (close < 0) break
      index = close
    }
  }
  return root
}

function descendants(node, predicate, output = []) {
  for (const child of node.children || []) {
    if (!child || typeof child !== 'object') continue
    if (predicate(child)) output.push(child)
    descendants(child, predicate, output)
  }
  return output
}

function nodeText(node) {
  let output = ''
  for (const child of node.children || []) {
    if (typeof child === 'string') output += child
    else if (child && typeof child === 'object') output += ' ' + nodeText(child)
    if (output.length >= 1000) break
  }
  return output.replace(/\s+/g, ' ').trim().slice(0, 500)
}

function attr(node, ...names) {
  for (const name of names) {
    const value = node.attrs?.[name]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

function srcsetUrls(value) {
  return String(value || '').split(',').map(candidate => {
    const parts = candidate.trim().split(/\s+/)
    const width = Number.parseInt(parts[1] || '0', 10)
    return { url: parts[0], width: Number.isFinite(width) ? width : 0 }
  }).filter(candidate => candidate.url).sort((a, b) => b.width - a.width).map(candidate => candidate.url)
}

function packagedMediaUrls(value) {
  if (typeof value !== 'string' || value.length > 100000) return []
  let parsed
  try { parsed = JSON.parse(value) } catch { return [] }
  const urls = []
  const allowed = new Set(['poster', 'preview', 'previewUrl', 'src', 'url', 'fallbackUrl', 'fallback_url', 'mp4', 'gif', 'dashUrl'])
  const visit = (object, depth = 0) => {
    if (!object || typeof object !== 'object' || depth > 6) return
    for (const [key, child] of Object.entries(object)) {
      if (allowed.has(key) && typeof child === 'string') urls.push(child)
      else if (child && typeof child === 'object') visit(child, depth + 1)
    }
  }
  visit(parsed)
  return urls
}

function decoy(node) {
  for (let current = node; current; current = current.parent) {
    const classes = String(current.attrs?.class || '').toLowerCase()
    if (current.tag === 'shreddit-comment' || /(?:^|[\s_-])(?:avatar|profile|comment|permalink)(?:$|[\s_-])/.test(classes)) return true
  }
  return false
}

function redditPostSlides(post, base) {
  const descendantsInPost = descendants(post, () => true)
  const postId = attr(post, 'post-id', 'data-post-id', 'id')
  const cursor = postId && (/^t3_[a-z0-9]{1,20}$/i.test(postId) ? postId : /^[a-z0-9]{1,20}$/i.test(postId) ? 't3_' + postId : undefined)
  const title = (attr(post, 'post-title', 'data-title', 'title') ||
    nodeText(descendantsInPost.find(node => /^(?:h1|h2|h3|h4)$/.test(node.tag) || node.attrs?.slot === 'title') || post) || 'Reddit post').slice(0, 500)
  const rawLink = [attr(post, 'permalink', 'post-url'), ...descendantsInPost.filter(node => node.tag === 'a' && !decoy(node)).map(node => attr(node, 'href'))]
    .find(value => {
      const url = safeRedditMediaUrl(value, base)
      return url && /\/comments\/[a-z0-9]+(?:\/|$)/i.test(new URL(url).pathname)
    })
  const link = rawLink ? safeRedditMediaUrl(rawLink, base) : undefined
  const candidates = [attr(post, 'content-href', 'data-url', 'url', 'data-href-url')]
  const imageCandidates = []
  const videoCandidates = []
  const embedCandidates = []
  const galleries = []
  const addCandidate = (value, target = candidates) => { if (value) target.push(value) }
  for (const node of descendantsInPost) {
    if (decoy(node)) continue
    if (node.tag === 'faceplate-img' || (node.tag === 'img' && (node.attrs?.['data-post-media-primary'] !== undefined || /(?:^|\s)preview-image(?:\s|$)/i.test(node.attrs?.class || '')))) {
      addCandidate(attr(node, 'src', 'data-lazy-src') || srcsetUrls(attr(node, 'srcset', 'data-lazy-srcset'))[0], imageCandidates)
    }
    if (node.tag === 'shreddit-player') {
      addCandidate(attr(node, 'preview', 'poster', 'data-preview'), imageCandidates)
      addCandidate(attr(node, 'src'), videoCandidates)
      for (const value of packagedMediaUrls(attr(node, 'packaged-media-json'))) addCandidate(value, candidates)
    }
    if (node.tag === 'a') addCandidate(attr(node, 'href'))
    if (/gallery-carousel/.test(node.tag)) galleries.push(node)
  }
  const allCandidates = [...candidates, ...videoCandidates]
  for (const value of allCandidates.filter(Boolean)) {
    const safe = safeRedditMediaUrl(value, base)
    if (!safe) continue
    const embed = redditRedgifsUrl([safe], base)
    const video = redditVideoUrl(safe, base)
    const image = redditImageUrl(safe, base)
    if (embed) embedCandidates.push(embed)
    else if (video) videoCandidates.push(video)
    else if (image) imageCandidates.push(image)
  }
  const unique = values => [...new Set(values)]
  const poster = unique(imageCandidates)[0]
  let mediaSlides
  if (unique(embedCandidates).length) mediaSlides = [{ embed: unique(embedCandidates)[0], image: poster }]
  else if (unique(videoCandidates).length) mediaSlides = [{ video: unique(videoCandidates)[0], image: poster }]
  else if (galleries.length) {
    mediaSlides = []
    for (const gallery of galleries) {
      for (const image of descendants(gallery, child => child.tag === 'img' || child.tag === 'faceplate-img')) {
        if (decoy(image)) continue
        const value = attr(image, 'src', 'data-lazy-src') || srcsetUrls(attr(image, 'srcset', 'data-lazy-srcset'))[0]
        const safeImage = redditImageUrl(value, base)
        if (safeImage) mediaSlides.push({ image: safeImage })
        if (mediaSlides.length >= 10) break
      }
      if (mediaSlides.length >= 10) break
    }
  } else if (poster) mediaSlides = [{ image: poster }]
  else mediaSlides = []
  const slides = unique(mediaSlides.map(slide => slide.embed || slide.video || slide.image))
    .map(key => ({ ...mediaSlides.find(slide => (slide.embed || slide.video || slide.image) === key), title, link, postId: cursor }))
  return { slides, cursor }
}

function extractRenderedRedditPage(html, base = 'https://www.reddit.com/') {
  const tree = parseHtmlTree(html)
  const posts = descendants(tree, node => node.tag === 'shreddit-post')
  const slides = []
  const seen = new Set()
  let after
  let consumedPosts = 0
  for (const post of posts) {
    const parsed = redditPostSlides(post, base)
    if (parsed.slides.length) {
      for (const slide of parsed.slides) {
        const key = slide.embed || slide.video || slide.image
        if (seen.has(key) || slides.length >= 10) continue
        seen.add(key)
        slides.push(slide)
      }
    }
    if (parsed.cursor) after = parsed.cursor
    consumedPosts++
    if (slides.length >= 10) break
  }
  return { slides, after, base, postCount: posts.length, consumedPosts }
}

async function readHtmlBody(response) {
  if (!response.body) throw new Error('Reddit returned an empty page response.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let html = ''
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 4 * 1024 * 1024) {
      await reader.cancel()
      throw new Error('Reddit page exceeded the 4 MB size limit.')
    }
    html += decoder.decode(value, { stream: true })
  }
  return html + decoder.decode()
}

async function fetchRedditHtml(source, after, fetch) {
  let cursor = after
  let base = 'https://www.reddit.com/'
  const slides = []
  const seen = new Set()
  let requests = 0
  let lastAfter = after
  const signal = AbortSignal.timeout(7000)
  for (let pageNumber = 0; pageNumber < 3 && slides.length < 10; pageNumber++) {
    let url = redditHtmlUrl(source, cursor)
    let redirects = 0
    let response
    while (true) {
      try {
        requests++
        response = await fetch(url, {
          credentials: 'omit', redirect: 'manual', signal,
          headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'AfterglowOverlay/1.4' },
        })
      } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error('Reddit public page request timed out.')
        throw new Error('Could not reach Reddit for the public page. Check your connection and try again.')
      }
      if (![301, 302, 303, 307, 308].includes(response.status)) break
      const location = response.headers?.get?.('location')
      let next
      try { if (location) next = redditHostUrl(new URL(location, url).href) } catch {}
      if (!next || redirects >= 3) throw new Error('Reddit page redirected outside reddit.com or exceeded the redirect limit.')
      redirects++
      url = next.href
    }
    if (!response.ok || !response.body) {
      if (response.status === 403) throw new Error('Reddit denied the public page (HTTP 403). It may require sign-in, age access, or subreddit permission.')
      if (response.status === 404 || response.status === 410) throw new Error('Reddit could not find that subreddit or user page (HTTP ' + response.status + ').')
      if (response.status === 429) throw new Error('Reddit rate limited the slideshow (HTTP 429). Wait before trying again.')
      if (response.status >= 500) throw new Error('Reddit is temporarily unavailable (HTTP ' + response.status + ').')
      throw new Error('Reddit could not return the requested page (HTTP ' + response.status + ').')
    }
    const contentType = response.headers?.get?.('content-type') || ''
    if (!/^text\/html\b|^application\/xhtml\+xml\b/i.test(contentType)) throw new Error('Reddit did not return an HTML page.')
    const page = extractRenderedRedditPage(await readHtmlBody(response), response.url || url)
    for (const slide of page.slides) {
      const key = slide.embed || slide.video || slide.image
      if (seen.has(key) || slides.length >= 10) continue
      seen.add(key)
      slides.push(slide)
    }
    const validCursor = typeof page.after === 'string' && /^t3_[a-z0-9]{1,20}$/i.test(page.after) ? page.after : undefined
    const nextCursor = validCursor && validCursor !== cursor ? validCursor : undefined
    base = page.base || base
    if (validCursor) lastAfter = validCursor
    cursor = nextCursor
    if (!cursor) break
  }
  if (!slides.length) throw new Error('Reddit page contained no supported image or video posts.')
  return { slides, after: lastAfter, base, pageRequests: requests }
}

function fetchMapFeed(type, args, { fetch, jsonFetch, apiResult }) {
  if (type === 'rss') {
    if (!Object.hasOwn(presets, args?.id)) throw new Error('Choose a feed preset.')
    return apiResult('rss:' + args.id, 300000, () => fetchRss(presets[args.id], fetch))
  }
  if (type === 'redditSlideshow') {
    const source = typeof args?.source === 'string' ? args.source.trim().match(/^\/?(?:r\/([a-z0-9_]{2,32}(?:\+[a-z0-9_]{2,32}){0,49})|(?:u|user)\/([a-z0-9_-]{2,32}))\/?$/i) : null
    if (!source) throw new Error('Enter r/news+games, r/games, or u/username.')
    const after = args.after
    if (after !== undefined && (typeof after !== 'string' || !/^t3_[a-z0-9]{1,20}$/i.test(after))) {
      throw new Error('Invalid Reddit page cursor.')
    }
    const normalizedSource = source[1] ? 'r/' + source[1] : 'user/' + source[2] + '/submitted'
    return fetchRedditHtml(normalizedSource, after, fetch)
  }
  const { latitude, longitude } = args || {}
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Error('Choose a valid map center.')
  const scales = { local: 0.06, metro: 0.25, regional: 1, wide: 2 }
  const scale = Object.hasOwn(scales, args.zoom) ? scales[args.zoom] : scales.regional
  const latitudeSpan = 17 * scale
  const longitudeSpan = 27.5 * scale
  const latitudeLimit = 90 - latitudeSpan / 2
  const center = { lat: Math.max(-latitudeLimit, Math.min(latitudeLimit, latitude)), lon: longitude }
  const points = Array.from({length: 25}, (_, i) => ({
    lat: +(center.lat + ((i / 5 | 0) - 2) * latitudeSpan / 5).toFixed(4),
    lon: +(((center.lon + (i % 5 - 2) * longitudeSpan / 5 + 540) % 360) - 180).toFixed(4),
  }))
  const query = new URLSearchParams({
    latitude: points.map(p => p.lat).join(','), longitude: points.map(p => p.lon).join(','),
    current: 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m', temperature_unit: 'fahrenheit',
  })
  return apiResult('weathermap:' + query, 600000, async () => {
    const response = await jsonFetch('https://api.open-meteo.com/v1/forecast?' + query, 'Open-Meteo weather map', {directFallback: true})
    if (!Array.isArray(response) || response.length !== points.length) throw new Error('Open-Meteo did not return the regional grid.')
    return { center, latitudeSpan, longitudeSpan, cells: points.map((point, index) => ({...point, ...(response[index]?.current || {})})) }
  })
}
module.exports = { fetchMapFeed, redditHtmlUrl, extractRenderedRedditPage }
