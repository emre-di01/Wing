import { useState } from 'react'
import { aircraftTypes, airportByIata } from '../engine/data'
import { acquireAircraft, baseMonthlyCost, baseOpeningCost, openBase, removeAircraft, repayDebt } from '../engine/game/actions'
import { weekDate } from '../engine/game/calendar'
import { defaultContext } from '../engine/game/context'
import { aircraftHoursPerWeek, bookValue, leaseDeposit, maxAircraftHoursPerWeek, purchasePrice } from '../engine/game/fleet'
import { simulateWeek } from '../engine/game/simulate'
import type { GameState, Result } from '../engine/game/types'
import { aircraftFixedCostPerWeek } from '../engine/costs'
import { costConfig } from '../engine/data'
import { ReportTab } from './ReportTab'
import { RoutesTab } from './RoutesTab'
import { dateLabel, dec1, eur, eurShort, pct } from './format'

type SubTab = 'flotte' | 'strecken' | 'bericht' | 'basen'
const fleetRules = defaultContext.game.fleet

const SUB_TABS: [SubTab, string][] = [
  ['strecken', 'Strecken'],
  ['flotte', 'Flotte'],
  ['bericht', 'Bericht'],
  ['basen', 'Basen'],
]

export interface GameProps {
  game: GameState
  /** Wendet das Ergebnis einer Aktion an: neuer Zustand oder Fehlermeldung. */
  run: (result: Result) => void
  originIata: string
  destIata: string
}

interface Props extends GameProps {
  onNewGame: () => void
}

export function GamePanel({ game, run, originIata, destIata, onNewGame }: Props) {
  const [tab, setTab] = useState<SubTab>('strecken')
  const last = game.lastReport

  return (
    <>
      <div className="gamehead">
        <div>
          <b>Woche {game.week + 1}</b>
          <span>{dateLabel(weekDate(game.startDate, game.week))}</span>
        </div>
        <div className={game.cash < 0 ? 'neg' : ''}>
          <b>{eurShort(game.cash)}</b>
          <span>Kasse</span>
        </div>
        <div className={last && last.operatingResult < 0 ? 'neg' : 'pos'}>
          <b>{last ? eurShort(last.operatingResult) : '–'}</b>
          <span>Letzte Woche</span>
        </div>
      </div>
      {game.debt > 0 && <p className="hint">Notkredite offen: {eurShort(game.debt)}</p>}

      {game.gameOver ? (
        <p className="warn">
          Zahlungsunfähig: Das Spiel ist nach {game.week} Wochen zu Ende. Im Bericht siehst du die letzte Woche.
        </p>
      ) : (
        <button className="primary" onClick={() => run(simulateWeek(game))}>
          Nächste Woche ▶
        </button>
      )}

      <div className="tabs sub" role="tablist">
        {SUB_TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'strecken' && <RoutesTab game={game} run={run} originIata={originIata} destIata={destIata} />}
      {tab === 'flotte' && <FleetTab game={game} run={run} />}
      {tab === 'bericht' && <ReportTab game={game} />}
      {tab === 'basen' && <BasesTab game={game} run={run} originIata={originIata} />}

      <button className="link danger" onClick={onNewGame}>
        Neues Spiel beginnen
      </button>
    </>
  )
}

function FleetTab({ game, run }: Pick<GameProps, 'game' | 'run'>) {
  const [typeId, setTypeId] = useState('E295')
  const type = aircraftTypes.find((t) => t.id === typeId)!
  const maxHours = maxAircraftHoursPerWeek(defaultContext)
  const weeklyLease = aircraftFixedCostPerWeek(type, costConfig).lease

  return (
    <>
      <h2>Deine Flotte</h2>
      {game.fleet.length === 0 ? (
        <p className="hint">Noch kein Flugzeug. Leasing ist günstig im Einstieg: Du zahlst nur eine Kaution und eine Wochenrate.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nr. Typ</th>
              <th className="num">Einsatz</th>
              <th className="num">Wert</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {game.fleet.map((a) => {
              const t = aircraftTypes.find((x) => x.id === a.typeId)!
              const hours = aircraftHoursPerWeek(game, a.id, defaultContext)
              return (
                <tr key={a.id}>
                  <td>
                    #{a.id} {t.name}
                    <small className="sub-line">{a.kind === 'owned' ? 'gekauft' : 'geleast'}</small>
                  </td>
                  <td className="num">
                    {dec1.format(hours)} / {maxHours.toFixed(0)} h
                  </td>
                  <td className="num">{a.kind === 'owned' ? eurShort(bookValue(a, game.week, defaultContext)) : 'Leasing'}</td>
                  <td className="num">
                    <button className="mini" disabled={game.gameOver} onClick={() => run(removeAircraft(game, a.id))}>
                      {a.kind === 'owned' ? 'Verkaufen' : 'Zurückgeben'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      <h2>Flugzeug beschaffen</h2>
      <label>
        Typ
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
          {aircraftTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.seats} Sitze, {t.rangeKm.toLocaleString('de-DE')} km)
            </option>
          ))}
        </select>
      </label>
      <div className="two">
        <button disabled={game.gameOver} onClick={() => run(acquireAircraft(game, typeId, 'owned'))}>
          Kaufen
          <small>{eurShort(purchasePrice(type, defaultContext))}</small>
        </button>
        <button disabled={game.gameOver} onClick={() => run(acquireAircraft(game, typeId, 'leased'))}>
          Leasen
          <small>Kaution {eurShort(leaseDeposit(type, defaultContext))}</small>
        </button>
      </div>
      <p className="hint">
        Leasing kostet {eur.format(weeklyLease)} pro Woche. Bei Rückgabe vor {fleetRules.minLeaseWeeks} Wochen verfällt die Kaution. Gekaufte Flugzeuge verlieren über {fleetRules.depreciationYears} Jahre an Wert; der Verkauf bringt den Buchwert abzüglich {pct.format(1 - fleetRules.resaleFractionOfBookValue)}.
      </p>
      {game.debt > 0 && (
        <button className="link" onClick={() => run(repayDebt(game, Math.min(game.debt, Math.max(game.cash, 0))))}>
          Notkredit zurückzahlen ({eurShort(Math.min(game.debt, Math.max(game.cash, 0)))})
        </button>
      )}
    </>
  )
}

function BasesTab({ game, run, originIata }: Pick<GameProps, 'game' | 'run' | 'originIata'>) {
  const opening = baseOpeningCost(originIata, defaultContext) ?? 0
  const has = game.bases.some((b) => b.iata === originIata)
  return (
    <>
      <h2>Deine Basen</h2>
      <table>
        <tbody>
          {game.bases.map((b) => (
            <tr key={b.iata}>
              <td>
                {airportByIata.get(b.iata)?.name} ({b.iata})
              </td>
              <td className="num">{eurShort(baseMonthlyCost(b.iata, defaultContext))} / Monat</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Strecken müssen an einer Basis beginnen oder enden. Die Kosten richten sich nach der Größe des Flughafens (Ersatzwerte, bis es Ausbaustufen gibt).</p>
      <button disabled={game.gameOver || has} onClick={() => run(openBase(game, originIata))}>
        {has ? `Basis in ${originIata} besteht schon` : `Basis in ${originIata} eröffnen`}
        {!has && <small>{eurShort(opening)} einmalig, {eurShort(baseMonthlyCost(originIata, defaultContext))} pro Monat</small>}
      </button>
      <p className="hint">Gewählt wird über „Von“ oben.</p>
    </>
  )
}
