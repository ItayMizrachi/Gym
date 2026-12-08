import { describe, expect, it } from 'vitest'
import { planChanges, planUpdate, warmupSync } from './planSync'
import type { Session, SessionExercise, SessionSet, SetKind, WorkoutExercise } from './types'

const set = (kind: SetKind = 'work', done = false): SessionSet => ({ id: Math.random().toString(36), kind, weight: 50, reps: 8, done, done_at: null })
const we = (id: string, exercise_id: string, position: number, extra: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id,
  user_id: 'u',
  workout_id: 'w',
  exercise_id,
  position,
  sets: 3,
  rep_min: 6,
  rep_max: 8,
  weight: 50,
  rest_sec: 90,
  superset: '',
  drop_last: false,
  note: 'seat 4',
  ...extra
})
const se = (exercise_id: string, kinds: SetKind[], extra: Partial<SessionExercise> = {}): SessionExercise => ({
  exercise_id,
  name: exercise_id.toUpperCase(),
  rest_sec: 90,
  superset: '',
  note: '',
  rep_min: 6,
  rep_max: 8,
  sets: kinds.map((k) => set(k)),
  ...extra
})
const session = (exercises: SessionExercise[]): Session => ({
  id: 's',
  user_id: 'u',
  workout_id: 'w',
  name: 'Upper A',
  started_at: '2026-10-23T10:00:00Z',
  finished_at: null,
  notes: '',
  data: { exercises }
})
const plan = [we('1', 'a', 0), we('2', 'b', 1)]
const name = (id: string) => id.toUpperCase()

describe('planChanges', () => {
  it('finds nothing when the workout kept the plan (warm-ups do not count)', () => {
    expect(planChanges(session([se('a', ['warmup', 'work', 'work', 'work']), se('b', ['work', 'work', 'work'])]), plan, name)).toEqual([])
  })
  it('lists added sets, rest, an added and a removed exercise and the order', () => {
    const s = session([se('c', ['work']), se('a', ['work', 'work', 'work', 'work'], { rest_sec: 120 })])
    expect(planChanges(s, plan, name)).toEqual(['Added C', 'A: 4 sets instead of 3', 'A: rest 2:00 instead of 1:30', 'Removed B'])
  })
  it('notices a new order', () => {
    expect(planChanges(session([se('b', ['work', 'work', 'work']), se('a', ['work', 'work', 'work'])]), plan, name)).toEqual(['New exercise order'])
  })
})

describe('planUpdate', () => {
  it('rewrites positions and sets, keeps notes, adds and removes rows', () => {
    const s = session([se('b', ['work', 'work', 'work', 'drop']), se('c', ['work', 'work'])])
    const { save, remove } = planUpdate(s, plan, 'w', 'u')
    expect(remove).toEqual(['1'])
    expect(save.map((r) => [r.exercise_id, r.position, r.sets, r.drop_last])).toEqual([
      ['b', 0, 3, true],
      ['c', 1, 2, false]
    ])
    expect(save[0].id).toBe('2')
    expect(save[0].note).toBe('seat 4')
    expect(save[1].workout_id).toBe('w')
  })
})

describe('warm-up sets follow what you did (warmupSync)', () => {
  const done = (kinds: SetKind[], doneCount = kinds.length) => kinds.map((k, i) => ({ ...set(k), done: i < doneCount }))
  it('warm-ups are never a question at the finish', () => {
    const s = session([se('a', ['warmup', 'warmup', 'work', 'work', 'work']), se('b', ['work', 'work', 'work'])])
    expect(planChanges(s, plan, name)).toEqual([])
  })
  it('keeps the number of warm-up sets done, adding or removing, on exercises you logged', () => {
    const rows = [we('1', 'a', 0, { warmup_sets: 2 }), we('2', 'b', 1), we('3', 'c', 2, { warmup_sets: 1 })]
    const s = session([
      se('a', [], { sets: done(['warmup', 'work', 'work']) }), // 2 → 1
      se('b', [], { sets: done(['warmup', 'warmup', 'warmup', 'work']) }), // 0 → 3
      se('c', [], { sets: done(['warmup', 'work'], 0) }) // skipped: left alone
    ])
    expect(warmupSync(s, rows).map((r) => [r.exercise_id, r.warmup_sets])).toEqual([
      ['a', 1],
      ['b', 3]
    ])
  })
  it('a warm-up-only row keeps its set count; planned warm-ups left undone do not count', () => {
    const rows = [we('1', 'lat', 0, { warmup: true, sets: 2 }), we('2', 'a', 1, { warmup_sets: 2, sets: 1 })]
    const s = session([se('lat', [], { sets: done(['warmup', 'warmup', 'warmup']) }), se('a', [], { sets: done(['warmup', 'warmup', 'work'], 1).map((x, i) => (i === 2 ? { ...x, done: true } : x)) })])
    expect(planChanges(s, rows, name)).toEqual([])
    expect(warmupSync(s, rows).map((r) => [r.exercise_id, r.sets, r.warmup_sets])).toEqual([
      ['lat', 3, undefined],
      ['a', 1, 1]
    ])
  })
  it('an added exercise with warm-ups only becomes a warm-up row with that many sets', () => {
    const s = session([se('lat', ['warmup', 'warmup', 'warmup']), se('a', ['work', 'work', 'work']), se('b', ['work', 'work', 'work'])])
    expect(planChanges(s, plan, name)).toEqual(['Added LAT'])
    const lat = planUpdate(s, plan, 'w', 'u').save[0]
    expect([lat.exercise_id, lat.warmup, lat.sets, lat.warmup_sets]).toEqual(['lat', true, 3, undefined])
  })
})

describe('workoutFromSession', () => {
  it('keeps order, work sets, the rep range done and drops warm-up-only exercises', async () => {
    const { workoutFromSession } = await import('./planSync')
    const warm = se('w', ['warmup'])
    const a = se('a', ['warmup', 'work', 'work', 'drop'])
    a.sets[1].reps = 10
    a.sets[2].reps = 7
    const { workout, rows } = workoutFromSession(session([warm, a]), 'u', 4, 'now')
    expect(workout.name).toBe('Upper A')
    expect(workout.position).toBe(4)
    expect(rows.map((r) => [r.exercise_id, r.sets, r.rep_min, r.rep_max, r.drop_last, r.workout_id === workout.id])).toEqual([['a', 2, 7, 10, true, true]])
  })
})
