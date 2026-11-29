/*
 * Body weight pace against a goal: is the weekly trend in the range that suits the goal?
 * Ranges are a share of body weight per week (common coaching guidance):
 *   gain      0.25–0.5 % a week (a lean bulk; faster is mostly fat)
 *   lose      0.5–1 % a week (keeps muscle; faster costs muscle and energy)
 *   maintain  within ±0.15 % a week
 * A guide, not a rule.
 */

export type BodyGoal = 'gain' | 'lose' | 'maintain'
export type PaceStatus = 'on-track' | 'slow' | 'stalled' | 'fast' | 'wrong-way' | 'drifting-up' | 'drifting-down'

/** target range in % of body weight per week, low to high (negative = losing) */
export const GOAL_RANGE: Record<BodyGoal, [number, number]> = {
  gain: [0.25, 0.5],
  lose: [-1, -0.5],
  maintain: [-0.15, 0.15]
}

/** below this (in % a week) the weight is treated as not moving */
const STILL = 0.1

export interface Pace {
  status: PaceStatus
  /** % of body weight per week */
  pct: number
  /** the target range in kg per week, for this body weight */
  kgRange: [number, number]
}

export function weightPace(goal: BodyGoal, kgPerWeek: number, bodyKg: number): Pace {
  const pct = (kgPerWeek / bodyKg) * 100
  const [lo, hi] = GOAL_RANGE[goal]
  const kgRange: [number, number] = [Math.round(((lo * bodyKg) / 100) * 100) / 100, Math.round(((hi * bodyKg) / 100) * 100) / 100]
  let status: PaceStatus
  if (goal === 'gain') {
    status = pct < -STILL ? 'wrong-way' : pct < STILL ? 'stalled' : pct < lo ? 'slow' : pct <= hi ? 'on-track' : 'fast'
  } else if (goal === 'lose') {
    status = pct > STILL ? 'wrong-way' : pct > -STILL ? 'stalled' : pct > hi ? 'slow' : pct >= lo ? 'on-track' : 'fast'
  } else {
    status = pct > hi ? 'drifting-up' : pct < lo ? 'drifting-down' : 'on-track'
  }
  return { status, pct, kgRange }
}

/** plate colour for a status: green on track, red the wrong way, yellow for everything in between */
export function paceTone(s: PaceStatus): 'ok' | 'warn' | 'bad' {
  if (s === 'on-track') return 'ok'
  if (s === 'wrong-way') return 'bad'
  return 'warn'
}
