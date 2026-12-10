import { expect, it } from 'vitest'
import { officePositions } from '../src/data/centerVisit'
import { createGameStore } from '../src/store/gameStore'

it('восстанавливает маршрут центра, учитывает препятствия и открывает 104 после стойки', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const store = createGameStore(() => storage)
  const state = store.getState
  store.setState({ mode: 'chapter_end' })
  state().startCenterVisit()
  state().togglePause()
  state().advanceCenterTransition()
  expect(state().centerVisit?.stage).toBe('weekend')
  state().togglePause()
  state().advanceCenterTransition()
  expect(state().centerVisit?.stage).toBe('drive')
  state().advanceCenterTransition()
  expect(state().centerVisit?.stage).toBe('parking')

  state().movePlayer(15, -12)
  expect(state()).toMatchObject({ playerX: 32, playerY: 13 })
  state().movePlayer(0, -4)
  expect(state().playerY).toBe(13)
  state().movePlayer(41.5, 4)
  state().interactAtCenter()
  expect(state().centerVisit?.stage).toBe('hall')
  state().movePlayer(14, -20)
  expect(state()).toMatchObject({ playerX: 24, playerY: 6 })
  state().movePlayer(0, 7)

  const moveTo = (x: number) => state().movePlayer(x - state().playerX)
  moveTo(47)
  state().movePlayer(0, 10)
  expect(state()).toMatchObject({ playerX: 47, playerY: 14 })
  state().movePlayer(0, -1)
  moveTo(officePositions[3])
  state().interactAtCenter()
  expect(state().toast).toBeNull()
  moveTo(officePositions[3] - 2)
  state().movePlayer(0, 13)
  state().interactAtCenter()
  expect(state().toast).toBeNull()
  moveTo(officePositions[3])
  state().interactAtCenter()
  expect(state().toast).toBe('Закрыто')
  state().dismissToast()
  state().movePlayer(0, -13)
  moveTo(26)
  state().movePlayer(0, 30)
  expect(state().playerY).toBe(26)
  state().interactAtCenter()
  state().advanceReceptionDialogue()
  state().saveGameSlot('slot_1')

  const resumed = createGameStore(() => storage).getState
  resumed().loadGameSlot('slot_1')
  expect(resumed().centerVisit).toMatchObject({ stage: 'hall', knowsOffice: false, receptionLine: 1 })
  resumed().advanceReceptionDialogue()
  expect(resumed().centerVisit?.knowsOffice).toBe(true)
  resumed().interactAtCenter()
  expect(resumed().centerVisit?.receptionLine).toBe('repeat')
  resumed().advanceReceptionDialogue()

  resumed().movePlayer(0, -13)
  for (const [index, position] of officePositions.entries()) {
    if (index === 3) continue
    resumed().movePlayer(position - resumed().playerX)
    resumed().movePlayer(0, 13)
    resumed().interactAtCenter()
    expect(resumed().toast).toBe('Закрыто')
    resumed().dismissToast()
    resumed().movePlayer(0, -13)
  }
  resumed().movePlayer(officePositions[3] - resumed().playerX)
  resumed().movePlayer(0, 13)
  resumed().interactAtCenter()
  expect(resumed().centerVisit?.stage).toBe('meeting')
})

it('восстанавливает черновик бланка и все восемь сданных сочетаний', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  for (let combination = 0; combination < 8; combination++) {
    const store = createGameStore(() => storage)
    store.setState({ mode: 'chapter_end', centerVisit: { stage: 'meeting', knowsOffice: true, receptionLine: null, meetingStep: 'form' } })
    const answers = { work: combination & 1 ? 1 : 0, interest: combination & 2 ? 1 : 0, pace: combination & 4 ? 1 : 0 } as const
    store.getState().chooseMeetingAnswer('work', answers.work)
    store.getState().saveGameSlot('slot_1')

    const resumed = createGameStore(() => storage).getState
    resumed().loadGameSlot('slot_1')
    expect(resumed().centerVisit).toMatchObject({ meetingStep: 'form', meetingAnswers: { work: answers.work } })
    resumed().chooseMeetingAnswer('interest', answers.interest)
    resumed().chooseMeetingAnswer('pace', answers.pace)
    resumed().submitMeetingForm()
    resumed().saveGameSlot('slot_1')

    const submitted = createGameStore(() => storage).getState
    submitted().loadGameSlot('slot_1')
    expect(submitted().centerVisit).toMatchObject({ meetingStep: 'sundayTitle', meetingAnswers: answers })
  }
})

it('восстанавливает второй рабочий день и финал без повторного прохождения задания', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const store = createGameStore(() => storage)
  const answers = { work: 0, interest: 1, pace: 0 } as const
  for (const [workDay, meetingStep] of [[2, 'workTask'], [2, 'workGoHome'], [3, 'workEnding']] as const) {
    store.setState({ mode: 'chapter_end', centerVisit: {
      stage: 'meeting', knowsOffice: true, receptionLine: null, meetingAnswers: answers, workDay, meetingStep,
    } })
    store.getState().saveGameSlot('slot_1')

    const resumed = createGameStore(() => storage).getState
    resumed().loadGameSlot('slot_1')
    const restoredStep = meetingStep === 'workEnding' ? 'workFarewell' : meetingStep === 'workGoHome' ? 'tuesdayAnswer' : meetingStep
    expect(resumed().centerVisit).toMatchObject({ workDay, meetingStep: restoredStep, meetingAnswers: answers })
    if (meetingStep !== 'workTask') {
      resumed().advanceMeeting('workTask')
      expect(resumed().centerVisit).toMatchObject({ workDay, meetingStep: restoredStep })
    }
  }
})
