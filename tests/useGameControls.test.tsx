// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eventBus } from '../src/engine/eventBus'
import { useGameControls } from '../src/hooks/useGameControls'
import { gameStore } from '../src/store/gameStore'

function Controls() {
  useGameControls()
  return null
}

function key(code: string, options: KeyboardEventInit = {}, type = 'keydown') {
  const event = new KeyboardEvent(type, { code, cancelable: true, ...options })
  act(() => { window.dispatchEvent(event) })
  return event
}

describe('useGameControls', () => {
  let root: Root
  let frames: Map<number, FrameRequestCallback>
  let frameNumber: number
  let time: number
  const actions = gameStore.getState()

  function tick(milliseconds = 50) {
    time += milliseconds
    const callbacks = [...frames.values()]
    frames.clear()
    act(() => {
      for (const callback of callbacks) callback(time)
    })
  }

  function enterExplore() {
    act(() => {
      actions.startGame()
      for (let index = 1; index <= 23; index++) actions.stepDialog(index === 12 ? 'undecided' : undefined)
    })
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    actions.resetGame()
    frames = new Map()
    frameNumber = 0
    time = 0
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.set(++frameNumber, callback)
      return frameNumber
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => { frames.delete(id) })
    root = createRoot(document.createElement('div'))
    act(() => root.render(<Controls />))
    tick()
  })

  afterEach(() => {
    act(() => root.unmount())
    expect(frames.size).toBe(0)
    actions.resetGame()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('moves along the floor depth and clamps the front and back edges', () => {
    enterExplore()
    act(() => actions.movePlayer(20))
    key('KeyW', { key: 'ц' })
    for (let frame = 0; frame < 35; frame++) tick()
    expect(gameStore.getState()).toMatchObject({ playerX: 80, playerY: 52, facing: 'up', isMoving: true })
    key('ArrowDown')
    tick()
    expect(gameStore.getState().playerY).toBe(52)
    key('KeyW', {}, 'keyup')
    for (let frame = 0; frame < 35; frame++) tick()
    expect(gameStore.getState()).toMatchObject({ playerY: 0, facing: 'down' })
  })

  it('использует физические коды, ограничивает большой кадр и блокирует движение в диалоге и на паузе', () => {
    act(() => actions.startGame())
    key('KeyA', { key: 'ф' })
    tick()
    expect(gameStore.getState().playerX).toBe(50)

    act(() => actions.resetGame())
    enterExplore()
    tick()
    expect(gameStore.getState().playerX).toBe(60)
    key('KeyA', { key: 'ф' })
    tick()
    expect(gameStore.getState()).toMatchObject({ playerX: 58.6, facing: 'left', isMoving: true })
    key('KeyA', {}, 'keyup')
    key('KeyD', { key: 'в' })
    tick(5000)
    expect(gameStore.getState()).toMatchObject({ playerX: 60, facing: 'right', isMoving: true })
    key('Escape')
    key('Escape', { repeat: true })
    tick()
    expect(gameStore.getState()).toMatchObject({ isPaused: true, isMoving: false, playerX: 60 })
    key('Escape')
    tick()
    expect(gameStore.getState()).toMatchObject({ isPaused: false, playerX: 60 })
  })

  it('погашает встречные направления и сбрасывает клавиши при потере фокуса', () => {
    enterExplore()
    key('KeyA')
    key('KeyD')
    tick()
    expect(gameStore.getState()).toMatchObject({ playerX: 60, isMoving: false })
    key('KeyA', {}, 'keyup')
    tick()
    expect(gameStore.getState().playerX).toBeCloseTo(61.4)
    act(() => { window.dispatchEvent(new Event('blur')) })
    tick()
    expect(gameStore.getState()).toMatchObject({ playerX: 61.4, isMoving: false })
    key('ArrowLeft')
    tick()
    expect(gameStore.getState().playerX).toBeCloseTo(60)
  })

  it('активирует дверь только в радиусе и публикует событие без автоповтора', () => {
    enterExplore()
    const listener = vi.fn()
    const unsubscribe = eventBus.on('ROOM_CHANGED', listener)
    try {
      key('KeyE')
      expect(listener).not.toHaveBeenCalled()
      act(() => actions.movePlayer(40))
      key('KeyE', { key: 'у' })
      expect(gameStore.getState()).toMatchObject({ roomId: 'hallway', playerX: 12 })
      expect(listener).toHaveBeenCalledExactlyOnceWith({ previousRoomId: 'dinner', roomId: 'hallway', playerX: 12 })
      key('KeyE', { repeat: true })
      expect(gameStore.getState().roomId).toBe('hallway')
    } finally {
      unsubscribe()
    }
  })

  it('закрывает управление при открытом сообщении и оставляет клавиши диалога свободными', () => {
    enterExplore()
    expect(key('Tab').defaultPrevented).toBe(false)
    expect(key('KeyI').defaultPrevented).toBe(false)

    act(() => {
      gameStore.setState({ roomId: 'bedroom', playerX: 76, playerY: 0, deskLampOn: true, bedsideLampOn: true })
    })
    key('KeyE')
    key('KeyA')
    tick()
    expect(gameStore.getState()).toMatchObject({ roomId: 'bedroom', playerX: 76, toast: expect.any(String) })
    act(() => actions.dismissToast())
    tick()
    expect(gameStore.getState().playerX).toBe(76)

    act(() => { gameStore.setState({ mode: 'fade_out', dialogNodeId: null }) })
    expect(key('Space').defaultPrevented).toBe(false)
    expect(key('Enter').defaultPrevented).toBe(false)
    key('KeyE')
    expect(gameStore.getState().mode).toBe('fade_out')
  })
})
