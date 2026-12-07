import { describe, expect, it } from 'vitest'
import {
  dueState,
  dueText,
  intervalText,
  nextDueAt,
  remainingFraction,
  doseFromUnits,
  syringeReading,
} from '@/domain/schedule'

const MIN = 60_000
const H = 60 * MIN
const DAY = 24 * H

describe('next dose', () => {
  it('adds the interval to the last dose', () => {
    expect(nextDueAt(0, 7)).toBe(7 * DAY)
    expect(nextDueAt(null, 7)).toBeNull()
  })

  it('reads days ahead, hours when close, due within a day either side, then late', () => {
    expect(dueState(3 * DAY, 0)).toEqual({ kind: 'later', days: 3 })
    expect(dueState(5 * H, 0)).toEqual({ kind: 'soon', hours: 5 })
    expect(dueState(0, 10 * H)).toEqual({ kind: 'due' })
    expect(dueState(0, 2.5 * DAY)).toEqual({ kind: 'late', days: 2 })
  })

  it('switches from days to hours at 24 hours, never showing 24 hours', () => {
    expect(dueState(DAY, 0)).toEqual({ kind: 'later', days: 1 })
    expect(dueState(DAY - 1, 0)).toEqual({ kind: 'soon', hours: 23 })
    expect(dueState(23.4 * H, 0)).toEqual({ kind: 'soon', hours: 23 })
  })

  it('reads about an hour from 46 to 89 minutes', () => {
    expect(dueState(89 * MIN, 0)).toEqual({ kind: 'soon', hours: 1 })
    expect(dueState(46 * MIN, 0)).toEqual({ kind: 'soon', hours: 1 })
  })

  it('counts the last 45 minutes in quarter hours, rounding up, then now', () => {
    expect(dueState(45 * MIN, 0)).toEqual({ kind: 'minutes', minutes: 45 })
    expect(dueState(31 * MIN, 0)).toEqual({ kind: 'minutes', minutes: 45 })
    expect(dueState(30 * MIN, 0)).toEqual({ kind: 'minutes', minutes: 30 })
    expect(dueState(16 * MIN, 0)).toEqual({ kind: 'minutes', minutes: 30 })
    expect(dueState(15 * MIN, 0)).toEqual({ kind: 'minutes', minutes: 15 })
    expect(dueState(1, 0)).toEqual({ kind: 'minutes', minutes: 15 })
    expect(dueState(0, 0)).toEqual({ kind: 'due' })
  })
})

describe('remainingFraction', () => {
  it('runs from 1 after a dose to 0 when due, and stays at 0 once late', () => {
    expect(remainingFraction(7 * DAY, 7, 0)).toBe(1)
    expect(remainingFraction(7 * DAY, 7, 3.5 * DAY)).toBeCloseTo(0.5, 12)
    expect(remainingFraction(7 * DAY, 7, 7 * DAY)).toBe(0)
    expect(remainingFraction(7 * DAY, 7, 9 * DAY)).toBe(0)
    expect(remainingFraction(7 * DAY, 0, 0)).toBe(0)
  })

  it('zooms to the last day once hours remain, and to the last hour once minutes remain', () => {
    expect(remainingFraction(7 * DAY, 7, 6 * DAY)).toBeCloseTo(1 / 7, 12)
    expect(remainingFraction(7 * DAY, 7, 6 * DAY + 1)).toBeCloseTo(1, 6)
    expect(remainingFraction(7 * DAY, 7, 7 * DAY - 12 * H)).toBeCloseTo(0.5, 12)
    expect(remainingFraction(7 * DAY, 7, 7 * DAY - 30 * MIN)).toBeCloseTo(0.5, 12)
    expect(remainingFraction(DAY, 1, 12 * H)).toBeCloseTo(0.5, 12)
  })
})

describe('syringeReading', () => {
  it('turns a dose into mL and U-100 units', () => {
    const r = syringeReading(0.25, 2.5)
    expect(r.ml).toBeCloseTo(0.1, 12)
    expect(r.units).toBeCloseTo(10, 12)
    expect(() => syringeReading(0, 2.5)).toThrow(RangeError)
  })
})

describe('doseFromUnits', () => {
  it('turns U-100 units back into a dose that reads on the same mark', () => {
    expect(doseFromUnits(24, 2.5)).toBe(0.6)
    expect(doseFromUnits(10, 2.5)).toBe(0.25)
    for (const mgPerMl of [1.25, 2.5, 3, 5, 10]) {
      for (let units = 1; units <= 100; units++) {
        const back = syringeReading(doseFromUnits(units, mgPerMl), mgPerMl).units
        expect(Math.round(back * 10) / 10).toBe(units)
      }
    }
    expect(() => doseFromUnits(0, 2.5)).toThrow(RangeError)
  })
})

describe('intervalText', () => {
  it('names the common schedules and counts the rest', () => {
    expect(intervalText(1)).toBe('daily')
    expect(intervalText(7)).toBe('weekly')
    expect(intervalText(10)).toBe('every 10 days')
  })
})

describe('dueText', () => {
  it('formats every DueState kind including singular and plural forms', () => {
    expect(dueText({ kind: 'later', days: 3 })).toBe('Due in 3 days')
    expect(dueText({ kind: 'later', days: 1 })).toBe('Due in 1 day')
    expect(dueText({ kind: 'soon', hours: 5 })).toBe('Due in 5 hours')
    expect(dueText({ kind: 'soon', hours: 1 })).toBe('Due in 1 hour')
    expect(dueText({ kind: 'minutes', minutes: 30 })).toBe('Due in 30 minutes')
    expect(dueText({ kind: 'due' })).toBe('Due now')
    expect(dueText({ kind: 'late', days: 2 })).toBe('2 days late')
    expect(dueText({ kind: 'late', days: 1 })).toBe('1 day late')
  })
})
