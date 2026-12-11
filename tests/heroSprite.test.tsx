// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { homeHeroSprites } from '../src/data/heroSprites'
import { Backpack } from '../src/components/Backpack'
import { useHeroSprite } from '../src/hooks/useHeroSprite'
import type { Facing } from '../src/types/engine'

function Sprite({ facing, moving }: { facing: Facing; moving: boolean }) {
  const sprite = useHeroSprite(facing, moving)
  return <img src={sprite.src} data-mirrored={sprite.mirrored} />
}

let root: Root
let container: HTMLDivElement
let motionChanged: () => void
let motion: { matches: boolean; addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> }

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const image = () => container.querySelector('img')!
const render = (facing: Facing, moving: boolean) =>
  act(() => root.render(<Sprite facing={facing} moving={moving} />))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  motion = {
    matches: false,
    addEventListener: vi.fn((_event: string, listener: () => void) => { motionChanged = listener }),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => motion))
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('проигрывает четыре новых боковых кадра, отражает их влево и возвращается к стойке', () => {
  render('right', true)
  for (let frame = 1; frame <= 4; frame++) {
    expect(image().getAttribute('src')).toContain(`/hero/home/walk/side/0${frame}.png`)
    expect(image().dataset.mirrored).toBe('false')
    advance(140)
  }
  expect(image().getAttribute('src')).toContain('/hero/home/walk/side/01.png')

  render('left', true)
  expect(image().dataset.mirrored).toBe('true')
  advance(140)
  expect(image().getAttribute('src')).toContain('/hero/home/walk/side/02.png')
  render('left', false)
  expect(image().getAttribute('src')).toContain('/hero/home/idle/side.png')
  expect(image().dataset.mirrored).toBe('true')
  expect(vi.getTimerCount()).toBe(0)
})

it.each([
  ['down', 'front'],
  ['up', 'back'],
] as const)('проигрывает четыре кадра %s без отражения и возвращает стойку того же направления', (facing, directory) => {
  render('left', true)
  advance(280)
  render(facing, true)
  for (let frame = 1; frame <= 4; frame++) {
    expect(image().getAttribute('src')).toContain(`/hero/home/walk/${directory}/0${frame}.png`)
    expect(image().dataset.mirrored).toBe('false')
    advance(140)
  }
  expect(image().getAttribute('src')).toContain(`/hero/home/walk/${directory}/01.png`)
  render(facing, false)
  expect(image().getAttribute('src')).toBe(homeHeroSprites.idle[facing])
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['right', 'down', 'up'] as const)('останавливает анимацию %s при ограничении движений и возобновляет её при смене настройки', (facing) => {
  motion.matches = true
  render(facing, true)
  expect(image().getAttribute('src')).toBe(homeHeroSprites.walk[facing]!.frames[1])
  advance(2000)
  expect(image().getAttribute('src')).toBe(homeHeroSprites.walk[facing]!.frames[1])
  expect(vi.getTimerCount()).toBe(0)

  act(() => { motion.matches = false; motionChanged() })
  advance(140)
  expect(image().getAttribute('src')).toBe(homeHeroSprites.walk[facing]!.frames[2])
  render(facing, false)
  expect(image().getAttribute('src')).toBe(homeHeroSprites.idle[facing])
})

it('использует ракурсы отдельного рюкзака на земле и на герое', () => {
  act(() => root.render(<Backpack placement="ground" facing="down" />))
  expect(image().getAttribute('src')).toContain('/items/backpack/front.png')
  expect(container.querySelector('.hero-backpack')?.getAttribute('data-placement')).toBe('ground')
  expect(container.querySelector('.hero-backpack__straps')).toBeNull()
  act(() => root.render(<Backpack placement="ground" facing="right" />))
  expect(image().getAttribute('src')).toContain('/items/backpack/side.png')
  act(() => root.render(<Backpack placement="worn" facing="left" />))
  expect(image().getAttribute('src')).toContain('/items/backpack/side.png')
  expect(container.querySelector('.hero-backpack__straps')).toBeNull()
  act(() => root.render(<Backpack placement="worn" facing="right" />))
  expect(container.querySelector('.hero-backpack__straps')).toBeNull()
  act(() => root.render(<Backpack placement="worn" facing="down" />))
  expect(container.querySelector('.hero-backpack__straps')).not.toBeNull()
  act(() => root.render(<Backpack placement="worn" facing="up" />))
  expect(image().getAttribute('src')).toContain('/items/backpack/front.png')
  expect(container.querySelector('.hero-backpack__straps')).toBeNull()
})
