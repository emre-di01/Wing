import { parseGame, serializeGame } from '../engine/game/save'
import type { GameState } from '../engine/game/types'

const KEY = 'wing-save-v1'

export type LoadResult = { status: 'none' } | { status: 'ok'; state: GameState } | { status: 'broken'; error: string }

/** Liest den Spielstand aus dem Browser. Fehler (kein Speicher, kaputte Daten) werden gemeldet, nie geworfen. */
export function loadSavedGame(): LoadResult {
  let text: string | null
  try {
    text = localStorage.getItem(KEY)
  } catch {
    return { status: 'none' }
  }
  if (text === null) return { status: 'none' }
  const parsed = parseGame(text)
  return parsed.ok ? { status: 'ok', state: parsed.state } : { status: 'broken', error: parsed.error }
}

/** Gibt false zurück, wenn der Browser das Speichern verweigert (z. B. privater Modus oder voll). */
export function saveGame(state: GameState): boolean {
  try {
    localStorage.setItem(KEY, serializeGame(state))
    return true
  } catch {
    return false
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nichts zu löschen
  }
}
