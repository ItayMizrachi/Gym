import type { Session } from './types'
import { uid } from './uid'

/*
 * Activities outside the gym plan (climbing, a run, a match): a date, a type and how long. They are kept as a
 * finished session with no exercises and `data.activity`, so they sync like any workout, show in History and count
 * for the weekly goal and the streak, with no change to the database.
 */

export type ActivityKind = 'climbing' | 'running' | 'cycling' | 'swimming' | 'walking' | 'sport' | 'yoga' | 'other'

export interface ActivityInfo {
  kind: ActivityKind
  label: string
  /** muscles it works and how many hard sets it counts as, for muscle recovery */
  muscles: Record<string, number>
}

export const ACTIVITIES: ActivityInfo[] = [
  { kind: 'climbing', label: 'Climbing', muscles: { Back: 4, Biceps: 3, Forearms: 4 } },
  { kind: 'running', label: 'Running', muscles: { Quads: 2, Hamstrings: 2, Calves: 3 } },
  { kind: 'cycling', label: 'Cycling', muscles: { Quads: 3, Calves: 1 } },
  { kind: 'swimming', label: 'Swimming', muscles: { Back: 2, Shoulders: 2 } },
  { kind: 'walking', label: 'Walk / hike', muscles: { Calves: 1 } },
  { kind: 'sport', label: 'Ball sport', muscles: { Quads: 2, Calves: 2 } },
  { kind: 'yoga', label: 'Yoga / mobility', muscles: {} },
  { kind: 'other', label: 'Other', muscles: {} }
]

export const activityInfo = (k: ActivityKind | undefined): ActivityInfo => ACTIVITIES.find((a) => a.kind === k) ?? ACTIVITIES[ACTIVITIES.length - 1]

export const isActivity = (s: Pick<Session, 'data'>): boolean => !!s.data.activity

/** minutes as "1h 30m" / "45m" */
export function fmtDur(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`
}

/** a finished session for an activity done on `date` (YYYY-MM-DD) starting at `time` (HH:MM, local) */
export function activitySession(o: {
  userId: string
  kind: ActivityKind
  date: string
  time: string
  minutes: number
  note: string
  name?: string
}): Session {
  const start = new Date(`${o.date}T${o.time || '18:00'}:00`)
  const end = new Date(start.getTime() + o.minutes * 60_000)
  return {
    id: uid(),
    user_id: o.userId,
    workout_id: null,
    name: o.name?.trim() || activityInfo(o.kind).label,
    started_at: start.toISOString(),
    finished_at: end.toISOString(),
    notes: o.note,
    data: { exercises: [], activity: { kind: o.kind, minutes: o.minutes } }
  }
}
