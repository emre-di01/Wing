import { aircraftTypes, airportByIata, costConfig } from '../engine/data'
import { canOperate } from '../engine/aircraft'
import { distanceKm } from '../engine/geo'
import { referenceFare } from '../engine/routePnl'
import { assignAircraft, closeRoute, MAX_ROTATIONS_PER_WEEK, openRoute, routeId, setRoutePrice } from '../engine/game/actions'
import { defaultContext } from '../engine/game/context'
import { aircraftHoursPerWeek, maxAircraftHoursPerWeek } from '../engine/game/fleet'
import { forecastRoute } from '../engine/game/simulate'
import type { Route } from '../engine/game/types'
import type { GameProps } from './GamePanel'
import { dec1, eur, eurShort, pct } from './format'

const [MIN_FACTOR, MAX_FACTOR] = costConfig.pricing.priceFactorRange

export function RoutesTab({ game, run, originIata, destIata }: GameProps) {
  const exists = game.routes.some((r) => r.id === routeId(originIata, destIata))
  return (
    <>
      <button disabled={game.gameOver || exists} onClick={() => run(openRoute(game, originIata, destIata))}>
        {exists ? `Strecke ${originIata}–${destIata} besteht schon` : `Strecke ${originIata}–${destIata} eröffnen`}
      </button>
      <p className="hint">Gewählt wird über „Von“ und „Nach“ oben oder per Klick auf der Karte. Eine Seite muss eine eigene Basis sein.</p>

      {game.routes.length === 0 && <p className="hint">Noch keine Strecken.</p>}
      {game.routes.map((r) => (
        <RouteCard key={r.id} route={r} game={game} run={run} />
      ))}
    </>
  )
}

function RouteCard({ route, game, run }: { route: Route; game: GameProps['game']; run: GameProps['run'] }) {
  const from = airportByIata.get(route.a)!
  const to = airportByIata.get(route.b)!
  const d = distanceKm(from, to)
  const ref = referenceFare(d, costConfig)
  const forecast = forecastRoute(game, route.id)
  const last = game.lastReport?.routes.find((x) => x.routeId === route.id)
  const maxHours = maxAircraftHoursPerWeek(defaultContext)

  const candidates = game.fleet.filter((a) => {
    const t = aircraftTypes.find((x) => x.id === a.typeId)!
    return canOperate(t, from, to, d)
  })

  return (
    <div className="card">
      <div className="card-head">
        <b>
          {route.a}–{route.b}
        </b>
        <span>{Math.round(d).toLocaleString('de-DE')} km</span>
        <button className="mini danger" disabled={game.gameOver} onClick={() => run(closeRoute(game, route.id))}>
          Schließen
        </button>
      </div>

      <label>
        <span className="slider-label">
          Ticketpreis <b>{eur.format(route.price)}</b>
        </span>
        <input
          type="range"
          min={MIN_FACTOR}
          max={MAX_FACTOR}
          step={0.05}
          value={route.price / ref}
          disabled={game.gameOver}
          onChange={(e) => run(setRoutePrice(game, route.id, ref * Number(e.target.value)))}
        />
        <span className="hint">Referenzpreis {eur.format(ref)} (Faktor {dec1.format(route.price / ref)})</span>
      </label>

      {game.fleet.length === 0 && <p className="hint">Du hast noch kein Flugzeug. Beschaffe eines unter „Flotte“.</p>}
      {game.fleet.length > 0 && candidates.length === 0 && (
        <p className="hint">Keines deiner Flugzeuge kann diese Strecke fliegen (Reichweite oder Piste).</p>
      )}
      {candidates.map((a) => {
        const t = aircraftTypes.find((x) => x.id === a.typeId)!
        const rot = route.assignments.find((x) => x.aircraftId === a.id)?.rotationsPerWeek ?? 0
        const hours = aircraftHoursPerWeek(game, a.id, defaultContext)
        return (
          <div className="assign" key={a.id}>
            <span>
              #{a.id} {t.name}
              <small className="sub-line">
                {dec1.format(hours)} / {maxHours.toFixed(0)} h
              </small>
            </span>
            <input
              type="number"
              min={0}
              max={MAX_ROTATIONS_PER_WEEK}
              step={1}
              value={rot}
              disabled={game.gameOver}
              aria-label={`Umläufe pro Woche für Flugzeug ${a.id}`}
              onChange={(e) => run(assignAircraft(game, route.id, a.id, Math.round(Number(e.target.value))))}
            />
            <small>Umläufe/Woche</small>
          </div>
        )
      })}

      {forecast?.operable && (
        <dl className="mini-stats">
          <div>
            <dt>Prognose Auslastung</dt>
            <dd>{pct.format(forecast.loadFactor)}</dd>
          </div>
          <div>
            <dt>Deckungsbeitrag/Woche</dt>
            <dd className={forecast.revenue - forecast.variableCost < 0 ? 'neg' : 'pos'}>
              {eurShort(forecast.revenue - forecast.variableCost)}
            </dd>
          </div>
        </dl>
      )}
      {last && (
        <p className="hint">
          Letzte Woche: {Math.round(last.paxPerWeek).toLocaleString('de-DE')} Passagiere, {pct.format(last.loadFactor)} Auslastung, Deckungsbeitrag {eurShort(last.contribution)}.
        </p>
      )}
    </div>
  )
}
