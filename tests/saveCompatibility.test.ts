import { expect, it } from 'vitest'
import { createGameStore, saveKey } from '../src/store/gameStore'

it('загружает старый слот, в котором ещё были данные дневника', () => {
  const progress = {
    mode: 'explore', roomId: 'bedroom', playerX: 48, playerY: 0, dialogNodeId: null,
    deskLampOn: false, bedsideLampOn: false,
    journal: { entries: ['bedroom-computer'], marked: ['bedroom-computer'], attached: [] },
  }
  const values = new Map([[saveKey, JSON.stringify({
    version: 0, state: { ...progress, saveSlots: { slot_1: { progress, savedAt: 1 } } },
  })]])
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const store = createGameStore(() => storage)
  store.getState().loadGameSlot('slot_1')
  expect(store.getState()).toMatchObject({
    mode: 'explore', roomId: 'bedroom', playerX: 48, deskLampOn: false, bedsideLampOn: false,
  })
  expect(store.getState()).not.toHaveProperty('journal')
})

it('восстанавливает контрольную точку у входа в квартиру', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const store = createGameStore(() => storage)
  store.setState({ mode: 'chapter_end', checkpoint: 'prologue_01_done' })
  store.getState().reachHomeCheckpoint()
  store.getState().returnToTitle()

  const resumed = createGameStore(() => storage)
  resumed.getState().loadGameSlot('slot_1')
  expect(resumed.getState()).toMatchObject({
    mode: 'chapter_end', checkpoint: 'returned_home', roomId: 'hallway', centerVisit: null,
  })
})

it.each([
  [1, 'mondayOfficeSkip', 1, 'mondayLobby'],
  [1, 'workGoHome', 2, 'tuesdayTitle'],
  [2, 'workMorningTitle', 2, 'tuesdayTitle'],
  [2, 'workWalkToDad', 2, 'tuesdayAnswer'],
  [3, 'mondayOfficeArrival', 3, 'wednesdayTitle'],
  [3, 'workTask', 3, 'workTask'],
  [3, 'wednesdayAnswer', 3, 'wednesdayAnswer'],
])('переносит день %i и шаг %s в хронологию первой ветки', (workDay, meetingStep, nextDay, nextStep) => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const progress = {
    mode: 'chapter_end', roomId: 'bedroom', playerX: 48, playerY: 0, dialogNodeId: null,
    checkpoint: 'prologue_01_done',
    centerVisit: {
      stage: 'meeting', knowsOffice: true, receptionLine: null, meetingStep, workDay,
      meetingAnswers: { work: 0, interest: 0, pace: 0 },
    },
  }
  storage.setItem(saveKey, JSON.stringify({
    version: 0, state: { ...progress, saveSlots: { slot_1: { progress, savedAt: 1 } } },
  }))
  const store = createGameStore(() => storage)
  expect(store.getState().centerVisit).toMatchObject({ workDay: nextDay, meetingStep: nextStep })
  store.getState().loadGameSlot('slot_1')
  expect(store.getState().centerVisit).toMatchObject({ workDay: nextDay, meetingStep: nextStep })
})
