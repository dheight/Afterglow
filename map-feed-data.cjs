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
  return url && /\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])/i.test(url) ? url : undefined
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

function redditPreviewImage(post, base) {
  const sources = post?.preview?.images || []
  for (const image of sources) {
    const choices = [image?.source, ...(Array.isArray(image?.resolutions) ? [...image.resolutions].sort((a, b) =>
      (b?.width || 0) - (a?.width || 0)) : [])]
    for (const choice of choices) {
      const url = redditImageUrl(choice?.url, base)
      if (url) return url
    }
  }
}

function redditListingSlides(listing, base = 'https://www.reddit.com/') {
  const children = Array.isArray(listing?.data?.children) ? listing.data.children : []
  const slides = []
  const seen = new Set()
  const add = slide => {
    const key = slide.embed || slide.video || slide.image
    if (!key || seen.has(key) || slides.length >= 10) return
    seen.add(key)
    slides.push(slide)
  }
  for (const child of children) {
    const post = child?.data
    if (!post || (child.kind && child.kind !== 't3')) continue
    const title = String(post.title || 'Reddit post').trim().slice(0, 500)
    const rawLink = safeRedditMediaUrl(post.permalink, 'https://www.reddit.com/')
    const link = rawLink && /\/comments\/[a-z0-9]+\//i.test(new URL(rawLink).pathname) ? rawLink : undefined
    const urls = [post.url_overridden_by_dest, post.url, post.media?.oembed?.thumbnail_url,
      post.media_embed?.content, post.secure_media_embed?.content].filter(value => typeof value === 'string')
    const embed = redditRedgifsUrl(urls, base)
    const preview = redditPreviewImage(post, base)
    const videoRaw = post.secure_media?.reddit_video?.fallback_url || post.media?.reddit_video?.fallback_url ||
      post.preview?.reddit_video_preview?.fallback_url
    const video = redditVideoUrl(videoRaw, base) || redditVideoUrl(post.url_overridden_by_dest || post.url, base)
    if (embed) {
      add({ embed, image: preview, title, link })
      continue
    }
    if (video || post.is_video) {
      if (video) add({ video, image: preview, title, link })
      continue
    }
    const gallery = post.gallery_data?.items
    const metadata = post.media_metadata || {}
    if (Array.isArray(gallery)) {
      for (const item of gallery) {
        const media = metadata[item?.media_id]
        const source = media?.s || {}
        const asset = source.mp4 || source.gif || source.u || media?.p?.at(-1)?.u
        const galleryVideo = redditVideoUrl(source.mp4 || source.gif, base)
        const image = redditImageUrl(source.u || source.gif || asset, base)
        if (galleryVideo) add({ video: galleryVideo, image, title, link })
        else if (image) add({ image, title, link })
      }
      continue
    }
    const direct = redditImageUrl(post.url_overridden_by_dest || post.url, base)
    const image = direct || preview
    if (image) add({ image, title, link })
  }
  const after = typeof listing?.data?.after === 'string' && /^t3_[a-z0-9]{1,20}$/i.test(listing.data.after)
    ? listing.data.after : undefined
  return { slides, after, base }
}

function redditListingUrl(source, after) {
  const path = source.startsWith('r/') ? source + '.json' : source + '.json'
  const query = new URLSearchParams({ raw_json: '1', limit: '10' })
  if (after) query.set('after', after)
  return new URL('/' + path + '?' + query, 'https://www.reddit.com').href
}

function redditHostUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (url.hostname === 'reddit.com' || url.hostname.endsWith('.reddit.com')) ? url : undefined
  } catch { return undefined }
}

async function fetchRedditListing(source, after, fetch) {
  let cursor = after
  let base = 'https://www.reddit.com/'
  const slides = []
  const seen = new Set()
  let requests = 0
  const signal = AbortSignal.timeout(7000)
  let responseStatus
  for (let pageNumber = 0; pageNumber < 3 && slides.length < 10; pageNumber++) {
    let url = redditListingUrl(source, cursor)
    let redirects = 0
    let response
    while (true) {
      try {
        requests++
        response = await fetch(url, {
          credentials: 'omit', redirect: 'manual', signal,
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 AfterglowOverlay/1.4' },
        })
      } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error('Reddit public listing request timed out.')
        throw new Error('Could not reach Reddit for the public listing. Check your connection and try again.')
      }
      if (![301, 302, 303, 307, 308].includes(response.status)) break
      const location = response.headers?.get?.('location')
      let next
      try { if (location) next = redditHostUrl(new URL(location, url).href) } catch {}
      if (!next || redirects >= 3) throw new Error('Reddit listing redirected outside reddit.com or exceeded the redirect limit.')
      redirects++
      url = next.href
    }
    responseStatus = response.status
    if (!response.ok || !response.body) {
      if (response.status === 403) throw new Error('Reddit denied the public listing (HTTP 403). It may require sign-in, age access, or subreddit permission.')
      if (response.status === 404 || response.status === 410) throw new Error('Reddit could not find that subreddit or user listing (HTTP ' + response.status + ').')
      if (response.status === 429) throw new Error('Reddit rate limited the slideshow (HTTP 429). Wait before trying again.')
      if (response.status >= 500) throw new Error('Reddit is temporarily unavailable (HTTP ' + response.status + ').')
      throw new Error('Reddit could not return a public listing (HTTP ' + response.status + ').')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let text = ''
    let length = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > 4 * 1024 * 1024) {
        await reader.cancel()
        throw new Error('Reddit listing exceeded the 4 MB size limit.')
      }
      text += decoder.decode(value, { stream: true })
    }
    let listing
    try { listing = JSON.parse(text + decoder.decode()) } catch { throw new Error('Reddit returned an unreadable public listing.') }
    if (!Array.isArray(listing?.data?.children)) throw new Error('Reddit returned an unreadable public listing.')
    const page = redditListingSlides(listing, url)
    for (const slide of page.slides) {
      const key = slide.embed || slide.video || slide.image
      if (seen.has(key) || slides.length >= 10) continue
      seen.add(key)
      slides.push(slide)
    }
    const nextCursor = typeof page.after === 'string' && page.after !== cursor ? page.after : undefined
    base = page.base || base
    cursor = nextCursor
    if (!cursor) break
  }
  if (!slides.length) throw new Error('Reddit listing contained no supported image or video posts.')
  return { slides, after: cursor, base, listingRequests: requests, listingStatus: responseStatus }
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
    return fetchRedditListing(normalizedSource, after, fetch)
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
module.exports = { fetchMapFeed, redditListingSlides, redditListingUrl }
