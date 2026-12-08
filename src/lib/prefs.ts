import { create } from 'zustand'
import type { BodyGoal } from './weightPace'

/** Per-device workout preferences (kept in localStorage, like the other Settings flags). */
export interface Prefs {
  /** weight added when every work set reached the top of the rep range */
  increment: number
  barKg: number
  /** plate sizes available in the gym, per side, largest first */
  plates: number[]
  showRpe: boolean
  restNotify: boolean
  /** show the running workout on the lock screen ("now playing" card) */
  lockScreen: boolean
  /** workouts a week the user aims for (1–7), shown as a ring on Home */
  weeklyGoal: number
  /** on starting a workout, add warm-up sets to the first heavy barbell or plate-loaded lift of each muscle */
  autoWarmup: boolean
  /** rest after a warm-up set, in seconds (0 = no timer); one value for every exercise */
  warmupRest: number
  /** body weight goal for the pace indicator on Body */
  bodyGoal: BodyGoal
  /** the progress photo (metric id) shown see-through in the guided camera */
  bodyRefPhoto: string | null
}

export const DEFAULT_PREFS: Prefs = {
  increment: 2.5,
  barKg: 20,
  plates: [25, 20, 15, 10, 5, 2.5, 1.25],
  showRpe: false,
  restNotify: false,
  lockScreen: false,
  weeklyGoal: 3,
  autoWarmup: true,
  warmupRest: 30,
  // most people logging weight in a gym app are building; the owner is (2026-11-29). One tap changes it.
  bodyGoal: 'gain',
  bodyRefPhoto: null
}

const KEY = 'gymlog:prefs'

function load(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (raw && typeof raw === 'object') return { ...DEFAULT_PREFS, ...raw }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_PREFS }
}

interface PrefsState extends Prefs {
  setPrefs: (p: Partial<Prefs>) => void
}

export const usePrefs = create<PrefsState>((set, get) => ({
  ...(typeof localStorage !== 'undefined' ? load() : DEFAULT_PREFS),
  setPrefs(p) {
    set(p)
    const { setPrefs, ...rest } = { ...get() }
    try {
      localStorage.setItem(KEY, JSON.stringify(rest))
    } catch {
      /* ignore */
    }
  }
}))

export const getPrefs = (): Prefs => usePrefs.getState()

/** choices for the rest after a warm-up set (Settings and the rest-time sheet) */
export const WARMUP_RESTS = [0, 15, 30, 45, 60]
