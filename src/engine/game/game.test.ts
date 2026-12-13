import { describe, expect, it } from 'vitest'
import { aircraftFixedCostPerWeek } from '../costs'
import { aircraftTypes, airportByIata, costConfig, demandConfig, gameConfig } from '../data'
import { routePnl } from '../routePnl'
import {
  acquireAircraft,
  assignAircraft,
  baseMonthlyCost,
  baseOpeningCost,
  closeRoute,
  newGame,
  openBase,
  openRoute,
  removeAircraft,
  repayDebt,
  routeId,
  setRoutePrice,
} from './actions'
import { weekDate, weekMonth } from './calendar'
import { defaultContext } from './context'
import { aircraftHoursPerWeek, bookValue, maxAircraftHoursPerWeek } from './fleet'
import { parseGame, serializeGame } from './save'
import { simulateWeek } from './simulate'
import type { GameState } from './types'

/** Ergebnis einer Aktion, das gelingen muss. */
function ok(result: ReturnType<typeof newGame>): GameState {
  if (!result.ok) throw new Error(`Aktion fehlgeschlagen: ${result.error}`)
  return result.state
}

const ATH_FRA = routeId('FRA', 'ATH')
const type = (id: string) => aircraftTypes.find((t) => t.id === id)!
const airport = (iata: string) => airportByIata.get(iata)!

function mittel(base = 'FRA'): GameState {
  return ok(newGame({ scenario: 'mittel', baseIata: base }))
}

/** Mittelgroß mit FRA als Basis, einem geleasten A320neo und der Strecke FRA–IST mit 7 Umläufen. */
function withRoute(): GameState {
  let s = mittel()
  s = ok(acquireAircraft(s, 'A20N', 'leased'))
  s = ok(openRoute(s, 'FRA', 'IST'))
  return ok(assignAircraft(s, 'FRA-IST', 1, 7))
}

describe('Kalender', () => {
  it('rechnet Wochenindex in Datum und Monat um', () => {
    expect(weekDate('2027-01-04', 0)).toBe('2027-01-04')
    expect(weekDate('2027-01-04', 1)).toBe('2027-01-11')
    expect(weekMonth('2027-01-04', 0)).toBe(0)
    expect(weekMonth('2027-01-04', 26)).toBe(6)
    expect(weekMonth('2027-01-04', 52)).toBe(0)
  })
})

describe('Szenarien und Start', () => {
  it('Startup: Basis und Leasing von 2 kleinen Flugzeugen sind bezahlbar, ein gekaufter A320neo nicht', () => {
    let s = ok(newGame({ scenario: 'startup', baseIata: 'BCN' }))
    expect(s.cash).toBe(gameConfig.start.scenarios.startup.cash - baseOpeningCost('BCN', defaultContext)!)
    s = ok(acquireAircraft(s, 'AT76', 'leased'))
    s = ok(acquireAircraft(s, 'E295', 'leased'))
    expect(s.cash).toBeGreaterThan(0)

    const fresh = ok(newGame({ scenario: 'startup', baseIata: 'BCN' }))
    const buy = acquireAircraft(fresh, 'A20N', 'owned')
    expect(buy.ok).toBe(false)
    expect(buy.ok === false && buy.error).toMatch(/reicht nicht/)
  })

  it('Mittelgroß hat Kreditrahmen, Startup nicht; Frei nimmt das gewählte Kapital', () => {
    expect(mittel().creditLimit).toBeGreaterThan(0)
    expect(ok(newGame({ scenario: 'startup', baseIata: 'FRA' })).creditLimit).toBe(0)
    const frei = ok(newGame({ scenario: 'frei', baseIata: 'FRA', cash: 20_000_000 }))
    expect(frei.cash).toBe(20_000_000 - baseOpeningCost('FRA', defaultContext)!)
    expect(newGame({ scenario: 'frei', baseIata: 'FRA', cash: 10 }).ok).toBe(false)
  })

  it('lehnt unbekannte Szenarien und Flughäfen ab', () => {
    expect(newGame({ scenario: 'xyz', baseIata: 'FRA' }).ok).toBe(false)
    expect(newGame({ scenario: 'startup', baseIata: 'ZZZ' }).ok).toBe(false)
  })

  it('der Start ist in den Spielregeln auf 2027 festgelegt und liegt auf einem Montag', () => {
    const s = mittel()
    expect(s.startDate.startsWith('2027')).toBe(true)
    expect(new Date(`${s.startDate}T00:00:00Z`).getUTCDay()).toBe(1)
  })
})

