// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TitleScreen } from '../src/components/TitleScreen'
import { createGameStore, gameStore } from '../src/store/gameStore'

function enterExplore(state: ReturnType<typeof gameStore.getState>) {
  state.startNewGame()
  for (let index = 1; index <= 23; index++) state.stepDialog(index === 12 ? 'undecided' : undefined)
}

describe('TitleScreen', () => {
  let container: HTMLDivElement
  let root: Root
  const actions = gameStore.getState()

  function button(label: string) {
    return Array.from(container.querySelectorAll('button')).find((item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label)
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value: vi.fn() },
      close: { configurable: true, value: vi.fn() },
    })
    actions.resetGame()
    gameStore.setState({ saveSlots: {} })
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    act(() => root.render(<TitleScreen />))
  })

  afterEach(() => {
    act(() => root.unmount())
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
    container.remove()
    actions.resetGame()
    gameStore.setState({ saveSlots: {} })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('открывает актуальную сцену из меню разработчика', () => {
    const openScene = vi.fn()
    act(() => root.render(<TitleScreen onDeveloperScene={openScene} />))
    act(() => button('Выбор сцены для разработчика')?.click())
    const scenePicker = container.querySelector<HTMLSelectElement>('#developer-scene')!
    expect(scenePicker.form?.hidden).toBe(false)
    expect([...scenePicker.options].map((option) => option.text)).not.toContain('Анкета стажёра')
    const scene = [...scenePicker.options].find((option) => option.text === 'Страница встречи')
    expect(scene).toBeDefined()
    act(() => {
      scenePicker.value = scene!.value
      scenePicker.dispatchEvent(new Event('change', { bubbles: true }))
    })
    act(() => button('Открыть сцену')?.click())
    expect(openScene).toHaveBeenCalledWith({ kind: 'morning', beat: 'companyPage', afterSchool: true })
  })

  it('показывает Продолжить только при наличии слотов и открывает самый свежий', () => {
    expect(button('Продолжить')).toBeUndefined()
    const date = vi.spyOn(Date, 'now').mockReturnValue(1000)
    act(() => {
      enterExplore(actions)
      actions.movePlayer(40)
      actions.interact()
      actions.saveGameSlot('slot_1')
      date.mockReturnValue(2000)
      actions.movePlayer(78)
      actions.interact()
      actions.saveGameSlot('slot_3')
      actions.resetGame()
    })

    expect(button('Продолжить')).toBeDefined()
    act(() => button('Продолжить')!.click())
    expect(gameStore.getState()).toMatchObject({
      mode: 'explore', roomId: 'bedroom', playerX: 12, activeSaveSlot: 'slot_3',
    })
  })

  it('запускает новую игру, сбрасывает временное состояние и сохраняет старые слоты', () => {
    act(() => {
      enterExplore(actions)
      actions.movePlayer(40)
      actions.interact()
      actions.returnToTitle()
    })
    act(() => button('Новая игра')!.click())

    const state = gameStore.getState()
    expect(state).toMatchObject({
      mode: 'vn_dialog', dialogNodeId: 'dinner-1', roomId: 'dinner', playerX: 50,
      isPaused: false, activeSaveSlot: null,
    })
    expect(state.saveSlots.slot_1?.progress).toMatchObject({ roomId: 'hallway', playerX: 12 })
  })

  it('показывает три слота, пропускает пустые при навигации и загружает выбранный', () => {
    act(() => {
      enterExplore(actions)
      actions.movePlayer(40)
      actions.interact()
      actions.saveGameSlot('slot_2')
      actions.resetGame()
    })
    const load = button('Загрузить игру')!
    act(() => load.click())
    const slots = container.querySelectorAll<HTMLButtonElement>('ul li > button:first-child')
    expect(slots).toHaveLength(3)
    expect(container.querySelector('button[aria-label="Удалить слот 2"]')).not.toBeNull()
    expect(slots[0]!.textContent).toContain('Пустой слот')
    expect(slots[0]!.disabled).toBe(true)
    expect(slots[1]!.textContent).toContain('Комната 2 — Коридор')
    expect(slots[1]!.querySelector('time')?.dateTime).toBeTruthy()
    expect(slots[2]!.disabled).toBe(true)
    load.focus()
    act(() => { load.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
    expect(document.activeElement).toBe(slots[1])
    act(() => slots[1]!.click())
    expect(gameStore.getState()).toMatchObject({ mode: 'explore', roomId: 'hallway', activeSaveSlot: 'slot_2' })
  })

  it('переключает звук из меню', () => {
    const muted = gameStore.getState().audioSettings.muted
    act(() => button('Настройки')!.click())
    expect(container.querySelector('dialog')).not.toBeNull()
    act(() => button(muted ? 'Включить звук' : 'Выключить звук')!.click())
    expect(gameStore.getState().audioSettings.muted).toBe(!muted)
    expect(button(muted ? 'Выключить звук' : 'Включить звук')!.getAttribute('aria-pressed')).toBe(String(!muted))
    act(() => button('Назад')!.click())
    expect(container.querySelector('dialog')).toBeNull()
    act(() => actions.toggleMute())
  })
})

it('сохраняет слоты при перезагрузке стора и не затирает их при заполненном списке', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const store = createGameStore(() => storage)
  const actions = store.getState()
  enterExplore(actions)
  actions.saveGameSlot('slot_1')
  actions.saveGameSlot('slot_2')
  actions.saveGameSlot('slot_3')
  const slots = store.getState().saveSlots
  actions.startNewGame()
  actions.returnToTitle()
  const restored = createGameStore(() => storage).getState()
  expect(restored.mode).toBe('title')
  expect(restored.saveSlots).toEqual(slots)
})
