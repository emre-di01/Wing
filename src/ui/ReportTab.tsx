import type { GameState, WeekCosts } from '../engine/game/types'
import { dateLabel, eurShort, pct } from './format'

const COST_LABELS: Record<keyof WeekCosts, string> = {
  fuel: 'Treibstoff',
  airportFees: 'Flughafengebühren',
  atc: 'Flugsicherung',
  crew: 'Crew',
  maintenance: 'Wartung',
  passengerService: 'Passagierservice',
  lease: 'Leasing',
  insuranceOverhead: 'Versicherung, Overhead',
  bases: 'Basen',
  interest: 'Zinsen',
  emergencyPenalty: 'Strafe Notkredit',
}

export function ReportTab({ game }: { game: GameState }) {
  const r = game.lastReport
  if (!r) return <p className="hint">Noch keine Woche geflogen. Drücke „Nächste Woche“.</p>

  const lines = (Object.keys(COST_LABELS) as (keyof WeekCosts)[]).filter((k) => r.costs[k] > 0)
  const recent = game.history.slice(-26)
  const maxAbs = Math.max(...recent.map((h) => Math.abs(h.operatingResult)), 1)

  return (
    <>
      <h2>Wochenbericht · {dateLabel(r.date)}</h2>
      <table className="pnl">
        <tbody>
          <tr className="sum">
            <td>Erlös</td>
            <td className="num">{eurShort(r.revenue)}</td>
          </tr>
          {lines.map((k) => (
            <tr key={k}>
              <td>{COST_LABELS[k]}</td>
              <td className="num">−{eurShort(r.costs[k])}</td>
            </tr>
          ))}
          {r.depreciation > 0 && (
            <tr>
              <td>
                Abschreibung
                <small>Aufwand, aber kein Geldabfluss</small>
              </td>
              <td className="num">−{eurShort(r.depreciation)}</td>
            </tr>
          )}
          <tr className="sum">
            <td>Betriebsergebnis (GuV)</td>
            <td className={`num ${r.operatingResult < 0 ? 'neg' : 'pos'}`}>{eurShort(r.operatingResult)}</td>
          </tr>
        </tbody>
      </table>

      <h2>Kasse</h2>
      <table className="pnl">
        <tbody>
          <tr>
            <td>Vorher</td>
            <td className="num">{eurShort(r.cashBefore)}</td>
          </tr>
          <tr>
            <td>Erlös − Barkosten</td>
            <td className="num">{eurShort(r.revenue - r.cashCosts)}</td>
          </tr>
          {r.emergencyLoan > 0 && (
            <tr>
              <td>Notkredit aufgenommen</td>
              <td className="num">{eurShort(r.emergencyLoan)}</td>
            </tr>
          )}
          <tr className="sum">
            <td>Nachher</td>
            <td className={`num ${r.cashAfter < 0 ? 'neg' : ''}`}>{eurShort(r.cashAfter)}</td>
          </tr>
        </tbody>
      </table>

      {r.routes.length > 0 && (
        <>
          <h2>Strecken</h2>
          <table>
            <thead>
              <tr>
                <th>Strecke</th>
                <th className="num">Auslastung</th>
                <th className="num">Deckungsbeitrag</th>
              </tr>
            </thead>
            <tbody>
              {r.routes.map((x) => (
                <tr key={x.routeId}>
                  <td>{x.routeId}</td>
                  <td className="num">{pct.format(x.loadFactor)}</td>
                  <td className={`num ${x.contribution < 0 ? 'neg' : ''}`}>{eurShort(x.contribution)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">Der Deckungsbeitrag enthält nur Flugkosten. Leasing, Versicherung und Basen kommen darüber hinaus dazu.</p>
        </>
      )}

      {recent.length > 1 && (
        <>
          <h2>Betriebsergebnis, letzte Wochen</h2>
          <div className="result-chart" role="img" aria-label="Betriebsergebnis pro Woche">
            {recent.map((h) => (
              <span
                key={h.week}
                className={h.operatingResult < 0 ? 'loss' : 'gain'}
                style={{ height: `${Math.max(4, (Math.abs(h.operatingResult) / maxAbs) * 100)}%` }}
                title={`Woche ${h.week + 1}: ${eurShort(h.operatingResult)}`}
              />
            ))}
          </div>
        </>
      )}
    </>
  )
}
