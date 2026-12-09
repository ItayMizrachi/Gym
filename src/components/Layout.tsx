import { Component, ReactNode, Suspense, useEffect, useRef, useState } from 'react'
import { t as tr } from '../lib/i18n'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Dumbbell, TrendingUp, History, Scale, Settings, Check, SkipForward, Play, Trophy, Users, ChevronDown, AlertTriangle, Target } from 'lucide-react'
import '../styles/coach.css'
import { useStore } from '../lib/store'
import { Skeleton, SkeletonList } from './ui'
import { fmtClock, splitName } from '../lib/format'
import { beep } from '../lib/beep'
import { usePrefs } from '../lib/prefs'
import { cancelRestNotification, notifyPermission, scheduleRestNotification } from '../lib/notify'
import { cancelPush, ensurePush } from '../lib/push'
import { DUR, EASE, exitDelay, reducedMotion } from '../lib/motion'
import '../styles/workout-flow.css'
import '../styles/workout-premium.css'
import '../styles/navigation.css'
import { scrollToY } from '../lib/scroll'

const starts = (path: string, ...prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(p + '/'))

/** Bottom tabs. Each one stays lit on the screens you reach from it. */
const TABS = [
  { to: '/', label: 'Train', icon: Dumbbell, match: (p: string) => p === '/' || starts(p, '/workout', '/session', '/programs') },
  { to: '/profile', label: 'Progress', icon: TrendingUp, match: (p: string) => starts(p, '/profile', '/exercises', '/exercise') },
  { to: '/history', label: 'History', icon: History, match: (p: string) => starts(p, '/history') },
  { to: '/body', label: 'Body', icon: Scale, match: (p: string) => starts(p, '/body') },
  { to: '/settings', label: 'Settings', icon: Settings, match: (p: string) => starts(p, '/settings', '/help') }
]

const RING_R = 30
const RING_C = 2 * Math.PI * RING_R

