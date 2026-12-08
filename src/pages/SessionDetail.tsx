import { useMemo, useState } from 'react'
import { t as tr, tm } from '../lib/i18n'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, Pencil, Plus, Share2, Trash2, Trophy } from 'lucide-react'
import { useStore } from '../lib/store'
import { CoachNotes } from '../components/CoachNotes'
import { sessionDate, sessionPRs, PREvent } from '../lib/pr'
import { fmtClock, fmtDate, fmtDateLong, fmtKg, splitName } from '../lib/format'
import { Confirm, ImageField } from '../components/ui'
import { ThumbButton } from '../components/ExerciseHowTo'
import { SessionEditor } from '../components/SessionEditor'
import {
  estimateCalories,
  fmtMinutes,
  fmtSets,
  fmtVolume,
  latestBodyWeight,
  muscleSplit,
  previousOfTemplate,
  prSetIds,
  summarizeSession
} from '../lib/stats'
import { renderShareCard, shareOrDownload } from '../lib/shareCard'
import { workoutFromSession } from '../lib/planSync'
import { nowIso } from '../lib/uid'
import { SessionSet, Tracking, trackingOf } from '../lib/types'
import { ActivityDetail } from '../components/ActivityDetail'
import '../styles/insights.css'
import '../styles/progress.css'

const KIND: Record<string, string> = { work: '', failure: 'F', drop: 'D', warmup: 'W' }
const PR_LABEL = { weight: 'heaviest weight', e1rm: 'best est. 1-rep max', reps: 'most reps' } as const

/** "80 kg × 8", "12 reps", "+10 kg × 12", "1:30" depending on what the exercise tracks. */
function SetText({ x, tracking }: { x: SessionSet; tracking: Tracking }) {
  if (tracking === 'time' || (x.time_sec != null && x.reps == null)) return <>{fmtClock(x.time_sec ?? 0)}</>
  if (tracking === 'reps')
    return x.weight > 0 ? (
      <>
        +{fmtKg(x.weight)} kg<span className="x">×</span>
        {x.reps ?? 0}
      </>
    ) : (
      <>{tr('{n} reps', { n: x.reps ?? 0 })}</>
    )
  // a set without weight (body weight, or a warm-up) is just its reps: "0 kg × 8" reads like a mistake
  if (!x.weight) return <>{tr('{n} reps', { n: x.reps ?? 0 })}</>
  return (
    <>
      {fmtKg(x.weight)} kg<span className="x">×</span>
      {x.reps ?? 0}
    </>
  )
}

