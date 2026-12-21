import { describe, expect, it } from 'vitest';
import { detectPlatform } from './installHint';

const UA = {
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  winEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

describe('detectPlatform', () => {
  it('recognises Android tablets and phones', () => {
    expect(detectPlatform(UA.androidChrome)).toBe('android');
  });
  it('recognises iPhone, and an iPad that reports a Mac user agent', () => {
    expect(detectPlatform(UA.iphone)).toBe('ios');
    expect(detectPlatform(UA.ipadDesktopMode, 5)).toBe('ios');
  });
  it('tells Safari on a Mac from Chromium browsers', () => {
    expect(detectPlatform(UA.ipadDesktopMode, 0)).toBe('mac-safari');
    expect(detectPlatform(UA.winEdge)).toBe('desktop');
  });
  it('flags desktop Firefox, which cannot install web apps', () => {
    expect(detectPlatform(UA.winFirefox)).toBe('firefox');
  });
});