function RestBar({ inSession }: { inSession: boolean }) {
  const rest = useStore((s) => s.rest)
  const clear = useStore((s) => s.clearRest)
  const adjust = useStore((s) => s.adjustRest)
  const restNotify = usePrefs((s) => s.restNotify)
  const [, tick] = useState(0)
  // the big full-screen timer (tap the ring); closes on its own when the rest ends
  const [big, setBig] = useState(false)
  useEffect(() => {
    if (!rest || rest.finished) setBig(false)
  }, [rest == null, rest?.finished])
  const serverOff = useRef(false)
  // each new rest may get a server alert again
  useEffect(() => {
    serverOff.current = false
  }, [rest?.endsAt])
  // this device can get alerts from the server once notifications are allowed
  useEffect(() => {
    if (restNotify && notifyPermission() === 'granted') void ensurePush()
  }, [restNotify])

  useEffect(() => {
    if (!rest) return
    const id = setInterval(() => {
      tick((n) => n + 1)
      const r = useStore.getState().rest
      // open on screen near the end: the app beeps itself, so the server alert is called off
      if (r && !r.finished && !serverOff.current && r.endsAt - Date.now() < 4000 && document.visibilityState === 'visible') {
        serverOff.current = true
        void cancelPush()
      }
      if (r && !r.finished && Date.now() >= r.endsAt) {
        const done = { ...r, finished: true }
        try {
          localStorage.setItem('gymlog:rest', JSON.stringify(done))
        } catch {
          /* ignore */
        }
        useStore.setState({ rest: done })
        if (localStorage.getItem('gymlog:sound') !== 'off') beep(3)
      }
    }, 250)
    return () => clearInterval(id)
  }, [rest?.endsAt, rest?.finished])

  // background alert: (re)scheduled whenever the end time moves, cancelled on skip / OK.
  // Reaching the end (finished) leaves it alone so the pending alert still fires while hidden.
  useEffect(() => {
    if (!rest || !restNotify) cancelRestNotification()
    else if (!rest.finished) scheduleRestNotification(rest.endsAt, rest.label)
  }, [rest?.endsAt, rest == null, restNotify])

  // rest over: say so for a few seconds, then get out of the way on its own (no button to tap between sets)
  useEffect(() => {
    if (!rest?.finished) return
    const id = setTimeout(() => {
      if (document.visibilityState === 'visible') useStore.getState().clearRest()
    }, 4000)
    const back = () => document.visibilityState === 'visible' && setTimeout(() => useStore.getState().rest?.finished && useStore.getState().clearRest(), 4000)
    document.addEventListener('visibilitychange', back)
    return () => {
      clearTimeout(id)
      document.removeEventListener('visibilitychange', back)
    }
  }, [rest?.finished, rest?.endsAt])

  if (!rest) return null
  const left = Math.max(0, (rest.endsAt - Date.now()) / 1000)
  const frac = rest.finished ? 1 : Math.min(1, Math.max(0, (rest.total - left) / rest.total))
  const label = rest.label && rest.label.includes(' · Set ') ? tr('Next: {x}', { x: rest.label }) : rest.label
  const ring = (size: number) => (
    <svg viewBox="0 0 72 72" aria-hidden width={size} height={size}>
      <circle className="track" cx="36" cy="36" r={RING_R} />
      <circle
        className="fill"
        cx="36"
        cy="36"
        r={RING_R}
        strokeDasharray={RING_C}
        strokeDashoffset={RING_C * (1 - frac)}
        transform="rotate(-90 36 36)"
      />
    </svg>
  )
  const controls = (
    <>
      <button className="btn sm rp-adj" onClick={() => adjust(-15)} aria-label="15 seconds less rest">
        −15
      </button>
      <button className="btn sm rp-adj" onClick={() => adjust(15)} aria-label="15 seconds more rest">
        +15
      </button>
      <button className="btn sm rp-skip" onClick={clear} aria-label={tr('Skip')}>
        <SkipForward size={16} /> <span>{tr('Skip')}</span>
      </button>
    </>
  )
  return (
    <>
      {/* one slim line: ring, what comes next, −15 / +15 / Skip; tap the ring for a big timer */}
      <div
        className={`rp ${rest.finished ? 'done' : ''} ${inSession ? 'full' : ''}`}
        role="timer"
        aria-live="off"
        // when it is over, a tap anywhere on it closes it sooner
        onClick={rest.finished ? clear : undefined}
      >
        <button className="rp-ring" onClick={() => !rest.finished && setBig(true)} aria-label={tr('Show a big timer')}>
          {ring(48)}
          <span className="rp-time">{rest.finished ? 'Go' : fmtClock(Math.ceil(left))}</span>
        </button>
        <div className="rp-body">
          <div className="rp-title">
            {rest.finished ? tr('Rest over') : tr('Resting')}
            {!rest.finished && <span className="muted"> · {fmtClock(rest.total)}</span>}
          </div>
          {label && <div className="rp-label ellipsis">{label}</div>}
        </div>
        {!rest.finished && <div className="rp-ctrl">{controls}</div>}
      </div>
      {big && !rest.finished && (
        <div className="rp-big" role="dialog" aria-modal="true" aria-label={tr('Resting')} onClick={() => setBig(false)}>
          <div className="rp-big-in" onClick={(e) => e.stopPropagation()}>
            <div className="rp-big-ring">
              {ring(260)}
              <div className="rp-big-time">
                <div className="t">{fmtClock(Math.ceil(left))}</div>
                <div className="of">{tr('Resting')} · {fmtClock(rest.total)}</div>
              </div>
            </div>
            {label && <div className="rp-big-label">{label}</div>}
            <div className="rp-big-ctrl">{controls}</div>
            <button className="btn ghost rp-big-close" onClick={() => setBig(false)}>
              <ChevronDown size={18} aria-hidden /> {tr('Back to the workout')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

/** A screen that fails to load (offline, or a missing file after an update) shows a calm message, not a blank page. */
class ScreenBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false })
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="card stack" role="alert" style={{ marginTop: 16 }}>
        <h2>{tr("This screen didn't load")}</h2>
        <div className="small muted">{tr("Check your connection and try again. Your workouts are safe on this device.")}</div>
        <button className="btn primary block" onClick={() => location.reload()}>
          {tr("Try again")}
        </button>
      </div>
    )
  }
}

