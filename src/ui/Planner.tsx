import { useMemo, useState } from 'react'
import { PnlPanel } from './PnlPanel'
import { aircraftTypes, airportByIata, costConfig, demandConfig } from '../engine/data'
import { baseDemand } from '../engine/demand'
import { referenceFare, routePnl } from '../engine/routePnl'
import { dec1, eur, eurShort, num } from './format'

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const [MIN_PRICE_FACTOR, MAX_PRICE_FACTOR] = costConfig.pricing.priceFactorRange

interface Props {
  originIata: string
  destIata: string
}

/** Routenplaner: Was würde diese Strecke mit diesem Flugzeug, dieser Frequenz und diesem Preis bringen? */
export function Planner({ originIata, destIata }: Props) {
  const [month, setMonth] = useState(6)
  const [aircraftId, setAircraftId] = useState('A20N')
  const [rotations, setRotations] = useState(7)
  const [priceFactor, setPriceFactor] = useState(1)

  const origin = airportByIata.get(originIata)!
  const destination = airportByIata.get(destIata)!
  const aircraft = aircraftTypes.find((t) => t.id === aircraftId)!

  const demand = useMemo(() => baseDemand(origin, destination, month, demandConfig), [origin, destination, month])
  const refFare = referenceFare(demand.distanceKm, costConfig)
  const price = refFare * priceFactor

  const pnl = useMemo(
    () => routePnl({ origin, destination, aircraft, month, rotationsPerWeek: rotations, price }, demandConfig, costConfig),
    [origin, destination, aircraft, month, rotations, price],
  )
  const comparison = useMemo(
    () =>
      aircraftTypes.map((t) => ({
        type: t,
        pnl: routePnl({ origin, destination, aircraft: t, month, rotationsPerWeek: rotations, price }, demandConfig, costConfig),
      })),
    [origin, destination, month, rotations, price],
  )
  const yearly = useMemo(
    () => MONTHS.map((_, m) => baseDemand(origin, destination, m, demandConfig).paxPerDay),
    [origin, destination],
  )
  const maxMonth = Math.max(...yearly, 1)

  return (
    <>
      <label>
        Monat
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          {MONTHS.map((m, i) => (
            <option key={m} value={i}>{m}</option>
          ))}
        </select>
      </label>

      <dl className="stats">
        <div>
          <dt>Distanz</dt>
          <dd>{num.format(demand.distanceKm)} km</dd>
        </div>
        <div>
          <dt>Marktnachfrage</dt>
          <dd>{num.format(demand.paxPerDay)} Pax/Tag</dd>
        </div>
        <div>
          <dt>Saisonfaktor</dt>
          <dd>{dec1.format(demand.seasonFactor)}</dd>
        </div>
        <div>
          <dt>Länderfaktor</dt>
          <dd>{dec1.format(demand.pairFactor)}</dd>
        </div>
      </dl>
      <p className="hint">Gesamtmarkt beider Richtungen beim Referenzpreis, vor Konkurrenz.</p>

      <h2>Flugplan und Preis</h2>
      <label>
        Flugzeug
        <select value={aircraftId} onChange={(e) => setAircraftId(e.target.value)}>
          {aircraftTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.seats} Sitze)
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="slider-label">
          Umläufe pro Woche (hin und zurück) <b>{rotations}</b>
        </span>
        <input type="range" min={1} max={28} step={1} value={rotations} onChange={(e) => setRotations(Number(e.target.value))} />
      </label>
      <label>
        <span className="slider-label">
          Ticketpreis <b>{eur.format(price)}</b>
        </span>
        <input
          type="range"
          min={MIN_PRICE_FACTOR}
          max={MAX_PRICE_FACTOR}
          step={0.05}
          value={priceFactor}
          onChange={(e) => setPriceFactor(Number(e.target.value))}
        />
        <span className="hint">
          Referenzpreis {eur.format(refFare)} (Faktor {dec1.format(priceFactor)}). Höhere Preise senken die Nachfrage.
        </span>
      </label>

      <h2>Ergebnis pro Woche</h2>
      <PnlPanel pnl={pnl} />

      <h2>Flugzeugvergleich</h2>
      <table>
        <thead>
          <tr>
            <th>Typ</th>
            <th className="num">Sitze</th>
            <th className="num">Flugz.</th>
            <th className="num">CASK</th>
            <th className="num">Gewinn/Woche</th>
          </tr>
        </thead>
        <tbody>
          {comparison.map(({ type: t, pnl: p }) => (
            <tr
              key={t.id}
              className={`${p.operable ? 'pick' : 'disabled'} ${t.id === aircraftId ? 'selected' : ''}`}
              onClick={() => p.operable && setAircraftId(t.id)}
              title={p.operable ? 'Auswählen' : p.reason}
            >
              <td>{t.name}</td>
              <td className="num">{t.seats}</td>
              <td className="num">{p.operable ? p.aircraftNeeded : '–'}</td>
              <td className="num">{p.operable ? `${dec1.format(p.caskCent)} ct` : '–'}</td>
              <td className={`num ${p.operable && p.profit < 0 ? 'neg' : ''}`}>{p.operable ? eurShort(p.profit) : 'nicht fliegbar'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Gleiche Umläufe pro Woche und gleicher Ticketpreis für alle Typen. Im Planer werden die Flugzeuge geschätzt und mit ihren Fixkosten belastet.</p>

      <h2>Marktnachfrage im Jahresverlauf</h2>
      <div className="season-chart" role="img" aria-label="Nachfrage pro Monat">
        {yearly.map((v, i) => (
          <button
            key={i}
            className={i === month ? 'bar active' : 'bar'}
            style={{ height: `${(v / maxMonth) * 100}%` }}
            title={`${MONTHS[i]}: ${num.format(v)} Pax/Tag`}
            onClick={() => setMonth(i)}
          />
        ))}
      </div>
      <div className="season-axis">
        {MONTHS.map((m) => (
          <span key={m}>{m[0]}</span>
        ))}
      </div>
    </>
  )
}
