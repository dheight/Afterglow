'use strict'

const MAX_WAIT_MS = 18000
const MAX_SLIDES = 80

function redditPageUrl(source, after) {
  if (typeof source !== 'string' || !/^(?:r\/[a-z0-9_]{2,32}(?:\+[a-z0-9_]{2,32}){0,49}|user\/[a-z0-9_-]{2,32}\/submitted)$/i.test(source)) {
    throw new Error('Enter r/news+games, r/games, or u/username.')
  }
  if (after !== undefined && (typeof after !== 'string' || !/^t3_[a-z0-9]{1,20}$/i.test(after))) {
    throw new Error('Invalid Reddit page cursor.')
  }
  const url = new URL('/' + source.replace(/^user\//, 'user/'), 'https://www.reddit.com')
  if (after) url.searchParams.set('after', after)
  return url.href
}

function extractRenderedRedditPage() {
  const validUrl = (value) => {
    try {
      const url = new URL(value, location.href)
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
      return url.href
    } catch { return null }
  }
  const posts = [...document.querySelectorAll('shreddit-post, .thing.link')]
  const slides = []
  const seen = new Set()
  const add = (slide) => {
    const key = slide.embed || slide.video || slide.image
    if (!key || seen.has(key) || slides.length >= 80) return
    seen.add(key)
    slides.push(slide)
  }
  for (const post of posts) {
    const title = String(post.getAttribute('post-title') || post.getAttribute('data-title') ||
      post.querySelector('[slot="title"], h1, h2, h3, .title')?.textContent || 'Reddit post').trim().slice(0, 500)
    const permalink = validUrl(post.getAttribute('permalink') || post.querySelector('a[href*="/comments/"]')?.href)
    const link = permalink && /\/comments\/[a-z0-9]+\//i.test(new URL(permalink).pathname) ? permalink : undefined
    const mediaRoots = [post, post.shadowRoot].filter(Boolean)
    const media = mediaRoots.flatMap(root => [...root.querySelectorAll('img, video, source, iframe, a[href]')])
    const candidates = media.flatMap((element) => [element.currentSrc, element.src, element.getAttribute('src'),
      element.getAttribute('poster'), element.getAttribute('href'), element.getAttribute('content'),
      element.getAttribute('srcset')?.split(',').pop()?.trim().split(/\s+/)[0]].filter(Boolean)
      .map(validUrl).filter(Boolean))
    const redgifs = candidates.map((value) => {
      try {
        const url = new URL(value)
        const match = ['redgifs.com', 'www.redgifs.com'].includes(url.hostname) && url.pathname.match(/^\/(?:watch|ifr)\/([a-z0-9-]{1,100})\/?$/i)
        return match ? 'https://www.redgifs.com/ifr/' + match[1].toLowerCase() : null
      } catch { return null }
    }).find(Boolean)
    const video = candidates.find((value) => {
      try {
        const url = new URL(value)
        return ['v.redd.it', 'preview.redd.it', 'i.redd.it'].includes(url.hostname) &&
          (/\.(?:mp4|webm)$/i.test(url.pathname) || url.searchParams.get('format') === 'mp4')
      } catch { return false }
    })
    const image = candidates.find((value) => {
      try {
        const url = new URL(value)
        return /\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname) &&
          (['i.redd.it', 'preview.redd.it', 'media.redgifs.com'].includes(url.hostname) ||
            media.some(element => element.tagName === 'A' && validUrl(element.href) === value))
      } catch { return false }
    })
    if (redgifs) add({ embed: redgifs, image, title, link })
    else if (video) add({ video, image, title, link })
    else if (image) add({ image, title, link })
  }
  const lastId = posts.map(post => [post.getAttribute('id'), post.getAttribute('data-fullname'),
    post.getAttribute('thingid'), post.getAttribute('post-id')].filter(Boolean).join(' '))
    .map(value => value.match(/t3_[a-z0-9]{1,20}/i)?.[0]).filter(Boolean).at(-1)
  const nextLink = [...document.querySelectorAll('a[rel="next"], a[href*="after="]')]
    .map(anchor => { try { return new URL(anchor.href, location.href).searchParams.get('after') } catch { return null } })
    .find(value => /^t3_[a-z0-9]{1,20}$/i.test(value || ''))
  const after = nextLink || (lastId && lastId.startsWith('t3_') ? lastId : lastId ? 't3_' + lastId : undefined)
  const errorText = document.querySelector('shreddit-subreddit-header')?.getAttribute('name') || ''
  const titleText = document.title || ''
  const unavailable = /page not found|community not found|subreddit does not exist|you\s+must\s+be\s+18/i.test(titleText + ' ' + document.body?.innerText?.slice(0, 1000))
  return { slides, after, base: location.href, unavailable, pageTitle: titleText, community: errorText }
}

function createRedditPageLoader({ BrowserWindow, session, timeoutMs = MAX_WAIT_MS }) {
  if (typeof BrowserWindow !== 'function' || !session) throw new TypeError('Electron BrowserWindow and session are required.')
  const partition = typeof session === 'function' ? session() : session
  return async function redditPageLoader({ source, after } = {}) {
    const url = redditPageUrl(source, after)
    let window
    let timeout
    try {
      window = new BrowserWindow({
        show: false,
        width: 1100,
        height: 900,
        webPreferences: { session: partition, javascript: true, contextIsolation: true, sandbox: true, nodeIntegration: false },
      })
      window.setMenu?.(null)
      const navigation = window.loadURL(url)
      await Promise.race([navigation, new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Reddit page loading timed out.')), timeoutMs)
      })])
      if (window.isDestroyed?.()) throw new Error('Reddit page closed before it finished loading.')
      const script = `(${extractRenderedRedditPage.toString()})()`
      const started = Date.now()
      let page
      do {
        page = await window.webContents.executeJavaScript(script, true)
        if (page?.slides?.length || page?.unavailable || Date.now() - started >= 2500) break
        await new Promise(resolve => setTimeout(resolve, 250))
      } while (Date.now() - started < 2500)
      if (page?.unavailable) throw new Error('This Reddit page is unavailable or requires Reddit access.')
      if (!page || !Array.isArray(page.slides)) throw new Error('Reddit did not render a readable post page.')
      if (!page.slides.length) throw new Error('Reddit loaded the page but rendered no supported image or video posts.')
      return { slides: page.slides.slice(0, MAX_SLIDES), after: page.after, base: url }
    } catch (error) {
      if (/ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|ERR_TIMED_OUT/i.test(String(error?.message))) {
        throw new Error('Could not load the Reddit page. Check your connection and try again.')
      }
      throw error
    } finally {
      clearTimeout(timeout)
      if (window && !window.isDestroyed?.()) window.destroy()
    }
  }
}

module.exports = { createRedditPageLoader, redditPageUrl, extractRenderedRedditPage }