function Toasts({ inSession }: { inSession: boolean }) {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  const [leaving, setLeaving] = useState<string[]>([])
  function tap(id: string) {
    const wait = exitDelay(DUR.fast)
    if (!wait) return dismiss(id)
    setLeaving((l) => [...l, id])
    setTimeout(() => {
      dismiss(id)
      setLeaving((l) => l.filter((x) => x !== id))
    }, wait)
  }
  // swipe a toast sideways (or up) to send it away; a tap works too
  const swipe = useRef<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null)
  const drag = (id: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      swipe.current = { id, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = swipe.current
      if (!s || s.id !== id) return
      s.dx = e.clientX - s.x
      s.dy = Math.min(0, e.clientY - s.y)
      if (Math.abs(s.dx) < 6 && s.dy > -6) return
      const el = e.currentTarget
      el.classList.add('swiping')
      el.style.transform = `translate(${s.dx}px, ${s.dy}px)`
      el.style.opacity = String(Math.max(0.2, 1 - Math.max(Math.abs(s.dx), -s.dy) / 220))
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = swipe.current
      swipe.current = null
      if (!s || s.id !== id) return
      const el = e.currentTarget
      const moved = Math.abs(s.dx) > 6 || s.dy < -6
      if (Math.abs(s.dx) > 70 || s.dy < -30) return dismiss(id)
      el.classList.remove('swiping')
      el.style.transform = ''
      el.style.opacity = ''
      if (!moved) tap(id)
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      swipe.current = null
      e.currentTarget.classList.remove('swiping')
      e.currentTarget.style.transform = ''
      e.currentTarget.style.opacity = ''
    }
  })
  // during a workout one toast at a time, so they never cover the sets
  const shown = inSession ? toasts.slice(-1) : toasts
  return (
    <div className={`toasts${inSession ? ' in-session' : ''}`} role="status" aria-live="polite">
      {shown.map((t) => {
        const body = (
          <>
            <div className="t">{t.text}</div>
            {t.sub && <div className="small muted">{t.sub}</div>}
          </>
        )
        return (
          <div
            key={t.id}
            className={`toast ${t.kind} has-ico${t.kind === 'info' ? ' ok' : ''}${leaving.includes(t.id) ? ' leaving' : ''}`}
            {...drag(t.id)}
            title={tr("Swipe or tap to dismiss")}
          >
            {/* every toast has a small icon: a record's trophy, a warning, a near-record target, or a tick */}
            <span className="toast-ico" aria-hidden>
              {t.kind === 'pr' ? <Trophy size={18} /> : t.kind === 'error' ? <AlertTriangle size={17} /> : t.kind === 'near' ? <Target size={17} /> : <Check size={17} strokeWidth={2.6} />}
            </span>
            <div className="grow">{body}</div>
          </div>
        )
      })}
    </div>
  )
}

function SyncDot() {
  const pending = useStore((s) => s.pending)
  const err = useStore((s) => s.syncError)
  const repo = useStore((s) => s.repo)
  const queued = useStore((s) => s.queued)
  // a change still waiting after a few seconds (offline, slow) is worth a word; a normal save is not
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    setStuck(false)
    if (!queued) return
    const id = setTimeout(() => setStuck(true), 4000)
    return () => clearTimeout(id)
  }, [queued > 0])
  if (!repo) return null
  // Saving is silent: only a failed save, or changes stuck waiting (offline), show up.
  // (Local mode is a developer tool and shows its label in dev builds only.)
  if (!err && !(queued && stuck) && (repo.mode === 'cloud' || !import.meta.env.DEV)) return null
  return (
    <div className="sync" role="status">
      <span aria-hidden className={`dot ${err ? 'err' : pending || queued ? 'busy' : ''}`} />
      {queued
        ? `${queued} change${queued === 1 ? '' : 's'} waiting to sync`
        : err
        ? 'not saved'
        : pending
        ? 'saving…'
        : repo.mode === 'cloud'
        ? 'synced'
        : 'This device only'}
    </div>
  )
}

