import type { RoutePnl } from '../engine/routePnl'

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const dec1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
const pct = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 })

const COST_LABELS: Record<string, string> = {
  fuel: 'Treibstoff',
  airportFees: 'Flughafengebühren',
  atc: 'Flugsicherung',
  crew: 'Crew',
  maintenance: 'Wartung',
  passengerService: 'Passagierservice',
  lease: 'Leasing',
  insuranceOverhead: 'Versicherung, Overhead',
}

export function PnlPanel({ pnl }: { pnl: RoutePnl }) {
  if (!pnl.operable) {
    return <p className="warn">Nicht fliegbar: {pnl.reason}.</p>
  }
  const lines = Object.entries(pnl.costs) as [keyof typeof COST_LABELS, number][]
  const maxLine = Math.max(...lines.map(([, v]) => v), 1)
  const loss = pnl.profit < 0

  return (
    <>
      <div className={loss ? 'profit loss' : 'profit'}>
        <span>{loss ? 'Verlust' : 'Gewinn'} pro Woche</span>
        <strong>{eur.format(pnl.profit)}</strong>
      </div>

      <dl className="stats">
        <div>
          <dt>Auslastung</dt>
          <dd>{pct.format(pnl.loadFactor)}</dd>
        </div>
        <div>
          <dt>Break-even-Auslastung</dt>
          <dd>{pct.format(pnl.breakEvenLoadFactor)}</dd>
        </div>
        <div>
          <dt>Ertrag je Sitzkm (RASK)</dt>
          <dd>{dec1.format(pnl.raskCent)} ct</dd>
        </div>
        <div>
          <dt>Kosten je Sitzkm (CASK)</dt>
          <dd>{dec1.format(pnl.caskCent)} ct</dd>
        </div>
      </dl>

      <table className="pnl">
        <tbody>
          <tr className="sum">
            <td>
              Erlös
              <small>
                {num.format(pnl.paxPerWeek)} Passagiere × {eur.format(pnl.price)}
              </small>
            </td>
            <td className="num">{eur.format(pnl.revenue)}</td>
          </tr>
          {lines.map(([key, value]) => (
            <tr key={key}>
              <td>
                {COST_LABELS[key]}
                <span className="bar" style={{ width: `${(value / maxLine) * 100}%` }} />
              </td>
              <td className="num">−{eur.format(value)}</td>
            </tr>
          ))}
          <tr className="sum">
            <td>Kosten gesamt</td>
            <td className="num">−{eur.format(pnl.totalCost)}</td>
          </tr>
        </tbody>
      </table>

      <p className="hint">
        {pnl.flightsPerWeek} Flüge pro Woche ({pnl.rotationsPerWeek} Umläufe hin und zurück) mit {pnl.aircraftNeeded}{' '}
        {pnl.aircraftNeeded === 1 ? 'Flugzeug' : 'Flugzeugen'}, {num.format(pnl.seatsPerWeek)} Sitze,{' '}
        {dec1.format(pnl.blockHours)} h Blockzeit je Flug. Ohne Konkurrenz: Der Spieler bekommt einen festen Anteil der
        Marktnachfrage (Ersatz bis zur Alpha-Phase). Alle Kostensätze sind grobe Startwerte.
      </p>
    </>
  )
}