describe('Strecken', () => {
  it('FRA–IST und IST–FRA sind dieselbe Strecke', () => {
    const s = ok(openRoute(mittel(), 'IST', 'FRA'))
    expect(s.routes[0].id).toBe('FRA-IST')
    expect(routeId('FRA', 'IST')).toBe(routeId('IST', 'FRA'))
    expect(openRoute(s, 'FRA', 'IST').ok).toBe(false)
  })

  it('verlangt eine eigene Basis an einem Ende', () => {
    expect(openRoute(mittel(), 'MAD', 'IST').ok).toBe(false)
    expect(openRoute(mittel(), 'FRA', 'FRA').ok).toBe(false)
    const s = ok(openBase(mittel(), 'MAD'))
    expect(openRoute(s, 'MAD', 'IST').ok).toBe(true)
  })

  it('lehnt zu kurze Strecken ab', () => {
    expect(openRoute(mittel(), 'FRA', 'HHN').ok).toBe(false)
  })

  it('Preisgrenzen und Schließen', () => {
    const s = ok(openRoute(mittel(), 'FRA', 'IST'))
    expect(setRoutePrice(s, 'FRA-IST', 1).ok).toBe(false)
    expect(setRoutePrice(s, 'FRA-IST', s.routes[0].price * 1.2).ok).toBe(true)
    expect(closeRoute(s, 'FRA-IST').ok && closeRoute(s, 'FRA-IST')).toMatchObject({ ok: true })
    expect(closeRoute(s, 'FRA-XXX').ok).toBe(false)
  })

  it('Flugzeug muss die Strecke fliegen können', () => {
    let s = mittel()
    s = ok(acquireAircraft(s, 'AT76', 'leased'))
    s = ok(openBase(s, 'SIN'))
    s = ok(openRoute(s, 'SIN', 'FRA'))
    expect(assignAircraft(s, 'FRA-SIN', 1, 1).ok).toBe(false)
  })
})

describe('Einsatzzeit der Flugzeuge', () => {
  it('begrenzt die Stunden pro Woche über alle Strecken zusammen', () => {
    let s = mittel()
    s = ok(acquireAircraft(s, 'A20N', 'leased'))
    s = ok(openRoute(s, 'FRA', 'IST'))
    s = ok(openRoute(s, 'FRA', 'ATH'))
    const max = maxAircraftHoursPerWeek(defaultContext)

    // Eine Strecke allein lässt sich bis zur Grenze belegen …
    let single = 0
    while (assignAircraft(s, 'FRA-IST', 1, single + 1).ok) single++
    expect(single).toBeGreaterThan(5)
    const full = ok(assignAircraft(s, 'FRA-IST', 1, single))
    expect(aircraftHoursPerWeek(full, 1, defaultContext)).toBeLessThanOrEqual(max)

    // … und dann bleibt für die zweite Strecke kaum etwas übrig, obwohl sie für sich allein erlaubt wäre.
    expect(assignAircraft(s, ATH_FRA, 1, 4).ok).toBe(true)
    const blocked = assignAircraft(full, ATH_FRA, 1, 28)
    expect(blocked.ok).toBe(false)
    expect(blocked.ok === false && blocked.error).toMatch(/Stunden pro Woche/)
  })

  it('0 Umläufe nimmt das Flugzeug von der Strecke; krumme Werte werden abgelehnt', () => {
    const s = withRoute()
    expect(s.routes[0].assignments).toHaveLength(1)
    expect(ok(assignAircraft(s, 'FRA-IST', 1, 0)).routes[0].assignments).toHaveLength(0)
    expect(assignAircraft(s, 'FRA-IST', 1, 2.5).ok).toBe(false)
    expect(assignAircraft(s, 'FRA-IST', 1, -1).ok).toBe(false)
    expect(assignAircraft(s, 'FRA-IST', 99, 3).ok).toBe(false)
  })
})

