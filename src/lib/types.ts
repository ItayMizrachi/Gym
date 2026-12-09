import type { Progression } from './progression'

export type SetKind = 'warmup' | 'work' | 'drop' | 'failure'
/** how hard a work set is meant to be, for programs with a heavy set then lighter ones (e.g. a 2-set method) */
export type Effort = 'heavy' | 'light'

export interface Exercise {
  id: string
  user_id: string
  name: string
  muscle: string
  notes: string // how to perform / cues
  setup: string // seat / machine / pin position
  image_path: string | null
  rest_sec: number
  created_at: string
  /** e.g. 'Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight' (see EQUIPMENT); '' or missing on old rows */
  equipment?: string
  /** what a set records; missing on old rows = 'weight_reps' (use trackingOf) */
  tracking?: Tracking
  /** a weight goal (src/lib/goals.ts); missing/null = none */
  goal?: { weight: number; reps: number; by?: string; created: string } | null
  /** the gym has two of this machine with different stacks: each one keeps its own last time and records */
  machines?: boolean
}

export type Tracking = 'weight_reps' | 'reps' | 'time'
export const trackingOf = (e: { tracking?: Tracking } | null | undefined): Tracking => e?.tracking ?? 'weight_reps'

export interface Workout {
  id: string
  user_id: string
  name: string
  notes: string
  position: number
  created_at: string
  /** folder name for grouping on the Train tab; '' or missing = no folder */
  folder?: string
  /** planned days of the week, 0 = Sunday … 6 = Saturday; missing = not planned */
  days?: number[]
  /** folded away under "Other programs" because another program is the current one; kept, never suggested */
  shelved?: boolean
  /** ready-made program this workout was saved from (src/lib/programData.ts id) and its version then */
  program?: string
  program_version?: number
}

export interface WorkoutExercise {
  id: string
  user_id: string
  workout_id: string
  exercise_id: string
  position: number
  sets: number
  rep_min: number
  rep_max: number
  weight: number
  rest_sec: number
  superset: string // '' = none, otherwise a group label such as "A"
  drop_last: boolean
  note: string
  /** warm-up only: every set is a warm-up set (not counted for records, volume or progression) */
  warmup?: boolean
  /** warm-up sets before the work sets: follows the warm-ups you did last time (planSync.warmupSync); weights and reps come from last time */
  warmup_sets?: number
  /** effort of each work set, in order (e.g. ['heavy', 'light']); missing = all normal */
  efforts?: (Effort | null)[] | null
  /** rep range of the light sets (rep_min / rep_max are the heavy or normal sets') */
  light_rep_min?: number | null
  light_rep_max?: number | null
}

export interface SessionSet {
  id: string
  kind: SetKind
  weight: number
  reps: number | null
  done: boolean
  done_at: string | null
  /** optional effort rating, 6–10 in 0.5 steps */
  rpe?: number | null
  /** seconds, for 'time' tracked exercises (plank, cardio, warm-up) */
  time_sec?: number | null
  /** heavy or light work set (missing = normal) */
  effort?: Effort | null
}

export interface SessionExercise {
  exercise_id: string
  name: string // snapshot so history still reads fine if the exercise is later deleted
  rest_sec: number
  superset: string
  note: string
  rep_min: number
  rep_max: number
  sets: SessionSet[]
  /** double-progression hint computed when the workout was started */
  progression?: Progression | null
  /** which of two machines (Exercise.machines): '' or missing = machine 1, '2' = machine 2 */
  machine?: string
  /** rep range of the light sets, when the plan has heavy and light sets */
  light_rep_min?: number | null
  light_rep_max?: number | null
}

export interface Session {
  id: string
  user_id: string
  workout_id: string | null
  name: string
  started_at: string
  finished_at: string | null
  notes: string
  data: {
    exercises: SessionExercise[]
    /** photo taken for this workout */
    photo_path?: string | null
    /** set for an activity outside the gym plan (climbing, a run…): see lib/activities.ts */
    activity?: { kind: import('./activities').ActivityKind; minutes: number }
  }
}

export interface Metric {
  id: string
  user_id: string
  date: string // YYYY-MM-DD
  weight_kg: number | null
  note: string
  photo_path: string | null
  /** body measurements in cm (body_fat_pct in %), keyed by MeasureKey; old rows have none */
  measures?: Record<string, number> | null
  created_at: string
}

export type TableName = 'exercises' | 'workouts' | 'workout_exercises' | 'sessions' | 'metrics'

export interface DB {
  exercises: Exercise[]
  workouts: Workout[]
  workout_exercises: WorkoutExercise[]
  sessions: Session[]
  metrics: Metric[]
}

export const emptyDB = (): DB => ({
  exercises: [],
  workouts: [],
  workout_exercises: [],
  sessions: [],
  metrics: []
})

export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Smith', 'Bodyweight', 'Kettlebell', 'Band', 'Other']

export const MUSCLES = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Quads',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Abs',
  'Forearms',
  'Other'
]
