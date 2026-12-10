import { expect, it } from 'vitest'
import { createGameStore } from '../src/store/gameStore'
import type { CenterVisit } from '../src/types/engine'

function setup() {
  const values = new Map<string, string>()
  const storage = () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  })
  const store = createGameStore(storage)
  const visit = {
    stage: 'meeting', knowsOffice: true, receptionLine: null, meetingAnswers: { work: 0, interest: 0, pace: 0 }, workDay: 3,
  } as const
  return { store, visit, reopen: () => createGameStore(storage) }
}

it.each([
  ['workFarewell', 4, 'workFarewell'],
  ['workExitOffice', undefined, 'workExitOffice'],
  ['workGoHome', undefined, 'workFarewell'],
  ['workHomeFade', undefined, 'workFarewell'],
  ['workFinalAnimation', undefined, 'workFinalAnimation'],
  ['workFinalLine', undefined, 'workFinalLine'],
] as const)('restores a day-three snapshot at %s and rejects stale callbacks', (meetingStep, farewellBeat, restoredStep) => {
  const { store, visit, reopen } = setup()
  const original: CenterVisit = { ...visit, meetingStep, ...(farewellBeat === undefined ? {} : { farewellBeat }) }
  store.setState({ mode: 'chapter_end', centerVisit: original })
  store.getState().saveGameSlot('slot_1')

  const resumed = reopen()
  resumed.getState().loadGameSlot('slot_1')
  const loaded = resumed.getState().centerVisit
  expect(loaded?.meetingStep).toBe(restoredStep)
  expect(loaded?.farewellBeat).toBe(farewellBeat)
  resumed.getState().advanceEnding(original)
  expect(resumed.getState().centerVisit).toBe(loaded)
})

it('preserves the new return to dad and persists completion as soon as the menu button is pressed', () => {
  const { store, visit, reopen } = setup()
  const exit: CenterVisit = { ...visit, meetingStep: 'workExitOffice' }
  store.setState({ mode: 'chapter_end', centerVisit: exit })
  store.getState().advanceEnding(exit)
  store.getState().saveGameSlot('slot_2')

  const resumed = reopen()
  resumed.getState().loadGameSlot('slot_2')
  expect(resumed.getState().centerVisit).toMatchObject({ meetingStep: 'workWalkToDad', farewellSeen: true })
  resumed.getState().advanceMeeting('workWalkToDad')
  resumed.getState().advanceMeeting('workGoHome')
  resumed.getState().advanceMeeting('workHomeFade')
  resumed.getState().advanceEnding(resumed.getState().centerVisit!)
  const line = resumed.getState().centerVisit!
  expect(line.meetingStep).toBe('workFinalLine')
  resumed.getState().togglePause()
  resumed.getState().advanceEnding(line)
  expect(resumed.getState().centerVisit).toBe(line)
  resumed.getState().togglePause()
  resumed.getState().advanceEnding(line)
  const saved = resumed.getState().saveSlots.slot_2
  resumed.getState().advanceEnding(line)
  expect(resumed.getState().saveSlots.slot_2).toBe(saved)
  expect(resumed.getState().centerVisit?.meetingStep).toBe('workFinalFade')
  expect(saved?.progress.centerVisit?.meetingStep).toBe('workCompleted')

  const restarted = reopen()
  expect(restarted.getState().mode).toBe('title')
  expect(restarted.getState().saveSlots.slot_2).toEqual(saved)
  restarted.getState().loadGameSlot('slot_2')
  expect(restarted.getState()).toMatchObject({ mode: 'title', centerVisit: null, activeSaveSlot: null })
  restarted.getState().startNewGame()
  expect(restarted.getState().mode).toBe('vn_dialog')
})

it('keeps all occupied slots when completing a run without an active slot', () => {
  const { store, visit } = setup()
  store.getState().startNewGame()
  for (const id of ['slot_1', 'slot_2', 'slot_3'] as const) store.getState().saveGameSlot(id)
  const slots = store.getState().saveSlots
  store.getState().startNewGame()
  const line: CenterVisit = { ...visit, meetingStep: 'workFinalLine' }
  store.setState({ mode: 'chapter_end', centerVisit: line })
  store.getState().advanceEnding(line)
  store.getState().advanceEnding(store.getState().centerVisit!)
  expect(store.getState().mode).toBe('title')
  expect(store.getState().saveSlots).toBe(slots)
})
