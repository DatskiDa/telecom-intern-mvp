import { describe, expect, it } from 'vitest'
import { callsLines, workCase } from '../src/data/callsCase'
import { callsQueue, checkCalls, newCallsState, runCallsCommand as run } from '../src/engine/callsCase'
import { createGameStore } from '../src/store/gameStore'
import type { CallsRoute, CallsState } from '../src/types/engine'

function inspectLine(state: CallsState, route: CallsRoute) {
  return (['ПРОВЕРИТЬ', 'НАГРУЗКА', 'ПРЕДЕЛ'] as const).reduce((current, command) => run(current, route, command), state)
}

function moveLoad(state: CallsState, route: CallsRoute, value: string) {
  return run(inspectLine(state, route), route, 'ДОБАВИТЬ', value)
}

function fillFirstReserve() {
  return moveLoad(newCallsState(), 'А', '30')
}

describe('case 2', () => {
  it('uses the fixed line data and routes branch one by workday', () => {
    expect(callsLines).toEqual({
      А: { load: 20, limit: 50 }, Б: { load: 30, limit: 30 }, В: null,
      Г: { load: 10, limit: 30 }, Д: { load: 40, limit: 40 }, Е: { load: 15, limit: 40 },
    })
    expect(checkCalls(newCallsState())).toEqual({ complete: false, remaining: 60 })
    expect(([1, 2, 3] as const).map((day) => workCase({ work: 0, interest: 0, pace: 0 }, day))).toEqual([2, 5, 7])
    expect(([1, 2, 3] as const).map((day) => workCase({ work: 1, interest: 1, pace: 1 }, day))).toEqual([2, 5, 7])
    expect(workCase({}, 1)).toBeUndefined()
  })

  it('records snapshots and only removes the load the player added', () => {
    let state = inspectLine(fillFirstReserve(), 'Г')
    const firstMeasurement = state.Г.journal.length
    state = run(state, 'Г', 'НАГРУЗКА')
    state = run(state, 'Г', 'ДОБАВИТЬ', '15')
    state = run(state, 'Г', 'УБРАТЬ', '7')
    state = run(state, 'Г', 'НАГРУЗКА')
    expect(state.Г.journal.slice(firstMeasurement).map((entry) => entry.response)).toEqual([
      'Нагрузка: 10', 'Команда выполнена. Добавлено: 15', 'Команда выполнена. Убрано: 7', 'Нагрузка: 18',
    ])
    expect(callsQueue(state)).toBe(22)
    expect(run(state, 'Г', 'УБРАТЬ', '9').Г.added).toBe(8)
    expect(callsQueue(run(state, 'Г', 'УБРАТЬ', '8'))).toBe(30)
  })

  it.each(['', '0', '-1', '1.5', '25', '9999999999999999999'])('rejects invalid additions atomically (%s)', (amount) => {
    const initial = inspectLine(fillFirstReserve(), 'Г')
    const result = run(initial, 'Г', 'ДОБАВИТЬ', amount)
    expect(callsQueue(result)).toBe(30)
    expect(result.Г.added).toBe(0)
    expect(result.Г.journal.at(-1)?.error).toBe(true)
  })

  it('keeps the initial loads and measurements of Г and Е when А fills', () => {
    let state = newCallsState()
    expect(run(state, 'Г', 'НАГРУЗКА').Г.journal.at(-1)?.error).toBe(true)
    state = inspectLine(inspectLine(state, 'Г'), 'Е')
    expect(state.Г.journal.some((entry) => entry.response === 'Нагрузка: 10')).toBe(true)
    expect(state.Е.journal.some((entry) => entry.response === 'Нагрузка: 15')).toBe(true)
    const filled = moveLoad(state, 'А', '30')
    expect(filled.Г).toBe(state.Г)
    expect(filled.Е).toBe(state.Е)
    expect(run(filled, 'Г', 'НАГРУЗКА').Г.journal.at(-1)?.response).toBe('Нагрузка: 10')
    expect(run(filled, 'Е', 'НАГРУЗКА').Е.journal.at(-1)?.response).toBe('Нагрузка: 15')
  })

  it.each([[20, 20, 20], [30, 10, 20]])('accepts distinct valid solutions (%i, %i, %i)', (a, g, e) => {
    const state = moveLoad(moveLoad(moveLoad(newCallsState(), 'Г', String(g)), 'Е', String(e)), 'А', String(a))
    expect(checkCalls(state).complete).toBe(true)
  })

  it('rejects a transfer above the remaining queue even when the line has capacity', () => {
    const state = moveLoad(fillFirstReserve(), 'Г', '20')
    const result = moveLoad(state, 'Е', '11')
    expect(callsQueue(result)).toBe(10)
    expect(result.Е.added).toBe(0)
    expect(result.Е.journal.at(-1)?.response).toContain('остатка очереди')
  })

  it.each([1, 2, 3] as const)('returns to the same evening and ignores callbacks from before a slot reload (day %i)', (workDay) => {
    const store = createGameStore(() => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }))
    const visit = { stage: 'meeting', knowsOffice: true, receptionLine: null, meetingStep: 'workTask', workDay, developerWorkCase: 2 } as const
    store.setState({ mode: 'chapter_end', centerVisit: visit })
    store.getState().advanceMeeting('workTask')
    expect(store.getState().centerVisit).toBe(visit)
    store.getState().saveGameSlot('slot_1')
    store.getState().loadGameSlot('slot_1')
    const loaded = store.getState().centerVisit!
    expect(loaded).toEqual(visit)
    expect(store.getState().loadVersion).toBe(1)
    store.getState().finishCallsCase(visit)
    expect(store.getState().centerVisit).toBe(loaded)
    store.getState().finishCallsCase(loaded)
    store.getState().finishCallsCase(loaded)
    expect(store.getState().centerVisit).toMatchObject({ workDay, meetingStep: workDay === 3 ? 'workFarewell' : 'workWalkToDad' })
    if (workDay === 3) return
    store.getState().advanceMeeting('workWalkToDad')
    store.getState().advanceMeeting('workGoHome')
    store.getState().advanceMeeting('workHomeFade')
    expect(store.getState().centerVisit?.meetingStep).toBe('workNight')
  })
})
