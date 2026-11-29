import { describe, expect, it } from 'vitest'
import { activitySession, fmtDur } from './activities'
import { recoveryView } from './recovery'
import { emptyDB } from './types'

describe('activities', () => {
  it('a 90 min climb yesterday is a finished session with the right length', () => {
    const s = activitySession({ userId: 'u', kind: 'climbing', date: '2026-11-28', time: '18:00', minutes: 90, note: '' })
    expect(s.data.activity).toEqual({ kind: 'climbing', minutes: 90 })
    expect(s.data.exercises).toEqual([])
    expect(new Date(s.finished_at!).getTime() - new Date(s.started_at).getTime()).toBe(90 * 60_000)
    expect(s.name).toBe('Climbing')
  })
  it('counts for muscle recovery', () => {
    const db = emptyDB()
    const s = activitySession({ userId: 'u', kind: 'climbing', date: '2026-11-28', time: '18:00', minutes: 90, note: '' })
    db.sessions = [s]
    const v = recoveryView(db, new Date(new Date(s.finished_at!).getTime() + 12 * 3600_000))
    expect(v.recovering).toEqual(expect.arrayContaining(['Back', 'Biceps', 'Forearms']))
  })
  it('formats durations', () => {
    expect(fmtDur(90)).toBe('1h 30m')
    expect(fmtDur(45)).toBe('45m')
    expect(fmtDur(120)).toBe('2h')
  })
})
