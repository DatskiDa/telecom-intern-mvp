// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { eventBus } from '../src/engine/eventBus'
import { VNDialogBox } from '../src/components/VNDialogBox'
import { gameStore } from '../src/store/gameStore'

it('продвигает обычные реплики по клавише и останавливает автопрокрутку на выборе', () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { startNewGame, stepDialog, resetGame } = gameStore.getState()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    startNewGame()
    act(() => root.render(<VNDialogBox />))
    const textArea = container.querySelector<HTMLElement>('.vn-dialog__text')!
    const continueButton = container.querySelector('.vn-dialog__next')
    expect(continueButton).not.toBeNull()
    expect(textArea.contains(continueButton)).toBe(false)

    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', cancelable: true })) })
    expect(gameStore.getState().dialogNodeId).toBe('dinner-2')
    expect(container.querySelector('.vn-dialog__next')).toBe(continueButton)

    act(() => {
      for (let index = 2; index < 12; index++) stepDialog()
    })
    expect(gameStore.getState().dialogNodeId).toBe('dinner-12')

    const answers = container.querySelectorAll<HTMLButtonElement>('[role="group"] button')
    expect(answers).toHaveLength(2)
    act(() => answers[0]!.click())
    expect(gameStore.getState().dialogNodeId).toBe('dinner-13')
  } finally {
    act(() => root.unmount())
    container.remove()
    resetGame()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it('plays the typing cue only during the visible reveal and stops on pause or line change', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { startNewGame, stepDialog, resetGame, togglePause } = gameStore.getState()
  const container = document.createElement('div')
  const root = createRoot(container)
  const start = vi.fn()
  const stop = vi.fn()
  const unsubscribeStart = eventBus.on('DIALOG_REVEAL_STARTED', start)
  const unsubscribeStop = eventBus.on('DIALOG_REVEAL_STOPPED', stop)

  function animation(type: 'animationstart' | 'animationend') {
    act(() => {
      const letters = container.querySelectorAll<HTMLElement>('.vn-dialog__letter')
      const letter = type === 'animationstart' ? letters[0] : letters[letters.length - 1]
      letter!.dispatchEvent(new Event(type, { bubbles: true }))
    })
  }

  try {
    startNewGame()
    act(() => root.render(<VNDialogBox />))
    const letters = container.querySelectorAll<HTMLElement>('.vn-dialog__letter')
    expect(letters[0]?.style.animationDelay).toBe('0ms')
    expect(letters[1]?.style.animationDelay).toBe('20ms')
    expect(start).not.toHaveBeenCalled()
    animation('animationstart')
    expect(start).toHaveBeenCalledTimes(1)
    act(() => togglePause())
    expect(stop).toHaveBeenCalledTimes(1)
    act(() => togglePause())
    expect(start).toHaveBeenCalledTimes(2)
    animation('animationend')
    expect(stop).toHaveBeenCalledTimes(2)
    act(() => stepDialog())
    animation('animationstart')
    act(() => stepDialog())
    expect(stop).toHaveBeenCalledTimes(3)
  } finally {
    act(() => root.unmount())
    unsubscribeStart()
    unsubscribeStop()
    resetGame()
    vi.unstubAllGlobals()
  }
})
