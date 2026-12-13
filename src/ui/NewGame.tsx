import { useState } from 'react'
import { airports, gameConfig } from '../engine/data'
import { baseMonthlyCost, baseOpeningCost, type NewGameOptions } from '../engine/game/actions'
import { defaultContext } from '../engine/game/context'
import type { InsolvencyMode } from '../engine/game/types'
import { dateLabel, eurShort } from './format'

const sorted = [...airports].sort((a, b) => a.name.localeCompare(b.name, 'de'))

interface Props {
  onStart: (options: NewGameOptions) => void
  /** Hinweis, z. B. dass ein gespeicherter Spielstand nicht gelesen werden konnte */
  notice?: string
  error?: string
}

export function NewGame({ onStart, notice, error }: Props) {
  const [scenario, setScenario] = useState('startup')
  const [baseIata, setBaseIata] = useState('FRA')
  const [insolvencyMode, setInsolvency] = useState<InsolvencyMode>('gameOver')
  const [freeCashMio, setFreeCashMio] = useState(50)

  const sc = gameConfig.start.scenarios[scenario]
  const cash = scenario === 'frei' ? freeCashMio * 1_000_000 : sc.cash
  const opening = baseOpeningCost(baseIata, defaultContext) ?? 0

  return (
    <>
      <h2>Neues Spiel</h2>
      {notice && <p className="warn">{notice}</p>}
      <p className="hint">Start am {dateLabel(gameConfig.start.date)}. Du führst eine Airline Woche für Woche.</p>

      <fieldset className="choices">
        <legend>Szenario</legend>
        {Object.entries(gameConfig.start.scenarios).map(([key, s]) => (
          <label key={key} className={key === scenario ? 'choice on' : 'choice'}>
            <input type="radio" name="scenario" checked={key === scenario} onChange={() => setScenario(key)} />
            <span>
              <b>{s.label}</b>
              {key !== 'frei' && <> · {eurShort(s.cash)}{s.creditLimit > 0 && <>, Kreditrahmen {eurShort(s.creditLimit)}</>}</>}
              <small>{s.description}</small>
            </span>
          </label>
        ))}
      </fieldset>

      {scenario === 'frei' && (
        <label>
          Startkapital in Mio. €
          <input type="number" min={1} max={10000} step={1} value={freeCashMio} onChange={(e) => setFreeCashMio(Number(e.target.value))} />
        </label>
      )}

      <label>
        Heimatbasis
        <select value={baseIata} onChange={(e) => setBaseIata(e.target.value)}>
          {sorted.map((a) => (
            <option key={a.iata} value={a.iata}>
              {a.name} ({a.iata})
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        Basis: {eurShort(opening)} einmalig, {eurShort(baseMonthlyCost(baseIata, defaultContext))} pro Monat. Übrig bleiben {eurShort(cash - opening)}.
      </p>

      <label>
        Bei Zahlungsunfähigkeit
        <select value={insolvencyMode} onChange={(e) => setInsolvency(e.target.value as InsolvencyMode)}>
          <option value="gameOver">Spielende (Insolvenz)</option>
          <option value="emergencyLoan">Notkredit mit Strafe</option>
        </select>
      </label>

      {error && <p className="warn">{error}</p>}
      <button className="primary" onClick={() => onStart({ scenario, baseIata, insolvencyMode, cash: scenario === 'frei' ? cash : undefined })}>
        Spiel starten
      </button>
    </>
  )
}
