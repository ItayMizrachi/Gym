import { describe, expect, it, vi } from 'vitest'

// buildSessionExercise reads prefs and the store only for defaults; keep them out of the way
vi.mock('./store', () => ({ useStore: { getState: () => ({ user: null }) } }))
vi.mock('./prefs', () => ({ getPrefs: () => ({ increment: 2.5, autoWarmup: false, warmupRest: 30 }), usePrefs: { getState: () => ({}) } }))

import { buildSessionExercise, toggleProgression } from './actions'
import { warmupSync } from './planSync'
import { emptyDB, type DB, type Session, type SessionSet, type WorkoutExercise } from './types'

const done = (weight: number, reps: number, effort?: 'heavy' | 'light'): SessionSet => ({ id: Math.random().toString(36), kind: 'work', weight, reps, done: true, done_at: null, ...(effort ? { effort } : {}) })

function dbWith(sets: SessionSet[]): DB {
  const d = emptyDB()
  d.exercises = [{ id: 'x', user_id: 'u', name: 'Chest Press', muscle: 'Chest', notes: '', setup: '', image_path: null, rest_sec: 120, created_at: '' }]
  d.sessions = [
    { id: 's1', user_id: 'u', workout_id: 'w', name: 'Push', started_at: '2026-12-01T10:00:00Z', finished_at: '2026-12-01T11:00:00Z', notes: '', data: { exercises: [{ exercise_id: 'x', name: 'Chest Press', rest_sec: 120, superset: '', note: '', rep_min: 6, rep_max: 8, sets }] } }
  ]
  return d
}
const cfg = { sets: 2, rep_min: 6, rep_max: 8, weight: 0, rest_sec: 120, superset: '', drop_last: false, note: '', efforts: ['heavy', 'light'] as ('heavy' | 'light')[], light_rep_min: 8, light_rep_max: 12 }

describe('heavy / light sets', () => {
  it('each set starts from the same kind of set last time, and carries its effort', () => {
    const db = dbWith([done(65, 6, 'heavy'), done(55, 10, 'light')])
    const se = buildSessionExercise(db, db.exercises[0], cfg, undefined, 2.5)
    expect(se.sets.map((s) => [s.effort, s.weight])).toEqual([['heavy', 65], ['light', 55]])
    expect([se.light_rep_min, se.light_rep_max]).toEqual([8, 12])
    expect(se.progression ?? null).toBeNull()
  })
  it('only the set that reached the top of its own range goes up', () => {
    // heavy 8 reps (top of 6–8), light 10 reps (not the top of 8–12)
    const db = dbWith([done(65, 8, 'heavy'), done(55, 10, 'light')])
    const se = buildSessionExercise(db, db.exercises[0], cfg, undefined, 2.5)
    expect(se.sets.map((s) => s.weight)).toEqual([67.5, 55])
    expect(se.progression?.effort).toBe('heavy')
    // undo moves the heavy set back only
    expect(toggleProgression(se).sets.map((s) => s.weight)).toEqual([65, 55])
  })
  it('a light set of 12 does not count as the heavy range being beaten', () => {
    const db = dbWith([done(65, 7, 'heavy'), done(55, 12, 'light')])
    const se = buildSessionExercise(db, db.exercises[0], cfg, undefined, 2.5)
    expect(se.sets.map((s) => s.weight)).toEqual([65, 57.5])
    expect(se.progression?.effort).toBe('light')
  })
  it('the plan follows the marks made in the workout', () => {
    const row: WorkoutExercise = { id: 'r', user_id: 'u', workout_id: 'w', exercise_id: 'x', position: 0, sets: 2, rep_min: 6, rep_max: 8, weight: 0, rest_sec: 120, superset: '', drop_last: false, note: '' }
    const s: Session = { id: 's2', user_id: 'u', workout_id: 'w', name: 'Push', started_at: '', finished_at: null, notes: '', data: { exercises: [{ exercise_id: 'x', name: 'Chest Press', rest_sec: 120, superset: '', note: '', rep_min: 6, rep_max: 8, sets: [done(65, 7, 'heavy'), done(55, 11, 'light')] }] } }
    expect(warmupSync(s, [row])[0].efforts).toEqual(['heavy', 'light'])
    expect(warmupSync(s, [{ ...row, efforts: ['heavy', 'light'] }])).toEqual([])
  })
})
