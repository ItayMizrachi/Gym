/*
 * On-screen keyboard helpers, installed once for the whole app:
 * - starting to scroll closes the keyboard (as in native iOS lists), unless the drag starts on the field itself
 * - --vvh holds the visible height above the keyboard and --kb the part of the screen the keyboard covers,
 *   so sheets can sit on top of the keyboard instead of behind it
 */

function isField(el: Element | null): el is HTMLElement {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLInputElement) return !/^(button|checkbox|radio|range|file|submit|reset|color)$/.test(el.type)
  return (el as HTMLElement).isContentEditable
}

/** largest fixed-layer drift seen on this device (see pin() below) */
export const DRIFT_KEY = 'gymlog:drift3'
/** the last 'stuck keyboard' reading and what a reload did about it (see unstick below) */
export const STUCK_KEY = 'gymlog:stuck'

export function installKeyboardHelpers() {
  let y0: number | null = null
  document.addEventListener(
    'touchstart',
    (e) => {
      const a = document.activeElement
      y0 = isField(a) && !a.contains(e.target as Node) ? e.touches[0].clientY : null
    },
    { passive: true, capture: true }
  )
  document.addEventListener(
    'touchmove',
    (e) => {
      if (y0 == null) return
      if (Math.abs(e.touches[0].clientY - y0) > 10) {
        y0 = null
        const a = document.activeElement
        if (isField(a)) a.blur()
      }
    },
    { passive: true, capture: true }
  )

  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement.style
  const last = { vvh: '', kb: '' }
  const sync = () => {
    // only while a field is focused: iPhone does not always report the viewport growing back after the keyboard
    // closes, and a stale value would push sheets up and cut off their bottom
    const typing = isField(document.activeElement)
    const vvh = `${Math.round(typing ? vv.height : window.innerHeight)}px`
    const kb = `${typing ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0}px`
    // write only on a change: this runs on every scroll frame, and touching a root variable restyles the whole
    // page (on iPhone that made scrolling stutter and the header and tab bar lag behind)
    if (vvh !== last.vvh) root.setProperty('--vvh', (last.vvh = vvh))
    if (kb !== last.kb) root.setProperty('--kb', (last.kb = kb))
    pin(typing)
  }

  /*
   * iPhone (installed app, iOS 26) sometimes slides the whole fixed layer up while the page scrolls: the rest
   * player and the number pad float mid-screen and the sticky header leaves the top.
   */
  // how much taller the visible area is than the layout viewport when nothing is wrong (62px on the owner's phone)
  const base = vv.height - window.innerHeight
  const shown = { top: 0, bottom: 0 }
  /*
   * Moving the pieces back by what the visual viewport reports (deployed 2026-11-14) made things worse on the
   * phone: right after the keyboard closed, and while the page was pulled past its end, iPhone still reports
   * an offset although the fixed pieces are in place, so the header slid down the screen. Now it only records
   * the drift (Settings → 5 taps on "GymLog").
   */
  const pin = (typing: boolean) => {
    const max = document.documentElement.scrollHeight - window.innerHeight
    if (typing || window.scrollY < -1 || window.scrollY > max + 1) return
    const top = Math.max(0, Math.round(vv.offsetTop))
    const bottom = Math.max(0, Math.round(vv.offsetTop + vv.height - window.innerHeight - base))
    // also when the layout viewport got shorter than it has been (the phone kept part of the keyboard's height)
    const short = Math.max(0, Math.round(tallest - window.innerHeight))
    if (top > shown.top || bottom > shown.bottom || short > 4) {
      shown.top = Math.max(top, shown.top)
      shown.bottom = Math.max(bottom, shown.bottom)
      noteDrift(top, bottom, short)
    }
  }
  /*
   * Removed 2026-11-19: heal() re-laid out the page after the keyboard closed to bring the floating pieces back.
   * It did not fix the drift on the phone, and with the iPhone keyboard it threw the scroll position down by about
   * an exercise right after a set was typed and logged. Now only the drift is recorded, for Settings.
   */
  let tallest = window.innerHeight
  window.addEventListener('resize', () => {
    if (!isField(document.activeElement)) tallest = Math.max(tallest, window.innerHeight)
  })
  /** the largest drift seen, for Settings → 5 taps on "GymLog" (so a report from the phone carries numbers) */
  const noteDrift = (top: number, bottom: number, short = 0) => {
    try {
      const was = JSON.parse(localStorage.getItem(DRIFT_KEY) ?? '{}')
      if (top <= (was.top ?? 0) && bottom <= (was.bottom ?? 0) && short <= (was.short ?? 0)) return
      localStorage.setItem(
        DRIFT_KEY,
        JSON.stringify({
          top: Math.max(top, was.top ?? 0),
          bottom: Math.max(bottom, was.bottom ?? 0),
          short: Math.max(short, was.short ?? 0),
          tallest: Math.round(tallest),
          screen: window.screen?.height,
          client: document.documentElement.clientHeight,
          y: Math.round(window.scrollY),
          inner: window.innerHeight,
          vvh: Math.round(vv.height),
          vvTop: Math.round(vv.offsetTop),
          base: Math.round(base),
          at: new Date().toISOString().slice(0, 16)
        })
      )
    } catch {
      /* ignore */
    }
  }
  /*
   * Stuck keyboard (owner's iPhone, iOS 26 installed app, 2026-12-09 reading): with no field focused and no
   * keyboard, the phone still reported a visible area of 566 of 874 px moved down by 187 px, and the tab bar,
   * rest player and header were drawn by that stuck area until the app was closed. Closing the app fixes it, so
   * the app now reloads itself once it sees that state (no field focused for a while, the visible area much
   * shorter than the screen at the same width). Everything is saved, so a reload loses nothing; at most once a
   * minute. Each case is recorded with what the reload did, for Settings → 5 taps on "GymLog".
   */
  let lastFocusMove = Date.now()
  document.addEventListener('focusin', () => (lastFocusMove = Date.now()))
  document.addEventListener('focusout', () => (lastFocusMove = Date.now()))
  const reading = () => ({
    inner: window.innerHeight,
    vvh: Math.round(vv.height),
    vvw: Math.round(vv.width),
    innerW: window.innerWidth,
    vvTop: Math.round(vv.offsetTop),
    scale: Math.round(vv.scale * 100) / 100,
    nav: (() => {
      const r = document.querySelector('.nav')?.getBoundingClientRect()
      return r ? `${Math.round(r.top)}-${Math.round(r.bottom)}` : null
    })(),
    y: Math.round(window.scrollY),
    at: new Date().toISOString().slice(0, 19)
  })
  const isStuck = () =>
    !isField(document.activeElement) &&
    Date.now() - lastFocusMove > 1500 &&
    window.innerHeight - vv.height > 150 &&
    Math.abs(vv.width - window.innerWidth) < 2
  const RELOADED = 'gymlog:stuck-reload'
  // after a reload made for it: was it still stuck?
  try {
    const t = Number(sessionStorage.getItem(RELOADED) ?? 0)
    if (t && Date.now() - t < 30_000) {
      sessionStorage.removeItem(RELOADED)
      setTimeout(() => {
        try {
          const was = JSON.parse(localStorage.getItem(STUCK_KEY) ?? '{}')
          localStorage.setItem(STUCK_KEY, JSON.stringify({ ...was, after: { ...reading(), stuck: window.innerHeight - vv.height > 150 } }))
        } catch {
          /* ignore */
        }
      }, 1500)
    }
  } catch {
    /* ignore */
  }
  let stuckT: number | undefined
  const unstick = () => {
    window.clearTimeout(stuckT)
    if (!isStuck()) return
    // check again a moment later, so a keyboard that is just closing is not taken for a stuck one
    stuckT = window.setTimeout(() => {
      if (!isStuck()) return
      try {
        const last = Number(localStorage.getItem(RELOADED + ':at') ?? 0)
        localStorage.setItem(STUCK_KEY, JSON.stringify({ before: reading() }))
        if (Date.now() - last < 60_000) return
        localStorage.setItem(RELOADED + ':at', String(Date.now()))
        sessionStorage.setItem(RELOADED, String(Date.now()))
      } catch {
        return
      }
      location.reload()
    }, 1200)
  }

  vv.addEventListener('resize', sync)
  vv.addEventListener('scroll', sync)
  // the pull past the end is over once the page stops: look again then
  window.addEventListener('scrollend', () => {
    sync()
    unstick()
  })
  vv.addEventListener('resize', unstick)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && unstick())
  // the keyboard opens and closes a moment after focus moves: check right away and again once it has settled
  const later = () => {
    sync()
    setTimeout(sync, 120)
    setTimeout(sync, 450)
  }
  document.addEventListener('focusin', later)
  document.addEventListener('focusout', later)
  sync()
}