/** "Workout in progress · 12:34 · Resume" strip above the nav on every tab while a session is open. */
function ResumeBar() {
  const nav = useNavigate()
  const active = useStore((s) => s.db.sessions.find((x) => !x.finished_at))
  const [, tick] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [active?.id])
  if (!active) return null
  const secs = Math.max(0, Math.floor((Date.now() - new Date(active.started_at).getTime()) / 1000))
  return (
    <button className="resume-bar" onClick={() => nav(`/session/${active.id}`)} aria-label={`Workout in progress: ${active.name}. Resume`}>
      <span className="resume-dot" aria-hidden />
      <span className="grow ellipsis">
        <b>{splitName(active.name)[0]}</b> <span className="muted">· {fmtClock(secs)}</span>
      </span>
      <span className="resume-go">
        <Play size={16} /> {tr("Resume")}
      </span>
    </button>
  )
}

export default function Layout() {
  const rest = useStore((s) => s.rest)
  const loc = useLocation()
  const inSession = loc.pathname.startsWith('/session')
  // coach screens swap the yellow for sky blue, so it is always clear which side you are on (styles/coach.css)
  // coach mode (a trainee's data in the whole app) and the coach screens swap the yellow for sky blue
  const coachingAs = useStore((s) => s.coaching)
  const coaching = coachingAs != null || loc.pathname.startsWith('/coach')
  useEffect(() => {
    if (coaching) document.documentElement.dataset.coach = ''
    else delete document.documentElement.dataset.coach
  }, [coaching])
  const screen = useRef<HTMLDivElement>(null)
  const firstScreen = useRef(true)
  // slide a finger along the tab bar to move between tabs (like iOS): the highlight jumps to the tab
  // under the finger, lifting the finger opens it. A plain tap still works as before.
  const navNav = useNavigate()
  const navRef = useRef<HTMLDivElement>(null)
  const [navDrag, setNavDrag] = useState<number | null>(null)
  // where the highlight bubble sits: on the active tab, or under the finger while sliding
  const [bubbleX, setBubbleX] = useState<number | null>(null)
  const [navW, setNavW] = useState(0)
  // the centre of each tab, measured from the links (the bar may have side padding, e.g. on iPhone)
  const [centers, setCenters] = useState<number[]>([])
  const navGesture = useRef<{ x: number; dragging: boolean; idx: number } | null>(null)
  const navSuppressClick = useRef(false)
  useEffect(() => {
    const el = navRef.current
    if (!el) return
    const measure = () => {
      setNavW(el.clientWidth)
      setCenters([...el.querySelectorAll('a')].map((a) => (a as HTMLElement).offsetLeft + (a as HTMLElement).offsetWidth / 2))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [inSession])
  const activeTab = TABS.findIndex((t) => t.match(loc.pathname))
  /** the tab whose centre is nearest the finger */
  const tabAt = (clientX: number) => {
    const r = navRef.current?.getBoundingClientRect()
    if (!r || !centers.length) return 0
    const x = clientX - r.left
    let best = 0
    centers.forEach((c, i) => {
      if (Math.abs(c - x) < Math.abs(centers[best] - x)) best = i
    })
    return best
  }
  const navSwipe = {
    onPointerDown: (e: React.PointerEvent) => {
      navGesture.current = { x: e.clientX, dragging: false, idx: tabAt(e.clientX) }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const g = navGesture.current
      if (!g) return
      if (!g.dragging && Math.abs(e.clientX - g.x) > 10) {
        g.dragging = true
        try {
          ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
        } catch {
          /* fine without capture */
        }
      }
      if (!g.dragging) return
      const i = tabAt(e.clientX)
      if (i !== g.idx) {
        g.idx = i
        try {
          navigator.vibrate?.(6)
        } catch {
          /* ignore */
        }
      }
      setNavDrag(i)
      const r = navRef.current!.getBoundingClientRect()
      // follow the finger, but never past the first or last tab, so the bubble stays inside the bar
      setBubbleX(Math.min(centers[centers.length - 1], Math.max(centers[0], e.clientX - r.left)))
    },
    onPointerUp: () => {
      const g = navGesture.current
      navGesture.current = null
      if (g?.dragging) {
        navSuppressClick.current = true
        setNavDrag(null)
        setBubbleX(null)
        const t = TABS[g.idx]
        if (!t.match(loc.pathname)) navNav(t.to)
        window.setTimeout(() => (navSuppressClick.current = false), 60)
      }
    },
    onPointerCancel: () => {
      navGesture.current = null
      setNavDrag(null)
      setBubbleX(null)
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (navSuppressClick.current) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
  }
  // a new screen starts at the top, not wherever the last one was scrolled to, and arrives with a short
  // fade and 6 px rise. 'top' rather than transform so fixed children (sheets, keypad) keep the viewport.
  useEffect(() => {
    scrollToY(0)
    if (firstScreen.current) {
      firstScreen.current = false // the very first screen already fades in from the boot screen
      return
    }
    if (reducedMotion() || !screen.current?.animate) return
    screen.current.getAnimations().forEach((a) => a.cancel()) // quick taps: restart, never stack
    screen.current.animate(
      [
        { opacity: 0, top: '6px' },
        { opacity: 1, top: '0px' }
      ],
      { duration: DUR.base, easing: EASE }
    )
  }, [loc.pathname])
  return (
    <>
      <SyncDot />
      <main className={`app ${rest ? 'has-rest' : ''} ${inSession ? 'in-session' : ''}`}>
        {coachingAs && !inSession && <CoachBar name={coachingAs.name} />}
        <div className="screen" ref={screen}>
        <ScreenBoundary resetKey={loc.pathname}>
        <Suspense
          fallback={
            <div className="stack" style={{ gap: 16, paddingTop: 8 }} aria-label={tr("Loading")}>
              <Skeleton w="45%" h={30} />
              <SkeletonList rows={4} />
            </div>
          }
        >
          <Outlet />
        </Suspense>
        </ScreenBoundary>
        </div>
      </main>
      <RestBar inSession={inSession} />
      <Toasts inSession={inSession} />
      {/* Train has its own big Resume card at the top */}
      {!inSession && !rest && loc.pathname !== '/' && <ResumeBar />}
      {/* the live workout gets the whole screen; the nav comes back when you leave it */}
      {!inSession && (
        <nav className="nav" aria-label={tr("Main")}>
          <div className={`nav-inner${navDrag != null ? ' dragging' : ''}`} ref={navRef} {...navSwipe}>
            {/* one bubble for the whole bar: it slides to the active tab, and follows the finger while sliding */}
            {navW > 0 && centers.length === TABS.length && (activeTab >= 0 || bubbleX != null) && (
              <span
                className={`nav-bubble${bubbleX != null ? ' held' : ''}`}
                aria-hidden
                // `translate`, not `transform`: the hold scale must not multiply the position
                style={{ translate: `${(bubbleX ?? centers[activeTab]) - 30}px 0` }}
              />
            )}
            {TABS.map((t, i) => {
              // while a finger slides along the bar, the highlight follows it; lifting opens that tab
              const on = navDrag != null ? navDrag === i : t.match(loc.pathname)
              return (
                <Link key={t.to} to={t.to} className={on ? 'active' : ''} aria-current={t.match(loc.pathname) ? 'page' : undefined}>
                  <span className="nav-ico" aria-hidden>
                    <t.icon size={22} />
                  </span>
                  {tr(t.label)}
                </Link>
              )
            })}
          </div>
        </nav>
      )}
    </>
  )
}

/** coach mode: whose training the app shows; tap the name to switch trainee, Exit for your own */
function CoachBar({ name }: { name: string }) {
  const nav = useNavigate()
  const stop = useStore((s) => s.stopCoaching)
  return (
    <div className="coach-bar" role="status">
      <button className="coach-bar-who" onClick={() => nav('/coach')} aria-label={tr('Coaching {name}. Switch trainee', { name })}>
        <Users size={16} aria-hidden />
        <span className="ellipsis">{tr('Coaching {name}', { name })}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <button
        className="coach-bar-exit"
        onClick={async () => {
          await stop()
          nav('/')
        }}
      >
        {tr('Exit')}
      </button>
    </div>
  )
}
