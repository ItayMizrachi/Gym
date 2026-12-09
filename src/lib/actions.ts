import { useStore } from './store'
import { DB, Effort, Exercise, Session, SessionExercise, SessionSet, SetKind, Workout, trackingOf } from './types'
import { lastPerformance } from './pr'
import { nowIso, uid } from './uid'
import { roundTo } from './format'
import { Progression, suggestProgression } from './progression'
import { getPrefs } from './prefs'
import { insertWarmups, warmupSets, warmupStyle, withAutoWarmups } from './warmup'
import { warmupSync } from './planSync'

const st = () => useStore.getState()
const userId = () => st().user?.id ?? 'local'

export function newSet(kind: SetKind, weight: number): SessionSet {
  return { id: uid(), kind, weight, reps: null, done: false, done_at: null }
}

/**
 * Build the rows for one exercise, pre-filled from the last time it was done (falls back to the template weight).
 * When every work set last time reached the top of the rep range, the work weights go up by `increment`.
 */
export function buildSessionExercise(
  db: DB,
  exercise: Exercise,
  cfg: {
    sets: number
    rep_min: number
    rep_max: number
    weight: number
    rest_sec: number
    superset: string
    drop_last: boolean
    note: string
    warmup?: boolean
    warmup_sets?: number
    efforts?: (Effort | null)[] | null
    light_rep_min?: number | null
    light_rep_max?: number | null
  },
  excludeSessionId?: string,
  increment = getPrefs().increment
): SessionExercise {
  const last = lastPerformance(db, exercise.id, excludeSessionId)
  if (cfg.warmup) {
    // a warm-up-only exercise (e.g. light lat pulldowns before pull ups): warm-up rows, last time's weights, no progression
    const lastWarm = last?.sets.filter((s) => s.kind === 'warmup') ?? []
    const rows = Array.from({ length: cfg.sets }, (_, i) => newSet('warmup', (lastWarm[i] ?? lastWarm[lastWarm.length - 1])?.weight ?? cfg.weight))
    return { exercise_id: exercise.id, name: exercise.name, rest_sec: cfg.rest_sec, superset: cfg.superset, note: cfg.note, rep_min: cfg.rep_min, rep_max: cfg.rep_max, sets: rows }
  }
  const lastWork = last?.sets.filter((s) => s.kind === 'work' || s.kind === 'failure') ?? []
  const lastDrop = last?.sets.find((s) => s.kind === 'drop')
  const rows: SessionSet[] = []
  // heavy / light sets: each kind follows its own sets from last time and its own rep range
  const efforts = cfg.efforts?.length ? cfg.efforts : null
  const lightRange: [number, number] = [cfg.light_rep_min ?? cfg.rep_min, cfg.light_rep_max ?? cfg.rep_max]
  let progression: Progression | null
  const bumpOf: Record<string, number> = {}
  if (efforts && last && lastWork.some((x) => x.effort)) {
    const only = (e: Effort) => ({ ...last, sets: last.sets.filter((x) => x.effort === e) })
    const heavy = suggestProgression(only('heavy'), cfg.rep_min, cfg.rep_max, increment)
    const light = suggestProgression(only('light'), lightRange[0], lightRange[1], increment)
    bumpOf.heavy = heavy?.kind === 'increase' ? heavy.delta : 0
    bumpOf.light = light?.kind === 'increase' ? light.delta : 0
    // one hint on the card: both, or the one that goes up (heavy first)
    progression =
      heavy?.kind === 'increase' && light?.kind === 'increase'
        ? { ...heavy, reps: [...heavy.reps, ...light.reps] }
        : heavy?.kind === 'increase'
          ? { ...heavy, effort: 'heavy' }
          : light?.kind === 'increase'
            ? { ...light, effort: 'light' }
            : heavy ?? light
  } else {
    progression = suggestProgression(last, cfg.rep_min, cfg.rep_max, increment)
    bumpOf.all = progression?.kind === 'increase' ? progression.delta : 0
  }
  const seen: Record<string, number> = {}
  for (let i = 0; i < cfg.sets; i++) {
    const effort = efforts ? (i < efforts.length ? efforts[i] : efforts[efforts.length - 1]) ?? undefined : undefined
    let ref: SessionSet | undefined
    if (effort) {
      // the same kind of set last time (the 2nd light set follows last time's 2nd light set)
      const same = lastWork.filter((x) => x.effort === effort)
      const k = (seen[effort] = (seen[effort] ?? -1) + 1)
      ref = same[k] ?? same[same.length - 1]
    }
    ref = ref ?? lastWork[i] ?? lastWork[lastWork.length - 1]
    const bump = effort ? (bumpOf[effort] ?? 0) : (bumpOf.all ?? 0)
    const row = newSet('work', ref ? roundTo(ref.weight + bump, 0.01) : cfg.weight)
    rows.push(effort ? { ...row, effort } : row)
  }
  if (cfg.drop_last && cfg.sets > 0) {
    const base = rows[rows.length - 1].weight
    rows.push(newSet('drop', lastDrop ? lastDrop.weight : roundTo(base * 0.75, 0.5)))
  }
  // the plan's warm-up sets come first, with last time's warm-up weights and reps (else a ladder up to the first work set)
  const warmN = Math.max(0, cfg.warmup_sets ?? 0)
  if (warmN > 0) {
    const lastWarm = last?.sets.filter((s) => s.kind === 'warmup') ?? []
    const first = rows[0]?.weight ?? cfg.weight
    const warm = Array.from({ length: warmN }, (_, i) => {
      const ref = lastWarm[i]
      const s = newSet('warmup', ref ? ref.weight : roundTo(first * warmupShare(i, warmN), 0.5))
      return ref?.reps != null ? { ...s, reps: ref.reps } : s
    })
    rows.unshift(...warm)
  }
  return {
    exercise_id: exercise.id,
    name: exercise.name,
    rest_sec: cfg.rest_sec,
    superset: cfg.superset,
    note: cfg.note,
    rep_min: cfg.rep_min,
    rep_max: cfg.rep_max,
    ...(efforts ? { light_rep_min: lightRange[0], light_rep_max: lightRange[1] } : {}),
    sets: rows,
    progression
  }
}

