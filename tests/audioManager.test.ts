import { describe, expect, it, vi } from 'vitest'
import { createAudioManager, defaultAudioSettings } from '../src/engine/audioManager'
import { eventBus } from '../src/engine/eventBus'
import { createGameStore } from '../src/store/gameStore'

class TestAudio extends EventTarget {
  currentTime = 0
  loop = false
  muted = false
  paused = true
  volume = 1

  readonly play = vi.fn(async () => { this.paused = false })
  readonly pause = vi.fn(() => { this.paused = true })
}

function setup(files: unknown, unavailable: string[] = []) {
  const elements: { url: string; audio: TestAudio }[] = []
  const fetchManifest = vi.fn(async () => Response.json(files))
  const createAudio = (url: string) => {
    const audio = new TestAudio()
    if (unavailable.some((file) => url.endsWith(`/${file}`))) {
      audio.play.mockRejectedValue(new DOMException('Missing asset', 'NotSupportedError'))
    }
    elements.push({ url, audio })
    return audio as unknown as HTMLAudioElement
  }
  const manager = createAudioManager({ fetchManifest, createAudio })
  const target = new EventTarget()
  const init = () => manager.init(target)
  const gesture = () => { target.dispatchEvent(new Event('pointerdown')) }

  return { manager, elements, fetchManifest, init, gesture, target }
}

