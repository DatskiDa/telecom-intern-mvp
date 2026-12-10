import type { FiberState } from '../src/types/engine'
import { describe, expect, it } from 'vitest'
import { fiberArchive, fiberDiagnosis, fiberDock, fiberHints, fiberReplies, fiberRoute } from '../src/data/fiberCase'
import { workCase } from '../src/data/callsCase'
import { dispatchFiber, fiberDistance, fiberHint, measureFiber, newFiberState, placeFiberMarker, pointAlongFiber, retryFiber, runFiberCommand } from '../src/engine/fiberCase'
import { createGameStore } from '../src/store/gameStore'

function measured() {
  return runFiberCommand(runFiberCommand(runFiberCommand(newFiberState(), 'ПОДКЛЮЧИТЬСЯ'), 'АРХИВНЫЙ ЗАМЕР'), 'ДИАГНОСТИКА')
}

describe('case 5', () => {
  it('measures the authored route and sums straight segments', () => {
    expect(fiberRoute.slice(1).map((point, index) => fiberDistance(fiberRoute[index]!, point))).toEqual([1000, 1200, 1800])
    expect(measureFiber(fiberRoute)).toBe(fiberArchive)
    expect(measureFiber([])).toBeNull()
    expect(measureFiber(fiberRoute.slice(0, 1))).toBeNull()
    expect(measureFiber([fiberRoute[0]!, fiberRoute[2]!])).toBeCloseTo(Math.hypot(1000, 1200))
    expect(pointAlongFiber(fiberRoute, fiberDiagnosis)).toEqual({ x: 1700, y: 1380 })
  })

  it('advances hints from actual results, including out-of-order commands', () => {
    let state = runFiberCommand(newFiberState(), 'ДИАГНОСТИКА')
    expect(state.journal[0]?.response).toBe(fiberReplies.offline)
    expect(fiberHint(state)).toBe(fiberHints[0])
    state = runFiberCommand(state, 'ПОДКЛЮЧИТЬСЯ')
    state = runFiberCommand(state, 'ДИАГНОСТИКА')
    expect(fiberHint(state)).toBe(fiberHints[1])
    state = runFiberCommand(state, 'АРХИВНЫЙ ЗАМЕР')
    expect(fiberHint(runFiberCommand(state, 'ПОДКЛЮЧИТЬСЯ'))).toBe(fiberHints[3])
    expect(fiberHint(runFiberCommand(runFiberCommand(newFiberState(), 'ПОДКЛЮЧИТЬСЯ'), 'АРХИВНЫЙ ЗАМЕР'))).toBe(fiberHints[2])
  })

  it('accepts exactly 50 m without measurement points and rejects farther placements', () => {
    expect(placeFiberMarker(fiberDock)).toBeNull()
    const nearDock = { x: fiberDock.x + 80, y: fiberDock.y }
    const outsideDock = { x: fiberDock.x + 150, y: fiberDock.y }
    expect(placeFiberMarker(nearDock, outsideDock)).toBe(nearDock)
    expect(placeFiberMarker(outsideDock, nearDock)).toBeNull()
    expect(dispatchFiber({ ...measured(), marker: { x: 1750, y: 1380 } }).result).toBe('success')
    const missed = dispatchFiber({ ...measured(), marker: { x: 1750.01, y: 1380 } })
    expect(missed.result).toBe('miss')
    expect(dispatchFiber(missed)).toBe(missed)
    expect(missed.attempts).toBe(2)
    expect(dispatchFiber({ ...newFiberState(), marker: { x: 1700, y: 1380 } }).attempts).toBe(3)
  })

  it('retains journal and measurements only for a retry within the case', () => {
    const state = { ...measured(), marker: { x: 100, y: 100 }, points: fiberRoute }
    const failed = [1, 2, 3].reduce<FiberState>((previous) => dispatchFiber({ ...previous, result: null }), state)
    expect(failed.result).toBe('exhausted')
    expect(failed.marker).toBe(state.marker)
    expect(failed.points).toBe(fiberRoute)
    expect(retryFiber(failed)).toEqual({ ...state, marker: null, points: [], attempts: 3, result: null })
    expect(newFiberState().journal).toEqual([])
  })

  it.each([1, 2, 3] as const)('returns to the same evening and rejects a callback before reload on day %i', (workDay) => {
    const store = createGameStore(() => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }))
    const visit = { stage: 'meeting', knowsOffice: true, receptionLine: null, meetingStep: 'workTask', workDay, developerWorkCase: 5 } as const
    store.setState({ mode: 'chapter_end', centerVisit: visit })
    store.getState().advanceMeeting('workTask')
    expect(store.getState().centerVisit).toBe(visit)
    store.getState().saveGameSlot('slot_1')
    store.getState().loadGameSlot('slot_1')
    const loaded = store.getState().centerVisit!
    store.getState().finishFiberCase(visit)
    expect(store.getState().centerVisit).toBe(loaded)
    store.getState().finishFiberCase(loaded)
    expect(store.getState().centerVisit).toMatchObject({ workDay, meetingStep: workDay === 3 ? 'workFarewell' : 'workWalkToDad', developerWorkCase: undefined })
    expect(workCase({ work: 0, interest: 0, pace: 0 }, 2)).toBe(5)
  })
})
