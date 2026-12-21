import { describe, expect, it } from 'vitest'
import { catalog, findPkProfile, findProduct, trialsFor } from '@/data'
import { findOverlap } from '@/domain/overlap'

describe('Glemway', () => {
  const glemway = findProduct('glemway')

  it('is a weekly injection with a level curve and both label trials', () => {
    expect(glemway?.intervalDays).toBe(7)
    expect(findPkProfile(glemway?.pkProfile)?.pk?.halfLifeHours).toBe(168)
    expect(trialsFor(glemway!).map((t) => t.id)).toEqual(['redefine-1', 'redefine-2'])
  })

  it('steps up over 16 weeks to 2.4', () => {
    const steps = glemway!.titration!.steps
    expect(steps.map((s) => s.doseMg)).toEqual([0.25, 0.5, 1, 1.7, 2.4])
    expect(steps.at(-1)!.from).toBe(17)
  })

  it('prints the label trial figures', () => {
    const t1 = catalog.trials.find((x) => x.id === 'redefine-1')!
    const t2 = catalog.trials.find((x) => x.id === 'redefine-2')!
    expect(t1.arms.map((a) => a.change)).toEqual([-2.8, -20.4])
    expect(t2.arms.map((a) => a.change)).toEqual([-3.1, -13.9])
  })

  it('flags Glemway beside Wegovy as different medicines', () => {
    const med = (id: string) => {
      const p = findProduct(id)!
      return { id, name: p.name, pkProfile: p.pkProfile, molecule: p.molecule, route: p.route }
    }
    expect(findOverlap([med('wegovy'), med('glemway')])?.kind).toBe('molecules')
  })
})