describe('audioManager', () => {
  it('кэширует манифест, зацикливает музыку и продолжает её при смене комнаты', async () => {
    const { manager, elements, fetchManifest, init, gesture } = setup(['one.mp3', 'two.ogg'])
    const dispose = init()
    try {
      await manager.loadMusicManifest()
      await manager.loadMusicManifest()
      expect(fetchManifest).toHaveBeenCalledTimes(1)
      expect(elements).toHaveLength(0)
      gesture()
      await vi.waitFor(() => expect(manager.getCurrentTrack()).toEqual({ index: 0, filename: 'one.mp3' }))

      const music = elements[0]!.audio
      expect(music.loop).toBe(true)
      expect(music.volume).toBe(0.45)
      music.currentTime = 12
      eventBus.emit('ROOM_CHANGED', { previousRoomId: 'dinner', roomId: 'hallway', playerX: 12 })
      expect(elements).toHaveLength(1)
      await manager.playTrackByName('one.mp3')
      expect(music.play).toHaveBeenCalledTimes(1)
      expect(music.pause).not.toHaveBeenCalled()
      expect(music.currentTime).toBe(12)
    } finally {
      dispose()
    }
  })

  it('переключает музыку по кругу, сбрасывает предыдущую позицию и умеет остановить трек', async () => {
    const { manager, elements } = setup(['one.mp3', 'two.ogg'])
    await manager.playTrackByIndex(0)
    const first = elements[0]!.audio
    first.currentTime = 20

    await manager.nextTrack()
    expect(first.paused).toBe(true)
    expect(first.currentTime).toBe(0)
    expect(manager.getCurrentTrack()).toEqual({ index: 1, filename: 'two.ogg' })
    expect(elements[1]!.audio.loop).toBe(true)

    await manager.nextTrack()
    expect(manager.getCurrentTrack()?.filename).toBe('one.mp3')
    manager.stopMusic()
    expect(manager.getCurrentTrack()).toBeNull()
    expect(elements[2]!.audio.paused).toBe(true)
  })

  it('учитывает mute и громкость и воспроизводит синтезированный звук печати', async () => {
    const playSfx = vi.fn()
    const elements: { url: string; audio: TestAudio }[] = []
    const fetchManifest = vi.fn(async () => Response.json(['one.mp3']))
    const createAudio = (url: string) => {
      const audio = new TestAudio()
      elements.push({ url, audio })
      return audio as unknown as HTMLAudioElement
    }
    const manager = createAudioManager({
      fetchManifest,
      createAudio,
      synth: {
        playSfx,
        startAmbient: vi.fn(() => null),
        startMusic: vi.fn(() => null),
      },
    })
    const target = new EventTarget()
    const dispose = manager.init(target)
    try {
      manager.applySettings({ ...defaultAudioSettings, muted: true })
      await manager.loadMusicManifest()
      target.dispatchEvent(new Event('pointerdown'))
      await vi.waitFor(() => expect(manager.getCurrentTrack()?.filename).toBe('one.mp3'))
      const music = elements[0]!.audio
      expect(music.muted).toBe(true)
      expect(music.paused).toBe(false)
      eventBus.emit('DIALOG_REVEAL_STARTED', undefined)
      expect(playSfx).not.toHaveBeenCalled()

      manager.applySettings({ ...defaultAudioSettings, musicVolume: 0.2, sfxVolume: 0.3 })
      expect(music.muted).toBe(false)
      expect(music.volume).toBe(0.2)
      eventBus.emit('DIALOG_REVEAL_STARTED', undefined)
      expect(playSfx).toHaveBeenCalledWith('dialog_blip', 0.3)
    } finally {
      dispose()
    }
    eventBus.emit('DIALOG_REVEAL_STARTED', undefined)
    expect(playSfx).toHaveBeenCalledTimes(1)
  })

  it('игнорирует пустой манифест и пропускает отсутствующие файлы при первом запуске', async () => {
    const empty = setup([])
    const disposeEmpty = empty.init()
    try {
      await empty.manager.loadMusicManifest()
      empty.gesture()
      await empty.manager.nextTrack()
      expect(empty.elements).toHaveLength(0)
      expect(empty.manager.getCurrentTrack()).toBeNull()
    } finally {
      disposeEmpty()
    }

    const missing = setup(['missing.mp3', 'available.wav'], ['missing.mp3'])
    const dispose = missing.init()
    try {
      await missing.manager.loadMusicManifest()
      missing.gesture()
      await vi.waitFor(() => expect(missing.manager.getCurrentTrack()?.filename).toBe('available.wav'))
      await missing.manager.playTrackByIndex(0)
      expect(missing.manager.getCurrentTrack()).toBeNull()
    } finally {
      dispose()
    }
  })

  it('повторяет запуск на следующем пользовательском действии после NotAllowedError', async () => {
    const factory = vi.fn(() => {
      const audio = new TestAudio()
      return audio as unknown as HTMLAudioElement
    })
    factory.mockImplementationOnce(() => {
      const audio = new TestAudio()
      audio.play.mockRejectedValue(new DOMException('Autoplay blocked', 'NotAllowedError'))
      return audio as unknown as HTMLAudioElement
    })
    const manager = createAudioManager({ fetchManifest: async () => Response.json(['one.mp3']), createAudio: factory })
    const target = new EventTarget()
    const dispose = manager.init(target)
    try {
      await manager.loadMusicManifest()
      target.dispatchEvent(new Event('pointerdown'))
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      expect(manager.getCurrentTrack()).toBeNull()
      target.dispatchEvent(new Event('keydown'))
      await vi.waitFor(() => expect(manager.getCurrentTrack()?.filename).toBe('one.mp3'))
    } finally {
      dispose()
    }
  })

  it('восстанавливает громкость и mute из сохранения', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
      removeItem: (key: string) => { data.delete(key) },
    }

    const store = createGameStore(() => storage)
    store.getState().toggleMute()
    store.getState().setMusicVolume(0.25)
    store.getState().setSfxVolume(2)
    store.getState().resetGame()
    expect(createGameStore(() => storage).getState().audioSettings).toEqual({
      muted: true, musicVolume: 0.25, sfxVolume: 1, currentTrackIndex: 0,
    })
  })

  it('переключает амбиент, настроение музыки и проигрывает синтезированные SFX через eventBus', async () => {
    const ambientStop = vi.fn()
    const ambientSetGain = vi.fn()
    const musicStop = vi.fn()
    const musicSetGain = vi.fn()
    const synth = {
      playSfx: vi.fn(),
      startAmbient: vi.fn((scene) => ({ scene, setGain: ambientSetGain, stop: ambientStop })),
      startMusic: vi.fn((mood) => ({ mood, setGain: musicSetGain, stop: musicStop })),
    }
    const manager = createAudioManager({
      fetchManifest: async () => Response.json([]),
      createAudio: () => new TestAudio() as unknown as HTMLAudioElement,
      synth,
    })
    const target = new EventTarget()
    const dispose = manager.init(target)
    try {
      await manager.loadMusicManifest()
      eventBus.emit('AMBIENT_CHANGED', { scene: 'street' })
      eventBus.emit('MUSIC_MOOD_CHANGED', { mood: 'home' })
      expect(synth.startAmbient).not.toHaveBeenCalled()

      target.dispatchEvent(new Event('pointerdown'))
      await vi.waitFor(() => expect(synth.startMusic).toHaveBeenCalledWith('home', 0.45, false))
      expect(synth.startAmbient).toHaveBeenCalledWith('street', 0.45, false)

      eventBus.emit('AMBIENT_CHANGED', { scene: 'car' })
      expect(ambientStop).toHaveBeenCalledTimes(1)
      expect(synth.startAmbient).toHaveBeenLastCalledWith('car', 0.45, false)

      eventBus.emit('SFX_PLAY', { name: 'phone_shutter' })
      expect(synth.playSfx).toHaveBeenCalledWith('phone_shutter', 0.7)

      manager.applySettings({ ...defaultAudioSettings, musicVolume: 0.2, muted: true })
      expect(ambientSetGain).toHaveBeenCalledWith(0.2, true)
      expect(musicSetGain).toHaveBeenCalledWith(0.2, true)

      eventBus.emit('SFX_PLAY', { name: 'ui_click' })
      expect(synth.playSfx).toHaveBeenCalledTimes(1)
    } finally {
      dispose()
    }
    expect(musicStop).toHaveBeenCalled()
  })

  it('плавно меняет громкость при включённом fadeMs', async () => {
    vi.useFakeTimers()
    try {
      const elements: TestAudio[] = []
      const manager = createAudioManager({
        fetchManifest: async () => Response.json(['one.mp3']),
        createAudio: () => {
          const audio = new TestAudio()
          elements.push(audio)
          return audio as unknown as HTMLAudioElement
        },
        fadeMs: 120,
      })
      await manager.playTrackByIndex(0)
      const audio = elements[0]!
      expect(audio.volume).toBe(0)
      vi.advanceTimersByTime(150)
      expect(audio.volume).toBe(0.45)

      manager.stopMusic()
      expect(audio.paused).toBe(false)
      vi.advanceTimersByTime(150)
      expect(audio.paused).toBe(true)
      expect(audio.volume).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

it('applies temporary gain to active and newly started file tracks without changing settings', async () => {
  const { manager, elements } = setup(['one.mp3', 'two.ogg'])
  const old = Symbol()
  const current = Symbol()
  await manager.playTrackByIndex(0)
  manager.setTemporaryMusicGain(old, .5)
  expect(elements[0]!.audio.volume).toBeCloseTo(.225)
  manager.setTemporaryMusicGain(current, .25)
  await manager.nextTrack()
  manager.releaseTemporaryMusicGain(old)
  expect(elements[1]!.audio.volume).toBeCloseTo(.1125)
  manager.releaseTemporaryMusicGain(current)
  expect(elements[1]!.audio.volume).toBeCloseTo(.45)
})

it('restores synth music gain for the title and respects manual stop', async () => {
  const setGain = vi.fn()
  const synth = {
    playSfx: vi.fn(),
    startAmbient: vi.fn(() => null),
    startMusic: vi.fn((mood) => ({ mood, setGain, stop: vi.fn() })),
  }
  const manager = createAudioManager({ fetchManifest: async () => Response.json([]), synth })
  const target = new EventTarget()
  const dispose = manager.init(target)
  try {
    await manager.loadMusicManifest()
    manager.setMusicMood('home')
    target.dispatchEvent(new Event('pointerdown'))
    await vi.waitFor(() => expect(synth.startMusic).toHaveBeenCalledWith('home', .45, false))
    const owner = Symbol()
    manager.setTemporaryMusicGain(owner, 0)
    expect(setGain).toHaveBeenLastCalledWith(0, false, 0)
    manager.setMusicMood('title')
    expect(synth.startMusic).toHaveBeenLastCalledWith('title', 0, false)
    manager.releaseTemporaryMusicGain(owner)
    expect(setGain).toHaveBeenLastCalledWith(.45, false, .2)
    manager.stopMusic()
    manager.setMusicMood('home')
    manager.setTemporaryMusicGain(owner, .5)
    manager.releaseTemporaryMusicGain(owner)
    expect(synth.startMusic).toHaveBeenCalledTimes(2)
  } finally {
    dispose()
  }
})