/** Share of the first work weight for warm-up set i of n: 75% alone, 50% then 75% for two, 40% → 80% for more. */
export function warmupShare(i: number, n: number): number {
  if (n <= 1) return 0.75
  if (n === 2) return i === 0 ? 0.5 : 0.75
  return 0.4 + (0.4 * i) / (n - 1)
}

/** Undo (or re-apply) the suggested weight increase on the sets that are not logged yet. */
export function toggleProgression(se: SessionExercise): SessionExercise {
  const p = se.progression
  if (!p || p.kind !== 'increase') return se
  const sign = p.applied === false ? 1 : -1
  return {
    ...se,
    progression: { ...p, applied: p.applied === false },
    // a hint for only the heavy (or only the light) sets moves only those
    sets: se.sets.map((s) => (s.kind === 'work' && !s.done && (!p.effort || s.effort === p.effort) ? { ...s, weight: roundTo(s.weight + sign * p.delta, 0.01) } : s))
  }
}

export function startSessionFromWorkout(workout: Workout): string {
  const { db } = st()
  const wes = db.workout_exercises.filter((w) => w.workout_id === workout.id).sort((a, b) => a.position - b.position)
  const exercises: SessionExercise[] = []
  for (const we of wes) {
    const ex = db.exercises.find((e) => e.id === we.exercise_id)
    if (!ex) continue
    exercises.push(buildSessionExercise(db, ex, we))
  }
  if (getPrefs().autoWarmup) withAutoWarmups(exercises, db.exercises, (se, ex) => addWarmupSets(se, ex))
  const session: Session = {
    id: uid(),
    user_id: userId(),
    workout_id: workout.id,
    name: workout.name,
    started_at: nowIso(),
    finished_at: null,
    notes: '',
    data: { exercises }
  }
  st().save('sessions', session)
  return session.id
}

export function startEmptySession(): string {
  const session: Session = {
    id: uid(),
    user_id: userId(),
    workout_id: null,
    name: 'Quick workout',
    started_at: nowIso(),
    finished_at: null,
    notes: '',
    data: { exercises: [] }
  }
  st().save('sessions', session)
  return session.id
}