describe('Wochen-Simulation', () => {
  it('Geld bleibt erhalten: Kassenänderung = Erlös − Barkosten + Notkredit', () => {
    let s = withRoute()
    for (let i = 0; i < 10; i++) {
      const before = s.cash
      s = ok(simulateWeek(s))
      const r = s.lastReport!
      expect(s.cash - before).toBeCloseTo(r.revenue - r.cashCosts + r.emergencyLoan, 4)
      expect(r.cashBefore).toBe(before)
      expect(r.cashAfter).toBe(s.cash)
    }
  })

  it('GuV und Kasse sind getrennt: gekaufte Flugzeuge schreiben ab, ohne dass Geld abfließt', () => {
    let s = mittel()
    s = ok(acquireAircraft(s, 'A20N', 'owned'))
    const before = s.cash
    s = ok(simulateWeek(s))
    const r = s.lastReport!
    expect(r.depreciation).toBeGreaterThan(0)
    expect(r.operatingResult).toBeCloseTo(r.revenue - r.cashCosts - r.depreciation, 6)
    expect(s.cash - before).toBeCloseTo(-r.cashCosts, 6)
    expect(r.costs.lease).toBe(0)
  })

  it('Fixkosten eines Flugzeugs fallen nur einmal an, auch auf zwei Strecken', () => {
    let two = mittel()
    two = ok(acquireAircraft(two, 'A20N', 'leased'))
    two = ok(openRoute(two, 'FRA', 'IST'))
    two = ok(openRoute(two, 'FRA', 'ATH'))
    two = ok(assignAircraft(two, 'FRA-IST', 1, 4))
    two = ok(assignAircraft(two, ATH_FRA, 1, 4))
    const fixed = aircraftFixedCostPerWeek(type('A20N'), costConfig)
    const r = ok(simulateWeek(two)).lastReport!
    expect(r.costs.lease).toBeCloseTo(fixed.lease, 6)
    expect(r.costs.insuranceOverhead).toBeCloseTo(fixed.insuranceOverhead, 6)
    expect(r.routes).toHaveLength(2)
  })

  it('Streckenkosten stimmen mit dem Planer überein (gleiche Rechnung)', () => {
    const r = ok(simulateWeek(withRoute())).lastReport!
    const planner = routePnl(
      {
        origin: airport('FRA'),
        destination: airport('IST'),
        aircraft: type('A20N'),
        month: weekMonth(gameConfig.start.date, 0),
        rotationsPerWeek: 7,
        price: withRoute().routes[0].price,
      },
      demandConfig,
      costConfig,
    )
    expect(planner.operable).toBe(true)
    if (!planner.operable) return
    const fixed = planner.costs.lease + planner.costs.insuranceOverhead
    expect(r.routes[0].revenue).toBeCloseTo(planner.revenue, 6)
    expect(r.routes[0].variableCost).toBeCloseTo(planner.totalCost - fixed, 6)
  })

  it('gemischte Typen auf einer Strecke: Sitze addieren sich, Nachfrage hängt an der Gesamtfrequenz', () => {
    let s = mittel()
    s = ok(acquireAircraft(s, 'A20N', 'leased'))
    s = ok(acquireAircraft(s, 'E295', 'leased'))
    s = ok(openRoute(s, 'FRA', 'IST'))
    s = ok(assignAircraft(s, 'FRA-IST', 1, 7))
    s = ok(assignAircraft(s, 'FRA-IST', 2, 7))
    const r = ok(simulateWeek(s)).lastReport!.routes[0]
    expect(r.seatsPerWeek).toBe(2 * 7 * (type('A20N').seats + type('E295').seats))

    const alone = ok(simulateWeek(withRoute())).lastReport!.routes[0]
    expect(r.paxPerWeek).toBeGreaterThan(alone.paxPerWeek)
  })

  it('52 Wochen ohne Strecken kosten genau die Fixkosten', () => {
    let s = mittel()
    s = ok(acquireAircraft(s, 'A20N', 'leased'))
    const start = s.cash
    const fixed = aircraftFixedCostPerWeek(type('A20N'), costConfig)
    const baseWeekly = baseMonthlyCost('FRA', defaultContext) / gameConfig.finance.weeksPerMonth
    for (let i = 0; i < 52; i++) s = ok(simulateWeek(s))
    expect(s.week).toBe(52)
    expect(start - s.cash).toBeCloseTo(52 * (fixed.lease + fixed.insuranceOverhead + baseWeekly), 3)
    expect(s.lastReport!.revenue).toBe(0)
    expect(s.history).toHaveLength(52)
  })

  it('gleicher Zustand ergibt immer dasselbe Ergebnis', () => {
    const s = withRoute()
    expect(simulateWeek(s)).toEqual(simulateWeek(s))
    const run = () => {
      let x = withRoute()
      for (let i = 0; i < 20; i++) x = ok(simulateWeek(x))
      return x
    }
    expect(run()).toEqual(run())
  })

  it('verändert den Eingangszustand nicht', () => {
    const s = withRoute()
    const snapshot = JSON.stringify(s)
    simulateWeek(s)
    expect(JSON.stringify(s)).toBe(snapshot)
  })

  it('Saison wirkt: Sommer bringt auf Urlaubsstrecken mehr Fluggäste als Winter', () => {
    let s = mittel('BCN')
    s = ok(acquireAircraft(s, 'A20N', 'leased'))
    s = ok(openRoute(s, 'BCN', 'PMI'))
    s = ok(assignAircraft(s, 'BCN-PMI', 1, 14))
    const winter = ok(simulateWeek(s)).lastReport!.routes[0].paxPerWeek
    const summer = ok(simulateWeek({ ...s, week: 26 })).lastReport!.routes[0].paxPerWeek
    expect(summer).toBeGreaterThan(winter)
  })
})

