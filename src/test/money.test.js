import { describe, it, expect } from '../testkit/expect.js'
import { toCentavos, toPesos, formatPeso, formatPesoCompact, sumCentavos } from '../lib/money.js'

describe('money — integer centavos, no float errors', () => {
  it('parses plain numbers and strings', () => {
    expect(toCentavos(1500)).toBe(150000)
    expect(toCentavos('1500')).toBe(150000)
    expect(toCentavos('1,500.50')).toBe(150050)
    expect(toCentavos('₱2,345.67')).toBe(234567)
  })

  it('handles the classic 0.1 + 0.2 problem', () => {
    const sum = sumCentavos([toCentavos(0.1), toCentavos(0.2)])
    expect(sum).toBe(30) // 30 centavos = ₱0.30 exactly
    expect(toPesos(sum)).toBe(0.3)
  })

  it('parses negatives, parentheses and trailing minus', () => {
    expect(toCentavos('-500')).toBe(-50000)
    expect(toCentavos('(500.00)')).toBe(-50000)
    expect(toCentavos('500.00-')).toBe(-50000)
  })

  it('returns 0 for blanks and junk', () => {
    expect(toCentavos('')).toBe(0)
    expect(toCentavos(null)).toBe(0)
    expect(toCentavos('abc')).toBe(0)
  })

  it('formats pesos', () => {
    expect(formatPeso(150000)).toBe('₱1,500.00')
    expect(formatPeso(-50000)).toBe('-₱500.00')
    expect(formatPeso(150000, { sign: true })).toBe('+₱1,500.00')
    expect(formatPesoCompact(150000)).toBe('₱1.5k')
    expect(formatPesoCompact(250000000)).toBe('₱2.5M')
  })

  it('round-trips many random peso values without drift', () => {
    for (let i = 0; i < 1000; i++) {
      const pesos = Math.round(Math.random() * 1000000) / 100
      expect(toPesos(toCentavos(pesos))).toBeCloseTo(pesos, 2)
    }
  })
})