export function addExerciseToSession(sessionId: string, exercise: Exercise) {
  const { db } = st()
  const s = db.sessions.find((x) => x.id === sessionId)
  if (!s) return
  const last = lastPerformance(db, exercise.id, sessionId)
  // a timed exercise (warm-up, plank) usually starts with one set; everything else with three
  const lastWorkCount = last?.sets.filter((x) => x.kind === 'work' || x.kind === 'failure').length ?? (trackingOf(exercise) === 'time' ? 1 : 3)
  const se = buildSessionExercise(db, exercise, {
    sets: Math.max(1, lastWorkCount),
    rep_min: 8,
    rep_max: 12,
    weight: 0,
    rest_sec: exercise.rest_sec,
    superset: '',
    drop_last: false,
    note: ''
  }, sessionId)
  st().save('sessions', { ...s, data: { ...s.data, exercises: [...s.data.exercises, se] } })
}

export function finishSession(sessionId: string) {
  const s = st().db.sessions.find((x) => x.id === sessionId)
  if (!s) return
  // the plan keeps the warm-ups you did, whether or not you let the plan follow the rest of this workout
  if (s.workout_id) {
    const wes = st().db.workout_exercises.filter((w) => w.workout_id === s.workout_id)
    for (const row of warmupSync(s, wes)) st().save('workout_exercises', row)
  }
  // drop empty planned rows so history stays clean
  const exercises = s.data.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
    .filter((e) => e.sets.length > 0)
  st().save('sessions', { ...s, finished_at: nowIso(), data: { ...s.data, exercises } })
  st().clearRest()
}

export function discardSession(sessionId: string) {
  st().remove('sessions', sessionId)
  st().clearRest()
}

export function removeWorkout(id: string) {
  const { db, remove } = st()
  for (const we of db.workout_exercises.filter((w) => w.workout_id === id)) remove('workout_exercises', we.id)
  remove('workouts', id)
}

export function removeExercise(id: string) {
  const { db, remove, repo } = st()
  const img = db.exercises.find((e) => e.id === id)?.image_path
  if (img) void repo?.deleteImage(img)
  for (const we of db.workout_exercises.filter((w) => w.exercise_id === id)) remove('workout_exercises', we.id)
  remove('exercises', id)
}

export function duplicateWorkout(id: string) {
  const { db, save } = st()
  const w = db.workouts.find((x) => x.id === id)
  if (!w) return
  const copy: Workout = {
    ...w,
    id: uid(),
    name: w.name + ' (copy)',
    position: db.workouts.length,
    created_at: nowIso()
  }
  save('workouts', copy)
  for (const we of db.workout_exercises.filter((x) => x.workout_id === id)) {
    save('workout_exercises', { ...we, id: uid(), workout_id: copy.id })
  }
}

/**
 * Smart warm-up rows for one exercise, from its first work weight and the gym's bar and plates.
 * Returns the updated exercise, or null when there is nothing to add (see insertWarmups).
 */
export function addWarmupSets(se: SessionExercise, exercise: Exercise | undefined, prefs = getPrefs()): SessionExercise | null {
  const work = se.sets.find((s) => s.kind === 'work' || s.kind === 'failure')?.weight ?? 0
  const plan = warmupSets(work, { style: warmupStyle(exercise?.equipment, exercise?.name ?? se.name), barKg: prefs.barKg, plates: prefs.plates })
  const sets = insertWarmups(se.sets, plan, (w) => ({ ...newSet('warmup', w.weight), reps: w.reps }))
  return sets ? { ...se, sets } : null
}

/**
 * Swap the exercise at `index` for another one (machine taken, injury, preference).
 * Sets already logged stay with the original exercise; the sets still to do move to the new one,
 * pre-filled from the last time you did it. Nothing logged yet → a straight swap.
 */
export function replaceExerciseInSession(sessionId: string, index: number, exercise: Exercise) {
  const { db } = st()
  const s = db.sessions.find((x) => x.id === sessionId)
  const old = s?.data.exercises[index]
  if (!s || !old) return
  const done = old.sets.filter((x) => x.done)
  const todo = Math.max(1, old.sets.filter((x) => !x.done && x.kind !== 'warmup').length)
  const next = buildSessionExercise(
    db,
    exercise,
    { sets: todo, rep_min: old.rep_min, rep_max: old.rep_max, weight: 0, rest_sec: exercise.rest_sec || old.rest_sec, superset: old.superset, drop_last: false, note: old.note },
    sessionId
  )
  const list = [...s.data.exercises]
  if (done.length) list.splice(index, 1, { ...old, sets: done }, next)
  else list.splice(index, 1, next)
  st().save('sessions', { ...s, data: { ...s.data, exercises: list } })
}
