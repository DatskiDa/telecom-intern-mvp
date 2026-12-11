import { describe, expect, it } from 'vitest'
import { dinnerStartId, prologueGraph } from '../src/data/prologueGraph'
import { getDialogNode, resolveDialogStep } from '../src/engine/dialogEngine'
import { createGameStore, saveKey } from '../src/store/gameStore'

describe('граф пролога', () => {
  it.each(['technology', 'undecided'])('проходит все 23 реплики с выбором %s', (choiceId) => {
    expect(Object.keys(prologueGraph)).toHaveLength(23)
    let nodeId: string = dinnerStartId

    for (let index = 1; index < 23; index++) {
      expect(nodeId).toBe(`dinner-${index}`)
      const step = resolveDialogStep(prologueGraph, nodeId, index === 12 ? choiceId : undefined)
      if (step.kind !== 'advance') throw new Error(`Ожидался переход из ${nodeId}`)
      nodeId = step.nodeId
    }

    expect(nodeId).toBe('dinner-23')
    expect(resolveDialogStep(prologueGraph, nodeId)).toEqual({ kind: 'complete', mode: 'explore' })
  })

  it('блокирует отсутствующий и неверный варианты ответа, неизвестный узел и битую ссылку', () => {
    expect(getDialogNode(prologueGraph, 'dinner-12')?.choices).toHaveLength(2)
    expect(resolveDialogStep(prologueGraph, 'dinner-12')).toEqual({ kind: 'blocked' })
    expect(resolveDialogStep(prologueGraph, 'dinner-12', 'invalid')).toEqual({ kind: 'blocked' })
    expect(resolveDialogStep(prologueGraph, 'constructor')).toEqual({ kind: 'blocked' })
    expect(resolveDialogStep({ first: { speaker: 'hero', text: 'Тест', nextId: 'missing' } }, 'first'))
      .toEqual({ kind: 'blocked' })
  })

  it('сохраняет ожидающий выбора узел и применяет только валидный ответ', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
      removeItem: (key: string) => { data.delete(key) },
    }

    const store = createGameStore(() => storage)
    store.getState().stepDialog()
    expect(store.getState().mode).toBe('title')
    store.getState().startGame()
    for (let index = 1; index < 12; index++) store.getState().stepDialog()

    const resumed = createGameStore(() => storage)
    const awaitingChoice = resumed.getState()
    expect(awaitingChoice).toMatchObject({ mode: 'vn_dialog', dialogNodeId: 'dinner-12', toast: null })
    awaitingChoice.stepDialog()
    awaitingChoice.stepDialog('invalid')
    expect(resumed.getState()).toBe(awaitingChoice)
    awaitingChoice.stepDialog('technology')
    expect(resumed.getState().dialogNodeId).toBe('dinner-13')
    resumed.getState().resetGame()
    expect(createGameStore(() => storage).getState()).toMatchObject({ mode: 'title', dialogNodeId: null })

    storage.setItem(saveKey, JSON.stringify({
      version: 0,
      state: { mode: 'vn_thought', dialogNodeId: 'dinner-1', roomId: 'bedroom', playerX: 76 },
    }))
    expect(createGameStore(() => storage).getState().mode).toBe('title')

    const legacy = { mode: 'vn_thought', dialogNodeId: 'bedtime-thought-2', roomId: 'bedroom', playerX: 76 }
    storage.setItem(saveKey, JSON.stringify({
      version: 0,
      state: { ...legacy, saveSlots: { slot_1: { savedAt: 1, progress: legacy } } },
    }))
    const migrated = createGameStore(() => storage)
    const morning = { mode: 'chapter_end', dialogNodeId: null, checkpoint: 'prologue_01_done' }
    expect(migrated.getState()).toMatchObject(morning)
    migrated.getState().loadGameSlot('slot_1')
    expect(migrated.getState()).toMatchObject({ ...morning, activeSaveSlot: 'slot_1' })
  })
})
