import { describe, expect, it } from 'vitest';
import { CACHE_PREFIX, swSource } from './serviceWorker';

describe('service worker source', () => {
  const src = swSource(['index.html', 'assets/index-abc.js'], '1234abcd');

  it('precaches exactly the given files under a versioned cache name', () => {
    expect(src).toContain('const FILES = ["index.html","assets/index-abc.js"];');
    expect(src).toContain(`const CACHE = "${CACHE_PREFIX}1234abcd";`);
  });

  it('only deletes caches of this site', () => {
    // Old caches are filtered by this site's prefix before anything is deleted.
    expect(src).toMatch(
      /\.filter\(\(k\) => k\.startsWith\("browserboard-"\) && k !== CACHE\)\s*\.map\(\(k\) => caches\.delete\(k\)\)/,
    );
  });

  it('matches cached files whatever Vary header the host sends', () => {
    // vite preview sends "Vary: Origin"; module scripts are CORS requests, so without
    // ignoreVary every script misses the cache and the app cannot start offline.
    expect(src).toContain('ignoreVary: true');
  });

  it('is valid JavaScript', () => {
    // Throws a SyntaxError if the template is broken.
    expect(() => new Function(src)).not.toThrow();
  });
});