describe('Zahlungsunfähigkeit', () => {
  /** Mittelgroß mit leerer Kasse und ohne Kreditrahmen, damit schon eine Woche Fixkosten nicht mehr bezahlbar sind. */
  function broke(mode: 'gameOver' | 'emergencyLoan'): GameState {
    const s = ok(acquireAircraft(ok(newGame({ scenario: 'mittel', baseIata: 'FRA', insolvencyMode: mode })), 'A20N', 'leased'))
    return { ...s, cash: 1000, creditLimit: 0 }
  }

  it('Spielende: das Spiel ist vorbei und lässt keine Aktionen mehr zu', () => {
    const s = ok(simulateWeek(broke('gameOver')))
    expect(s.gameOver).toBe(true)
    expect(s.cash).toBeLessThan(0)
    expect(simulateWeek(s).ok).toBe(false)
    expect(openBase(s, 'MAD').ok).toBe(false)
    expect(acquireAircraft(s, 'AT76', 'leased').ok).toBe(false)
  })

  it('Notkredit: Kasse landet am Kreditrahmen, Schuld und Strafe sind gebucht', () => {
    const before = broke('emergencyLoan')
    const s = ok(simulateWeek(before))
    const r = s.lastReport!
    expect(s.gameOver).toBe(false)
    expect(s.cash).toBeCloseTo(0, 6)
    expect(r.emergencyLoan).toBeGreaterThan(0)
    expect(s.debt).toBeCloseTo(r.emergencyLoan, 6)
    expect(r.costs.emergencyPenalty).toBeCloseTo(r.emergencyLoan * gameConfig.finance.emergencyLoanPenaltyFraction, 6)
    expect(s.cash - before.cash).toBeCloseTo(r.revenue - r.cashCosts + r.emergencyLoan, 4)
  })

  it('Notkredite kosten Zinsen und lassen sich zurückzahlen', () => {
    let s = ok(simulateWeek(broke('emergencyLoan')))
    s = ok(simulateWeek(s)) // zweite Woche: wieder Notkredit, und auf die erste Schuld fallen Zinsen an
    expect(s.lastReport!.costs.interest).toBeGreaterThan(0)
    expect(s.debt).toBeGreaterThan(0)
    expect(repayDebt(s, 1).ok).toBe(false) // Kasse leer
    const debt = s.debt
    s = ok(repayDebt({ ...s, cash: debt * 2 }, debt))
    expect(s.debt).toBeCloseTo(0, 6)
    expect(s.cash).toBeCloseTo(debt, 6)
  })

  it('Kreditrahmen fängt Verluste ab und kostet Zinsen auf das Minus', () => {
    const s = ok(simulateWeek({ ...broke('gameOver'), creditLimit: 50_000_000, cash: -1_000_000 }))
    expect(s.gameOver).toBe(false)
    expect(s.lastReport!.costs.interest).toBeCloseTo((1_000_000 * gameConfig.finance.creditInterestPerYear) / 52, 6)
  })
})

