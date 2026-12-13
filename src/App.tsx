import { useMemo, useState } from 'react'
import { WorldMap, type Network } from './ui/WorldMap'
import { GamePanel } from './ui/GamePanel'
import { NewGame } from './ui/NewGame'
import { Planner } from './ui/Planner'
import { clearSavedGame, loadSavedGame, saveGame } from './ui/storage'
import { airportByIata, airports } from './engine/data'
import { newGame, type NewGameOptions } from './engine/game/actions'
import type { GameState, Result } from './engine/game/types'

const sortedAirports = [...airports].sort((a, b) => a.name.localeCompare(b.name, 'de'))

type Tab = 'spiel' | 'planer'
type Message = { kind: 'ok' | 'error'; text: string }

function initialGame(): { game: GameState | null; notice?: string } {
  const saved = loadSavedGame()
  if (saved.status === 'ok') return { game: saved.state }
  if (saved.status === 'broken') return { game: null, notice: `${saved.error} Du kannst ein neues Spiel beginnen.` }
  return { game: null }
}

export default function App() {
  const [initial] = useState(initialGame)
  const [game, setGame] = useState<GameState | null>(initial.game)
  const [notice, setNotice] = useState(initial.notice)
  const [startError, setStartError] = useState<string>()
  const [message, setMessage] = useState<Message | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('spiel')
  const [originIata, setOrigin] = useState('FRA')
  const [destIata, setDest] = useState('IST')

  // Jeder neue Spielstand wird sofort gespeichert
  const commit = (next: GameState) => {
    setSaveFailed(!saveGame(next))
    setGame(next)
  }

  const origin = airportByIata.get(originIata)!
  const destination = airportByIata.get(destIata)!

  const network = useMemo<Network | undefined>(() => {
    if (!game) return undefined
    return {
      bases: game.bases.map((b) => b.iata),
      routes: game.routes
        .filter((r) => r.assignments.length > 0)
        .map((r) => [airportByIata.get(r.a)!, airportByIata.get(r.b)!] as [typeof origin, typeof origin]),
    }
  }, [game])

  const run = (result: Result) => {
    if (result.ok) {
      commit(result.state)
      setMessage(result.message ? { kind: 'ok', text: result.message } : null)
    } else {
      setMessage({ kind: 'error', text: result.error })
    }
  }

  const start = (options: NewGameOptions) => {
    const result = newGame(options)
    if (!result.ok) {
      setStartError(result.error)
      return
    }
    setStartError(undefined)
    setNotice(undefined)
    setMessage(null)
    setOrigin(options.baseIata)
    commit(result.state)
    setTab('spiel')
  }

  const startOver = () => {
    if (!window.confirm('Neues Spiel beginnen? Der aktuelle Spielstand wird gelöscht.')) return
    clearSavedGame()
    setGame(null)
    setMessage(null)
  }

  const handleAirportClick = (iata: string) => {
    if (iata !== originIata) setDest(iata)
  }

  return (
    <div className="app">
      <WorldMap airports={airports} origin={origin} destination={destination} network={network} onAirportClick={handleAirportClick} />

      <aside className="panel">
        <header>
          <h1>Wing</h1>
          <p className="sub">Airline-Simulation – Prototyp</p>
        </header>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'spiel'} className={tab === 'spiel' ? 'on' : ''} onClick={() => setTab('spiel')}>
            Spiel
          </button>
          <button role="tab" aria-selected={tab === 'planer'} className={tab === 'planer' ? 'on' : ''} onClick={() => setTab('planer')}>
            Planer
          </button>
        </div>

        {(tab === 'planer' || game) && (
          <>
            <div className="field-row">
              <label>
                Von
                <select value={originIata} onChange={(e) => setOrigin(e.target.value)}>
                  {sortedAirports.map((a) => (
                    <option key={a.iata} value={a.iata} disabled={a.iata === destIata}>
                      {a.name} ({a.iata})
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="swap"
                title="Richtung tauschen"
                onClick={() => {
                  setOrigin(destIata)
                  setDest(originIata)
                }}
              >
                ⇄
              </button>
              <label>
                Nach
                <select value={destIata} onChange={(e) => setDest(e.target.value)}>
                  {sortedAirports.map((a) => (
                    <option key={a.iata} value={a.iata} disabled={a.iata === originIata}>
                      {a.name} ({a.iata})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="hint">Tipp: Flughafen auf der Karte anklicken, um ihn als Ziel zu wählen.</p>
          </>
        )}

        {message && <p className={message.kind === 'ok' ? 'note' : 'warn'}>{message.text}</p>}
        {saveFailed && <p className="warn">Der Browser konnte den Spielstand nicht speichern.</p>}

        {tab === 'planer' && <Planner originIata={originIata} destIata={destIata} />}
        {tab === 'spiel' && !game && <NewGame onStart={start} notice={notice} error={startError} />}
        {tab === 'spiel' && game && (
          <GamePanel game={game} run={run} originIata={originIata} destIata={destIata} onNewGame={startOver} />
        )}
      </aside>
    </div>
  )
}
