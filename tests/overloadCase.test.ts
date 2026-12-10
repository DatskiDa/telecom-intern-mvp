import { describe, expect, it } from 'vitest'
import { currentWorkCase } from '../src/data/callsCase'
import { overloadInitial, overloadSpike } from '../src/data/overloadCase'
import { transferOverload, transferableLoad } from '../src/engine/overloadCase'
import { createGameStore } from '../src/store/gameStore'
import type { OverloadReserve } from '../src/types/engine'

describe('case 7', () => {
  it.each([11, 20, 34])('accepts a transfer of %i to reserve A', (amount) => {
    const result = transferOverload('manage', overloadSpike, 'a', String(amount))
    expect(result).toEqual({ loads: { ...overloadSpike, main: 100 - amount, a: 10 + amount }, complete: true, error: null })
    expect(Object.values(result.loads).reduce((sum, load) => sum + load, 0)).toBe(235)
  })

  it.each([
    ['a', '35'], ['b', '5'], ['c', '5'], ['a', '41'], ['a', ''],
    ['a', '0'], ['a', '-2'], ['a', '1.5'], ['a', '2x'], ['', '10'],
  ] as const)('leaves all loads unchanged for %s / %s', (reserve, amount) => {
    const result = transferOverload('manage', overloadSpike, reserve, amount)
    expect(result.loads).toBe(overloadSpike)
    expect(result.error).toBeTruthy()
    expect(result.complete).toBe(false)
  })

  it('keeps critical load and accepts partial transfers until every channel is safe', () => {
    const steps: readonly [OverloadReserve, string][] = [['b', '4'], ['c', '4'], ['a', '3']]
    let loads = overloadSpike
    steps.forEach(([reserve, amount], index) => {
      const result = transferOverload('manage', loads, reserve, amount)
      loads = result.loads
      expect(result.error).toBeNull()
      expect(result.complete).toBe(index === 2)
      expect(Object.values(loads).reduce((sum, load) => sum + load, 0)).toBe(235)
    })
    expect(loads).toEqual({ main: 89, a: 13, b: 44, c: 89 })
    expect(transferableLoad(loads)).toBe(29)
    expect(transferOverload('success', loads, 'a', '3').loads).toBe(loads)
    expect(transferOverload('watch', overloadInitial, 'a', '1').complete).toBe(false)
    expect(transferOverload('manage', { ...overloadSpike, main: 61 }, 'a', '2').error).toBeTruthy()
  })

  it.each([1, 2, 3] as const)('restores override, rejects skip and returns to day %i', (workDay) => {
    const saved = new Map<string, string>()
    const store = createGameStore(() => ({
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => { saved.set(key, value) },
      removeItem: (key) => { saved.delete(key) },
    }))
    const visit = { stage: 'meeting', knowsOffice: true, receptionLine: null, meetingStep: 'workTask', workDay, developerWorkCase: 7 } as const
    store.setState({ mode: 'chapter_end', centerVisit: visit })
    store.getState().advanceMeeting('workTask')
    expect(store.getState().centerVisit).toBe(visit)
    store.getState().saveGameSlot('slot_1')
    store.getState().loadGameSlot('slot_1')
    const loaded = store.getState().centerVisit!
    expect(loaded.developerWorkCase).toBe(7)
    expect(loaded).not.toBe(visit)
    store.getState().finishOverloadCase(visit)
    expect(store.getState().centerVisit).toBe(loaded)
    store.setState({ isPaused: true })
    store.getState().finishOverloadCase(loaded)
    expect(store.getState().centerVisit).toBe(loaded)
    store.setState({ isPaused: false })
    store.getState().finishOverloadCase(loaded)
    const evening = store.getState().centerVisit
    expect(evening).toMatchObject({ workDay, meetingStep: workDay === 3 ? 'workFarewell' : 'workWalkToDad', developerWorkCase: undefined })
    store.getState().finishOverloadCase(loaded)
    expect(store.getState().centerVisit).toBe(evening)
  })

  it('keeps canonical case order', () => {
    expect(([1, 2, 3] as const).map((workDay) => currentWorkCase({
      stage: 'meeting', knowsOffice: true, receptionLine: null, meetingAnswers: { work: 0, interest: 0, pace: 0 }, workDay,
    }))).toEqual([2, 5, 7])
  })
})
