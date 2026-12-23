import { describe, expect, it } from 'vitest';
import { nardView } from './view';

describe('nardView', () => {
  it('turns the page on an upright phone, unless the players chose upright', () => {
    expect(nardView(390, 844, true, false)).toEqual({
      canTurn: true,
      turned: true,
      wide: true,
      compact: true,
    });
    expect(nardView(390, 844, true, true)).toMatchObject({ canTurn: true, wide: false });
  });
  it('does not turn a phone that is already sideways', () => {
    expect(nardView(844, 390, true, false)).toMatchObject({ turned: false, compact: true });
  });
  it('never turns a narrow desktop window or an upright tablet', () => {
    expect(nardView(500, 900, false, false)).toMatchObject({ canTurn: false, wide: false });
    expect(nardView(820, 1180, true, false)).toMatchObject({ canTurn: false, wide: false });
  });
});
