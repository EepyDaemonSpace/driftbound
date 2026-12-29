import { describe, expect, it } from 'vitest';
import { builtIn } from '../../../src/ui/Menu';

describe('the graphics chip note', () => {
  it.each(['intel gen-12lp', 'ANGLE (Intel, Intel(R) UHD Graphics (0x00009A60) Direct3D11 vs_5_0 ps_5_0, D3D11)'])('warns about %s', chip => { expect(builtIn(chip)).toBe(true); });
  it.each(['nvidia ampere', 'intel xe-hpg', 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)', ''])('says nothing about "%s"', chip => { expect(builtIn(chip)).toBe(false); });
});
