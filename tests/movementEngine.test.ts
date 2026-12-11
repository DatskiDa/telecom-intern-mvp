import { describe, expect, it } from 'vitest'
import { rooms } from '../src/data/rooms'
import { findActiveTrigger, movePlayerInRoom, movePlayerX } from '../src/engine/movementEngine'
import { createGameStore, selectActiveTrigger } from '../src/store/gameStore'

describe('перемещение и взаимодействия', () => {
  it('двигается по X и ограничивает координату обеими стенами', () => {
    const { bounds } = rooms.dinner
    expect(movePlayerX(50, -4, bounds)).toBe(46)
    expect(movePlayerX(50, 4, bounds)).toBe(54)
    expect(movePlayerX(50, -100, bounds)).toBe(8)
    expect(movePlayerX(50, 100, bounds)).toBe(92)
    expect(movePlayerX(50, NaN, bounds)).toBe(50)
  })

  it('блокирует проход сквозь стол и позволяет обойти его сзади', () => {
    const room = rooms.dinner
    expect(movePlayerInRoom(room, 60, 0, 0, 52)).toEqual({ playerX: 60, playerY: 1.5 })
    expect(movePlayerInRoom(room, 40, 0, 0, 6)).toEqual({ playerX: 40, playerY: 1.5 })
    expect(movePlayerInRoom(room, 36, 0, 6, 0)).toEqual({ playerX: 42, playerY: 0 })
    expect(movePlayerInRoom(room, 80, 25, -60, 0)).toEqual({ playerX: 72, playerY: 25 })
    expect(movePlayerInRoom(room, 80, 0, 0, 52)).toEqual({ playerX: 80, playerY: 52 })
    expect(movePlayerInRoom(room, 80, 52, -60, 0)).toEqual({ playerX: 29, playerY: 52 })
    expect(movePlayerInRoom(room, 31, 52, 0, -52)).toEqual({ playerX: 31, playerY: 37 })
    expect(movePlayerInRoom(room, 31, 37, -3, 0)).toEqual({ playerX: 28, playerY: 37 })
    expect(movePlayerInRoom(room, 28, 37, 0, -37)).toEqual({ playerX: 28, playerY: 24 })
    expect(movePlayerInRoom(room, 28, 24, -3, 0)).toEqual({ playerX: 25, playerY: 24 })
    expect(movePlayerInRoom(room, 25, 24, 0, -24)).toEqual({ playerX: 25, playerY: 0 })
    expect(movePlayerInRoom(room, 26, 0, 0, 52)).toEqual({ playerX: 26, playerY: 43 })
    expect(movePlayerInRoom(room, 50, 52, 0, -52)).toEqual({ playerX: 50, playerY: 49 })
    expect(movePlayerInRoom(room, 66, 52, 0, -15)).toEqual({ playerX: 66, playerY: 51 })
    expect(movePlayerInRoom(room, 79, 45, -20)).toEqual({ playerX: 68.5, playerY: 45 })
    expect(movePlayerInRoom(room, 76, 52, -18)).toEqual({ playerX: 58, playerY: 52 })
    expect(movePlayerInRoom(room, 50, 10)).toEqual({ playerX: 56.5, playerY: 1.5 })
    expect(movePlayerInRoom(room, 60, 0, -20)).toEqual({ playerX: 56.5, playerY: 0 })
    expect(movePlayerInRoom(room, 40, 0, 25)).toEqual({ playerX: 43.5, playerY: 0 })
    expect(movePlayerInRoom(room, 23, 14, 15)).toEqual({ playerX: 27, playerY: 14 })
    expect(movePlayerInRoom(room, 23, 30, 15)).toEqual({ playerX: 29, playerY: 30 })
    expect(movePlayerInRoom(room, 30, 45, 15)).toEqual({ playerX: 31.5, playerY: 45 })
  })

  it('оставляет проходы у мебели и восстанавливает позицию вне пересекающихся препятствий', () => {
    expect(movePlayerInRoom(rooms.dinner, 21, 0, 0, 100)).toEqual({ playerX: 21, playerY: 28 })
    expect(movePlayerInRoom(rooms.dinner, 20, 20, -20)).toEqual({ playerX: 19.5, playerY: 20 })
    expect(movePlayerInRoom(rooms.hallway, 50, 0, 0, 100)).toEqual({ playerX: 50, playerY: 13.5 })
    expect(movePlayerInRoom(rooms.bedroom, 40, 0, 0, 100)).toEqual({ playerX: 40, playerY: 26 })
    expect(movePlayerInRoom(rooms.bedroom, 58, 0, 0, 100)).toEqual({ playerX: 58, playerY: 44 })
    expect(movePlayerInRoom(rooms.bedroom, 76, 0, 0, 100)).toEqual({ playerX: 76, playerY: 17 })
    const restored = movePlayerInRoom(rooms.bedroom, 38, 35)
    expect(rooms.bedroom.floorObstacles?.some(({ minX, maxX, minY, maxY }) =>
      restored.playerX > minX && restored.playerX < maxX && restored.playerY > minY && restored.playerY < maxY)).toBe(false)
  })

  it('оставляет связный проход от точек появления до взаимодействий во всех комнатах', () => {
    const directions = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]
    const routes = [
      { room: rooms.dinner, starts: [60, 88], behindFurniture: [50, 52] },
      { room: rooms.hallway, starts: [12, 88], behindFurniture: [50, 13.5] },
      { room: rooms.bedroom, starts: [12], behindFurniture: [58, 42] },
    ]
    for (const { room, starts, behindFurniture } of routes) {
      for (const start of starts) {
        const queue = [{ playerX: start, playerY: 0 }]
        const visited = new Set([`${start},0`])
        for (const { playerX, playerY } of queue) {
          for (const [dx, dy] of directions) {
            const next = movePlayerInRoom(room, playerX, playerY, dx, dy)
            const key = `${next.playerX},${next.playerY}`
            if (visited.has(key)) continue
            visited.add(key)
            queue.push(next)
          }
        }
        expect(visited.has(behindFurniture.join(','))).toBe(true)
        for (const trigger of room.triggers) {
          expect(queue.some(({ playerX, playerY }) => findActiveTrigger(room, playerX, playerY)?.id === trigger.id)).toBe(true)
        }
      }
    }
  })

  it('находит активный триггер только внутри его радиуса, включая границу', () => {
    expect(findActiveTrigger(rooms.dinner, 36)).toBeUndefined()
    expect(findActiveTrigger(rooms.dinner, 55)).toBeUndefined()
    expect(findActiveTrigger(rooms.dinner, 50, 49)?.id).toBe('dining-curtains')
    expect(findActiveTrigger(rooms.dinner, 84.9)).toBeUndefined()
    expect(findActiveTrigger(rooms.dinner, 85)?.id).toBe('to-hallway')
    expect(findActiveTrigger(rooms.bedroom, 22)?.id).toBe('desk-lamp')
    expect(findActiveTrigger(rooms.bedroom, 36)?.id).toBe('desk-lamp')
    expect(findActiveTrigger(rooms.bedroom, 36.1)).toBeUndefined()
  })

  it('проходит между комнатами, сохраняет состояние лампы и переводит сон в утреннюю сцену', () => {
    const store = createGameStore(() => ({
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    }))
    const { startGame, stepDialog, movePlayer, interact, saveGameSlot, loadGameSlot, confirmSleep, finishFade } = store.getState()

    movePlayer(30)
    expect(store.getState().playerX).toBe(50)
    startGame()
    movePlayer(40)
    interact()
    expect(store.getState()).toMatchObject({ mode: 'vn_dialog', playerX: 50 })
    for (let index = 1; index <= 23; index++) stepDialog(index === 12 ? 'undecided' : undefined)
    expect(store.getState()).toMatchObject({ mode: 'explore', roomId: 'dinner', playerX: 60, playerY: 0 })

    movePlayer(20)
    movePlayer(0, 52)
    movePlayer(-30)
    expect(selectActiveTrigger(store.getState())?.id).toBe('dining-curtains')
    interact()
    expect(store.getState().curtainsClosed).toBe(true)
    saveGameSlot('slot_1')
    interact()
    expect(store.getState().curtainsClosed).toBe(false)
    loadGameSlot('slot_1')
    expect(store.getState().curtainsClosed).toBe(true)
    movePlayer(30)
    movePlayer(0, -52)
    movePlayer(10)
    expect(selectActiveTrigger(store.getState())?.id).toBe('to-hallway')
    expect(store.getState().roomId).toBe('dinner')
    interact()
    expect(store.getState()).toMatchObject({ roomId: 'hallway', playerX: 12 })
    interact()
    expect(store.getState()).toMatchObject({ roomId: 'dinner', playerX: 88 })
    interact()
    movePlayer(78)
    interact()
    expect(store.getState()).toMatchObject({ roomId: 'bedroom', playerX: 12 })
    interact()
    expect(store.getState()).toMatchObject({ roomId: 'hallway', playerX: 88 })
    interact()

    movePlayer(36)
    interact()
    expect(selectActiveTrigger(store.getState())).toBeUndefined()
    expect(store.getState()).toMatchObject({ deskLampOn: true, toast: null, sleepPrompt: false })

    movePlayer(-19)
    expect(selectActiveTrigger(store.getState())?.id).toBe('desk-lamp')
    interact()
    expect(store.getState().deskLampOn).toBe(false)
    saveGameSlot('slot_1')
    interact()
    expect(store.getState().deskLampOn).toBe(true)
    loadGameSlot('slot_1')
    expect(store.getState().deskLampOn).toBe(false)

    movePlayer(47)
    interact()
    expect(store.getState()).toMatchObject({ sleepPrompt: false, toast: 'Перед сном нужно выключить прикроватную лампу.' })
    store.getState().dismissToast()
    movePlayer(16)
    interact()
    expect(store.getState().bedsideLampOn).toBe(false)
    saveGameSlot('slot_1')
    interact()
    expect(store.getState().bedsideLampOn).toBe(true)
    loadGameSlot('slot_1')
    expect(store.getState().bedsideLampOn).toBe(false)
    movePlayer(-16)
    interact()
    expect(store.getState()).toMatchObject({ sleepPrompt: true })
    confirmSleep()
    expect(store.getState().mode).toBe('fade_out')
    finishFade()
    expect(store.getState()).toMatchObject({ mode: 'chapter_end', dialogNodeId: null, checkpoint: 'prologue_01_done' })
  })
})
