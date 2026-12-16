import { describe, it, expect } from '../testkit/expect.js'
import { suggestMode } from '../lib/deviceMode.js'

describe('device mode recommendation', () => {
  it('recommends Mobile for phones', () => {
    expect(suggestMode({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe('mobile')
    expect(suggestMode({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari' })).toBe('mobile')
    expect(suggestMode({ uaMobile: true })).toBe('mobile')
  })

  it('recommends Desktop for computers, including a narrow window or a small touch laptop screen', () => {
    expect(suggestMode({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', screenShortSide: 900 })).toBe('desktop')
    expect(suggestMode({ userAgent: 'Windows NT 10.0', coarsePointer: true, screenShortSide: 800 })).toBe('desktop')
  })

  it('keeps someone with existing records on Desktop', () => {
    expect(suggestMode({ userAgent: 'iPhone', hasRealData: true })).toBe('desktop')
  })
})