function signed(n: number, fmt: (x: number) => string): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmt(Math.abs(n))}`
}

/** " · +120 kg vs last time", in green when it went up */
function VsLast({ now, before, parts = 1 }: { now: number; before: number | null; parts?: number }) {
  if (before == null || !now) return null
  const d = Math.round(now - before)
  if (d === 0) return <span> · same as last time</span>
  return (
    <span className={d > 0 ? 'vs-up' : undefined}>
      {' '}
      · {d > 0 ? '+' : '−'}
      {Math.abs(d).toLocaleString('en-GB')} kg vs last time{parts > 1 ? ` (${parts === 2 ? 'both' : 'all'} parts)` : ''}
    </span>
  )
}

const workVolume = (sets: SessionSet[]) => sets.filter((x) => x.done && x.kind !== 'warmup').reduce((t, x) => t + (x.weight ?? 0) * (x.reps ?? 0), 0)

/** "3 sets · 1,080 kg" under each exercise: work sets, and the volume (or reps / time) they add up to */
function exLine(done: SessionSet[], tracking: Tracking): string {
  const work = done.filter((x) => x.kind !== 'warmup')
  // only warm-ups (a timed warm-up, a few easy push-ups): say so instead of "0 sets"
  if (!work.length) {
    const sec = done.reduce((t, x) => t + (x.time_sec ?? 0), 0)
    const reps = done.reduce((t, x) => t + (x.reps ?? 0), 0)
    return [tr('Warm-up'), sec ? fmtClock(sec) : reps ? tr('{n} reps', { n: reps }) : ''].filter(Boolean).join(' · ')
  }
  const sets = tr(work.length === 1 ? '{n} set' : '{n} sets', { n: work.length })
  if (tracking === 'time') {
    const sec = work.reduce((t, x) => t + (x.time_sec ?? 0), 0)
    return sec ? `${sets} · ${fmtClock(sec)}` : sets
  }
  if (tracking === 'reps') {
    const reps = work.reduce((t, x) => t + (x.reps ?? 0), 0)
    return `${sets} · ${tr('{n} reps', { n: reps })}`
  }
  const vol = work.reduce((t, x) => t + (x.weight ?? 0) * (x.reps ?? 0), 0)
  return vol ? `${sets} · ${Math.round(vol).toLocaleString('en-GB')} kg` : sets
}

export default function SessionDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const loc = useLocation()
  const fresh = !!(loc.state as { fresh?: boolean } | null)?.fresh
  const db = useStore((s) => s.db)
  /** this exercise's work volume in the latest finished workout before this one (null if none) */
  const lastVolume = (exId: string): number | null => {
    if (!s) return null
    const at = sessionDate(s)
    const prev = db.sessions
      .filter((x) => x.finished_at && x.id !== s.id && sessionDate(x) < at && x.data.exercises.some((e) => e.exercise_id === exId))
      .sort((a, b) => sessionDate(b).localeCompare(sessionDate(a)))[0]
    if (!prev) return null
    const v = prev.data.exercises.filter((e) => e.exercise_id === exId).reduce((t, e) => t + workVolume(e.sets), 0)
    return v || null
  }
  const remove = useStore((s) => s.remove)
  const toast = useStore((s) => s.toast)
  const [confirm, setConfirm] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [allMuscles, setAllMuscles] = useState(false)
  const [allPrs, setAllPrs] = useState(false)
  const [editing, setEditing] = useState(false)
  const save = useStore((st) => st.save)
  const userId = useStore((st) => st.user?.id ?? 'local')
  const toastFn = useStore((st) => st.toast)
  /** turn this finished workout into a plan, and link it so Previous and Up next use it from now on */
  function saveAsWorkout() {
    const cur = useStore.getState().db
    const sess = cur.sessions.find((x) => x.id === id)
    if (!sess) return
    const pos = cur.workouts.length ? Math.max(...cur.workouts.map((w) => w.position)) + 1 : 0
    const { workout, rows } = workoutFromSession(sess, userId, pos, nowIso())
    save('workouts', workout)
    rows.forEach((r) => save('workout_exercises', r))
    save('sessions', { ...sess, workout_id: workout.id })
    toastFn({ kind: 'info', text: `${splitName(workout.name)[0]} is now one of your workouts`, sub: 'Find it on Train. Change sets and reps any time.' })
  }
  const s = db.sessions.find((x) => x.id === id)
  const prs = useMemo(() => (s ? sessionPRs(db, s) : []), [db, s])
  const prIds = useMemo(() => (s ? prSetIds(db, s) : new Set<string>()), [db, s])
  const split = useMemo(() => (s ? muscleSplit(db, s) : []), [db, s])
  const bodyKg = useMemo(() => latestBodyWeight(db), [db])
  const prev = useMemo(() => (s ? previousOfTemplate(db, s) : null), [db, s])
  if (!s) return <div className="card">{tr("Session not found.")} <button className="btn sm" onClick={() => nav('/history')}>{tr("History")}</button></div>
  // an activity (climbing, a run…) has no sets: its own short page
  if (s.data.activity) return <ActivityDetail s={s} />

  if (editing) return <SessionEditor session={s} onDone={() => setEditing(false)} />

  const m = summarizeSession(s)
  const pm = prev ? summarizeSession(prev) : null
  const nameOf = (exId: string, fallback: string) => db.exercises.find((e) => e.id === exId)?.name ?? fallback
  const prName = (p: PREvent) => nameOf(p.exercise_id, s.data.exercises.find((e) => e.exercise_id === p.exercise_id)?.name ?? '?')
  const volDelta = pm ? m.volume - pm.volume : 0
  const prevLabel = prev ? `${prev.name.replace(/\s*\(.*\)$/, '')} on ${fmtDate(sessionDate(prev))}` : ''

  async function share() {
    if (!s) return
    setSharing(true)
    try {
      const blob = await renderShareCard({
        title: s.name.replace(/\s*\([^)]*\)\s*$/, '') || s.name,
        date: fmtDateLong(sessionDate(s)),
        duration: fmtMinutes(m.minutes),
        sets: String(m.sets),
        volume: fmtVolume(m.volume),
        prs: prs.map((p) => ({ name: prName(p), detail: `${fmtKg(p.weight)} kg × ${p.reps}` })),
        comparison: pm && Math.abs(volDelta) >= 1 ? `${signed(volDelta, fmtVolume)} volume vs last time` : null,
        comparisonUp: pm && Math.abs(volDelta) >= 1 ? volDelta > 0 : null
      })
      const day = sessionDate(s).slice(0, 10)
      const res = await shareOrDownload(blob, `gymlog-${day}.png`, `${s.name} · ${fmtVolume(m.volume)} lifted`)
      if (res === 'downloaded') toast({ kind: 'info', text: 'Summary image saved' })
    } catch (e: any) {
      toast({ kind: 'error', text: 'Could not create the image', sub: String(e?.message ?? e) })
    } finally {
      setSharing(false)
    }
  }

  const kcal = estimateCalories(m.minutes, bodyKg)
  const vol = fmtVolume(m.volume)
  const stats = (
    <div className="card hv-card">
      <div className="hv-stats">
        <div>
          <div className="hv-l">{tr("Time")}</div>
          <div className="hv-v">{fmtMinutes(m.minutes)}</div>
        </div>
        <div>
          <div className="hv-l">{tr("Volume")}</div>
          <div className="hv-v">{vol}</div>
        </div>
        <div>
          <div className="hv-l">{tr("Sets")}</div>
          <div className="hv-v">{m.sets}</div>
        </div>
        <div>
          <div className="hv-l">{tr("Records")}</div>
          <div className={`hv-v${prs.length ? ' pr' : ''}`}>
            {prs.length > 0 && <Trophy size={16} />} {prs.length}
          </div>
        </div>
      </div>
      {/* one quiet line; how it is worked out is in the tooltip / screen-reader label */}
      <div className="hv-foot" title={`Estimated from the time and ${bodyKg ? `your ${fmtKg(bodyKg)} kg` : 'an average 75 kg'}`}>
        <span>{tr('≈ {n} kcal burned', { n: kcal })}</span>
      </div>
    </div>
  )

  const shownSplit = allMuscles ? split : split.slice(0, 3)
  const muscles = split.length > 0 && (
    <div className="card">
      <div className="ins-title" style={{ marginBottom: 6 }}>
        {tr("Muscle split")}
      </div>
      {shownSplit.map((x) => (
        <div key={x.muscle} className="split-row">
          <span className="ellipsis">{tm(x.muscle)}</span>
          <span className="split-bar">
            <i style={{ width: `${Math.max(2, x.pct)}%` }} />
          </span>
          <span className="pct">{x.pct}%</span>
        </div>
      ))}
      {split.length > 3 && (
        <button className="btn sm ghost" style={{ marginTop: 4 }} onClick={() => setAllMuscles(!allMuscles)}>
          <ChevronDown size={16} style={{ transform: allMuscles ? 'rotate(180deg)' : undefined }} />
          {allMuscles ? 'Show less' : `Show ${split.length - 3} more`}
        </button>
      )}
      <div className="tiny muted" style={{ marginTop: 4 }}>
        {tr('Share of working sets. {n} sets in total.', { n: fmtSets(split.reduce((a, x) => a + x.sets, 0)) })}
      </div>
    </div>
  )

  const photo = (
    <div className={`card sd-photo${s.data.photo_path ? '' : ' bare'}`}>
      <ImageField
        path={s.data.photo_path ?? null}
        folder="sessions"
        // no photo yet: one plain button, not a big dashed box; a photo shows large
        large={!!s.data.photo_path}
        label={tr("Add a workout photo")}
        onChange={(p) => save('sessions', { ...s, data: { ...s.data, photo_path: p } })}
      />
    </div>
  )

  const comparison = pm && (
    <div className="card cmp">
      <div className="row">
        <div className="grow">
          <div className="ins-title">{tr("Compared with last time")}</div>
          <div className="small muted">{prevLabel}</div>
        </div>
      </div>
      {(
        [
          ['Volume', m.volume, pm.volume, fmtVolume],
          ['Sets', m.sets, pm.sets, String],
          ['Duration', m.minutes, pm.minutes, fmtMinutes]
        ] as [string, number, number, (n: number) => string][]
      ).map(([k, a, b, f]) => {
        const d = a - b
        // more volume / sets is good; for duration, shorter is neither good nor bad, so it stays neutral
        const cls = k === 'Duration' || Math.abs(d) < 0.5 ? 'muted' : d > 0 ? 'up' : 'down'
        return (
          <div key={k} className="cmp-row">
            <span className="k">{k}</span>
            <span className="v">{f(a)}</span>
            <span className={`d ${cls}`}>
              {Math.abs(d) < 0.5 ? 'same' : (
                <>
                  {k !== 'Duration' && (d > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)} {signed(d, f)}
                </>
              )}
            </span>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head">
        <button className="btn icon ghost" onClick={() => nav(fresh ? '/history' : (-1 as any))} aria-label={tr("Back")}>
          <ChevronLeft size={26} />
        </button>
        <div className="grow">
          <h1 className="ellipsis">{fresh ? 'Summary' : splitName(s.name)[0]}</h1>
          {!fresh && <div className="sub">{fmtDateLong(sessionDate(s))}</div>}
        </div>
        {!fresh && (
          <button className="btn icon sm" onClick={share} disabled={sharing} aria-label={tr("Share summary")}>
            <Share2 size={18} />
          </button>
        )}
      </div>

      {fresh && (
        <div className="card done-hero">
          <div className="done-badge">
            <Check size={26} strokeWidth={3} />
          </div>
          <div className="done-title">{tr("Workout complete")}</div>
          <div className="done-sub">
            {splitName(s.name)[0]} · {fmtDateLong(sessionDate(s))}
          </div>
          {prs.length > 0 ? (
            <span className="chip pr" style={{ marginTop: 6 }}>
              <Trophy size={12} /> {prs.length} new record{prs.length > 1 ? 's' : ''}
            </span>
          ) : pm && volDelta > 0 ? (
            <span className="chip ok" style={{ marginTop: 6 }}>
              {signed(volDelta, fmtVolume)} more than last time
            </span>
          ) : null}
        </div>
      )}

      {/* the numbers first, then the photo as one quiet row */}
      {stats}
      {photo}
      <CoachNotes sessionId={s.id} />

      {prs.length > 0 && (
        <div className="card pr-card">
          <h2>
            <Trophy size={20} /> {prs.length} personal record{prs.length > 1 ? 's' : ''}
          </h2>
          <div style={{ marginTop: 6 }}>
            {/* the first three; the kind of record is on the exercise page */}
            {(allPrs ? prs : prs.slice(0, 3)).map((p, i) => (
              <div key={i} className="pr-item">
                <div className="n">{prName(p)}</div>
                <div className="w">
                  {fmtKg(p.weight)} kg × {p.reps}
                </div>
              </div>
            ))}
          </div>
          {prs.length > 3 && (
            <button className="btn ghost sm" style={{ marginTop: 4 }} onClick={() => setAllPrs((v) => !v)}>
              {allPrs ? tr('Show less') : tr('See {n} more', { n: prs.length - 3 })}
            </button>
          )}
        </div>
      )}

      {comparison}

      {muscles}

      {s.data.exercises.map((e, i) => {
        const done = e.sets.filter((x) => x.done)
        if (!done.length) return null
        const exOf = db.exercises.find((x) => x.id === e.exercise_id)
        const tracking = trackingOf(exOf)
        const hasPr = done.some((x) => prIds.has(x.id))
        let n = 0
        return (
          <div key={i} className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <ThumbButton exercise={exOf} name={nameOf(e.exercise_id, e.name)} size={44} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="hv-exname">{nameOf(e.exercise_id, e.name)}</div>
                <div className="small muted">
                  {exLine(done, tracking)}
                  {/* compare the whole exercise (it may appear twice in a workout), once, on its first card */}
                  {tracking === 'weight_reps' && s.data.exercises.findIndex((x) => x.exercise_id === e.exercise_id) === i && (
                    <VsLast
                      now={s.data.exercises.filter((x) => x.exercise_id === e.exercise_id).reduce((t, x) => t + workVolume(x.sets), 0)}
                      before={lastVolume(e.exercise_id)}
                      parts={s.data.exercises.filter((x) => x.exercise_id === e.exercise_id).length}
                    />
                  )}
                </div>
              </div>
              {hasPr && (
                <span className="chip pr">
                  <Trophy size={12} /> {tr("PR")}
                </span>
              )}
            </div>
            <div className="sd-sets">
              {done.map((x) => {
                if (x.kind !== 'warmup') n++
                const pr = prIds.has(x.id)
                return (
                  <div key={x.id} className={`sd-set${pr ? ' pr' : ''}`}>
                    <span className="no">{KIND[x.kind] ? <span className={`kind-tag ${x.kind}`}>{KIND[x.kind]}</span> : n}</span>
                    <span className="what">
                      <SetText x={x} tracking={tracking} />
                    </span>
                    {x.rpe != null && <span className="small muted">RPE {x.rpe}</span>}
                    {pr && (
                      <span className="chip pr" aria-label={tr("Record set")}>
                        <Trophy size={12} />
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}

      {s.notes && (
        <div className="card">
          <div className="small muted">{tr("Notes")}</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{s.notes}</div>
        </div>
      )}

      {/* an imported or quick workout has no plan yet: one tap makes it a workout on Train */}
      {!(s.workout_id && db.workouts.some((w) => w.id === s.workout_id)) && s.data.exercises.some((e) => e.sets.some((x) => x.kind !== 'warmup')) && (
        <button className="btn primary block" onClick={saveAsWorkout}>
          <Plus size={16} aria-hidden /> {tr("Save as a workout")}
        </button>
      )}
      <button className="btn" onClick={() => setEditing(true)}>
        <Pencil size={16} /> {tr("Edit workout")}
      </button>
      {/* rare and confirmed: quiet red text, not a red block at the end of every summary */}
      <button className="btn ghost danger-text" onClick={() => setConfirm(true)}>
        <Trash2 size={16} /> {tr("Delete this workout")}
      </button>
      {/* right after a workout: Done and Share sit at the bottom of the screen, always in reach */}
      {fresh && (
        <div className="sd-bar">
          <button className="btn icon sd-share" onClick={share} disabled={sharing} aria-label={tr('Share summary')}>
            <Share2 size={20} />
          </button>
          <button className="btn primary sd-done" onClick={() => nav('/', { replace: true })}>
            {tr("Done")}
          </button>
        </div>
      )}
      {confirm && (
        <Confirm
          title={tr("Delete this workout from history?")}
          text={tr("Records are recalculated without it.")}
          confirmLabel={tr("Delete")}
          danger
          onConfirm={() => {
            remove('sessions', s.id)
            nav('/history')
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  )
}