describe('Flotte: Kauf, Leasing, Rückgabe', () => {
  it('Flugzeug-Nummern zählen im Spielstand hoch', () => {
    let s = mittel()
    s = ok(acquireAircraft(s, 'A20N', 'leased'))
    s = ok(acquireAircraft(s, 'A20N', 'owned'))
    expect(s.fleet.map((a) => a.id)).toEqual([1, 2])
    expect(s.nextAircraftId).toBe(3)
    s = ok(removeAircraft(s, 1))
    s = ok(acquireAircraft(s, 'AT76', 'leased'))
    expect(s.fleet.map((a) => a.id)).toEqual([2, 3])
  })

  it('Leasing: Kaution zurück nur nach der Mindestlaufzeit', () => {
    const s = ok(acquireAircraft(mittel(), 'A20N', 'leased'))
    const deposit = s.fleet[0].deposit
    expect(deposit).toBeGreaterThan(0)
    expect(s.cash).toBeCloseTo(mittel().cash - deposit, 6)

    const early = ok(removeAircraft(s, 1))
    expect(early.cash).toBeCloseTo(s.cash, 6) // Kaution verfällt

    const late = ok(removeAircraft({ ...s, week: gameConfig.fleet.minLeaseWeeks }, 1))
    expect(late.cash).toBeCloseTo(s.cash + deposit, 6)
  })

  it('Kauf: Verkaufserlös folgt dem Buchwert, der mit dem Alter fällt', () => {
    const s = ok(acquireAircraft(mittel(), 'A20N', 'owned'))
    const a = s.fleet[0]
    expect(bookValue(a, 0, defaultContext)).toBeCloseTo(a.purchasePrice, 6)
    const later = bookValue(a, 5 * 52, defaultContext)
    expect(later).toBeLessThan(a.purchasePrice)
    expect(bookValue(a, 100 * 52, defaultContext)).toBeCloseTo(a.purchasePrice * gameConfig.fleet.residualFraction, 6)

    const sold = ok(removeAircraft({ ...s, week: 5 * 52 }, 1))
    expect(sold.cash - s.cash).toBeCloseTo(later * gameConfig.fleet.resaleFractionOfBookValue, 6)
  })

  it('beim Verkauf verschwindet das Flugzeug aus den Flugplänen', () => {
    const s = ok(removeAircraft(withRoute(), 1))
    expect(s.fleet).toHaveLength(0)
    expect(s.routes[0].assignments).toHaveLength(0)
  })

  it('neue Basis kostet Eröffnung und laufende Kosten', () => {
    const s = ok(openBase(mittel(), 'MAD'))
    expect(s.bases.map((b) => b.iata)).toEqual(['FRA', 'MAD'])
    expect(s.cash).toBeCloseTo(mittel().cash - baseOpeningCost('MAD', defaultContext)!, 6)
    expect(openBase(s, 'MAD').ok).toBe(false)
    const week = ok(simulateWeek(s)).lastReport!
    expect(week.costs.bases).toBeGreaterThan(mittel().lastReport?.costs.bases ?? 0)
  })
})

describe('Speichern und Laden', () => {
  it('Speichern → Laden ergibt einen gleichen Zustand', () => {
    let s = withRoute()
    for (let i = 0; i < 8; i++) s = ok(simulateWeek(s))
    const loaded = parseGame(serializeGame(s))
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.state).toEqual(s)
    // Der geladene Spielstand läuft gleich weiter
    expect(simulateWeek(loaded.state)).toEqual(simulateWeek(s))
  })

  it('der Spielstand enthält nur Kennungen, keine Konfigurationsobjekte', () => {
    const text = serializeGame(withRoute())
    expect(text).not.toContain('fuelBurnPerHour')
    expect(text).not.toContain('population')
    expect(text).toContain('"typeId":"A20N"')
  })

  it('beschädigter Wochenbericht oder Verlauf wird verworfen, der Rest bleibt spielbar', () => {
    let s = withRoute()
    for (let i = 0; i < 3; i++) s = ok(simulateWeek(s))
    const good = JSON.parse(serializeGame(s))
    const broken = { ...good, lastReport: { ...good.lastReport, costs: undefined }, history: [good.history[0], { week: 'x' }, 7] }
    const loaded = parseGame(JSON.stringify(broken))
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.state.lastReport).toBeNull()
    expect(loaded.state.history).toEqual([good.history[0]])
    expect(loaded.state.fleet).toEqual(s.fleet)
    expect(simulateWeek(loaded.state).ok).toBe(true)
  })

  it('kaputte Spielstände ergeben eine Fehlermeldung statt eines Absturzes', () => {
    const good = JSON.parse(serializeGame(withRoute()))
    const cases: unknown[] = [
      null,
      '',
      'kein json',
      '[]',
      '{}',
      JSON.stringify({ ...good, version: 99 }),
      JSON.stringify({ ...good, cash: 'viel' }),
      JSON.stringify({ ...good, scenario: 'gibtsnicht' }),
      JSON.stringify({ ...good, fleet: [{ ...good.fleet[0], typeId: 'XXXX' }] }),
      JSON.stringify({ ...good, bases: [{ iata: 'ZZZ', openedWeek: 0 }] }),
      JSON.stringify({ ...good, routes: [{ ...good.routes[0], assignments: [{ aircraftId: 42, rotationsPerWeek: 3 }] }] }),
      JSON.stringify({ ...good, fleet: [good.fleet[0], good.fleet[0]] }),
    ]
    for (const c of cases) {
      const result = parseGame(c as string | null)
      expect(result.ok).toBe(false)
      expect(result.ok === false && result.error).toMatch(/Spielstand nicht lesbar/)
    }
  })
})
