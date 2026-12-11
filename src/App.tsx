import { isSundayStep } from './data/sundayEvening'
import { useEffect, useState } from 'react'
import { PauseMenu } from './components/PauseMenu'
import { MobileControls } from './components/MobileControls'
import { TitleScreen } from './components/TitleScreen'
import { DinnerScene } from './components/DinnerScene'
import { InternshipIntro } from './components/InternshipIntro'
import { hasMobileCallsCheckpoint } from './engine/internshipSave'
import { MorningIntro } from './components/MorningIntro'
import { PrologueFade, PrologueRoom, SleepPrompt } from './components/PrologueRooms'
import { audioManager, initAudioManager } from './engine/audioManager'
import { eventBus } from './engine/eventBus'
import { useGameControls } from './hooks/useGameControls'
import { gameStore, useGameStore } from './store/gameStore'
import { developerPhoto } from './data/developerScenes'
import type { DeveloperScene } from './data/developerScenes'
import './App.css'

export function App() {
  useGameControls()
  const [developerScene, setDeveloperScene] = useState<DeveloperScene>()
  const [resumeDay, setResumeDay] = useState(false)
  const mode = useGameStore((state) => state.mode)
  const sleepPrompt = useGameStore((state) => state.sleepPrompt)
  const isPaused = useGameStore((state) => state.isPaused)
  const isMoving = useGameStore((state) => state.isMoving)
  const roomId = useGameStore((state) => state.roomId)

  useEffect(() => {
    audioManager.applySettings(gameStore.getState().audioSettings)
    const unsubscribeSettings = gameStore.subscribe((state, previous) => {
      if (state.audioSettings !== previous.audioSettings) audioManager.applySettings(state.audioSettings)
    })
    const unsubscribeTrack = audioManager.subscribe(() => {
      const track = audioManager.getCurrentTrack()
      const { audioSettings } = gameStore.getState()
      if (track && track.index !== audioSettings.currentTrackIndex) {
        gameStore.setState({ audioSettings: { ...audioSettings, currentTrackIndex: track.index } })
      }
    })
    const onUiClick = (event: MouseEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest('button:not(:disabled):not([data-no-click-sfx])')) {
        eventBus.emit('SFX_PLAY', { name: 'ui_click' })
      }
    }
    window.addEventListener('click', onUiClick, { capture: true })
    const dispose = initAudioManager()

    return () => {
      window.removeEventListener('click', onUiClick, { capture: true })
      unsubscribeTrack()
      unsubscribeSettings()
      dispose()
    }
  }, [])

  useEffect(() => {
    if (!isMoving || isPaused) return
    eventBus.emit('SFX_PLAY', { name: 'footstep' })
    const timer = window.setInterval(() => {
      eventBus.emit('SFX_PLAY', { name: 'footstep' })
    }, 340)
    return () => window.clearInterval(timer)
  }, [isMoving, isPaused])

  useEffect(() => {
    if (mode === 'title') {
      eventBus.emit('AMBIENT_CHANGED', { scene: 'none' })
      eventBus.emit('MUSIC_MOOD_CHANGED', { mood: 'title' })
    } else if (mode === 'vn_dialog' || mode === 'explore') {
      eventBus.emit('AMBIENT_CHANGED', { scene: 'home' })
      eventBus.emit('MUSIC_MOOD_CHANGED', { mood: 'home' })
    } else if (mode === 'fade_out') {
      eventBus.emit('AMBIENT_CHANGED', { scene: 'none' })
      eventBus.emit('MUSIC_MOOD_CHANGED', { mood: 'home' })
    }
  }, [mode])

  useEffect(() => {
    if (mode === 'title') setDeveloperScene(undefined)
    if (mode !== 'chapter_end') setResumeDay(false)
  }, [mode])

  function openDeveloperScene(scene: DeveloperScene) {
    setDeveloperScene(scene)
    setResumeDay(false)
    gameStore.getState().startNewGame()
    if (scene.kind === 'dialog') {
      gameStore.setState({ mode: 'vn_dialog', roomId: scene.room, dialogNodeId: scene.node })
    } else if (scene.kind === 'room') {
      gameStore.setState({ mode: 'explore', roomId: scene.room, playerX: scene.x, playerY: 0, dialogNodeId: null })
    } else {
      gameStore.setState({ mode: 'chapter_end', checkpoint: 'prologue_01_done', dialogNodeId: null })
      if (scene.kind === 'center') gameStore.getState().startCenterVisit(scene.stage)
      if (scene.kind === 'meeting') {
        gameStore.getState().startCenterVisit('meeting')
        const { centerVisit } = gameStore.getState()
        if (centerVisit) gameStore.setState({
          centerVisit: {
            ...centerVisit,
            ...((scene.step === 'workWalkToDad' || scene.step === 'workGoHome') && scene.day === 3 ? { farewellSeen: true as const } : {}),
            meetingStep: scene.step,
            developerWorkCase: scene.workCase,
            workDay: scene.day ?? 1,
            ...(scene.step === 'sundayTitle' || isSundayStep(scene.step)
              ? { meetingAnswers: { work: 0, interest: 0, pace: 0 } }
              : {}),
          },
        })
      }
    }
  }

  const developerEnabled = import.meta.env.DEV || new URLSearchParams(window.location.search).get('dev') === '1'
  if (mode === 'title') return <TitleScreen animatedTransition onDeveloperScene={developerEnabled ? openDeveloperScene : undefined}
    onResumeInternship={hasMobileCallsCheckpoint() ? () => {
    setResumeDay(true)
    gameStore.setState({ mode: 'chapter_end', centerVisit: null })
  } : undefined} />

  const showDinner = roomId === 'dinner' && (mode === 'vn_dialog' || mode === 'explore')

  return (
    <div className="game-shell">
      {mode === 'chapter_end' ? (resumeDay ? <InternshipIntro resumeDay photo={undefined} blocked={isPaused} onFinish={() => {
        setResumeDay(false)
        gameStore.getState().returnToTitle()
      }} /> : developerScene?.kind === 'morning'
        ? <MorningIntro initialBeat={developerScene.beat} previewPhoto={developerPhoto} startAfterSchool={developerScene.afterSchool === true} />
        : <MorningIntro />) : showDinner ? <DinnerScene /> : <PrologueRoom />}
      {mode === 'fade_out' && <PrologueFade />}
      {sleepPrompt && <SleepPrompt />}
      {isPaused && <PauseMenu />}
      <MobileControls />
    </div>
  )
}
