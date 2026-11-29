import { describe, expect, it } from 'vitest'
import { weightPace } from './weightPace'

describe('weightPace', () => {
  it('gaining: on track, slow, stalled, too fast, wrong way', () => {
    expect(weightPace('gain', 0.3, 73).status).toBe('on-track') // 0.41 %
    expect(weightPace('gain', 0.12, 73).status).toBe('slow') // 0.16 %
    expect(weightPace('gain', 0.02, 73).status).toBe('stalled')
    expect(weightPace('gain', 0.6, 73).status).toBe('fast') // 0.82 %
    expect(weightPace('gain', -0.3, 73).status).toBe('wrong-way')
  })
  it('losing mirrors it', () => {
    expect(weightPace('lose', -0.5, 80).status).toBe('on-track') // −0.63 %
    expect(weightPace('lose', -0.2, 80).status).toBe('slow')
    expect(weightPace('lose', 0, 80).status).toBe('stalled')
    expect(weightPace('lose', -1, 80).status).toBe('fast')
    expect(weightPace('lose', 0.3, 80).status).toBe('wrong-way')
  })
  it('maintaining: steady or drifting', () => {
    expect(weightPace('maintain', 0.05, 73).status).toBe('on-track')
    expect(weightPace('maintain', 0.3, 73).status).toBe('drifting-up')
    expect(weightPace('maintain', -0.3, 73).status).toBe('drifting-down')
  })
  it('gives the target range in kg a week for this body weight', () => {
    expect(weightPace('gain', 0.3, 73).kgRange).toEqual([0.18, 0.37])
  })
})
