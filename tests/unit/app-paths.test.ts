import { describe, expect, it } from 'vitest';
import { resolveAppPaths } from '../../src/main/app-paths';

describe('resolveAppPaths', () => {
  it('uses <userData>/data and <userData>/temp in verification runs', () => {
    const r = resolveAppPaths({ platform: 'win32', env: { MUSE_DESKTOP_USER_DATA: 'C:\\tmp\\e2e', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' }, home: 'C:\\Users\\a' });
    expect(r).toEqual({ dataRoot: 'C:\\tmp\\e2e\\data', tempRoot: 'C:\\tmp\\e2e\\temp' });
    const l = resolveAppPaths({ platform: 'linux', env: { MUSE_DESKTOP_USER_DATA: '/tmp/e2e', XDG_DATA_HOME: '/x' }, home: '/home/a' });
    expect(l).toEqual({ dataRoot: '/tmp/e2e/data', tempRoot: '/tmp/e2e/temp' });
  });

  it('Windows: %LOCALAPPDATA%\\Muse Desktop\\{data,temp}, falling back to <home>\\AppData\\Local', () => {
    expect(resolveAppPaths({ platform: 'win32', env: { LOCALAPPDATA: 'D:\\Local' }, home: 'C:\\Users\\a' })).toEqual({
      dataRoot: 'D:\\Local\\Muse Desktop\\data',
      tempRoot: 'D:\\Local\\Muse Desktop\\temp',
    });
    expect(resolveAppPaths({ platform: 'win32', env: {}, home: 'C:\\Users\\a' })).toEqual({
      dataRoot: 'C:\\Users\\a\\AppData\\Local\\Muse Desktop\\data',
      tempRoot: 'C:\\Users\\a\\AppData\\Local\\Muse Desktop\\temp',
    });
  });

  it('Linux with XDG set: $XDG_DATA_HOME/muse-desktop and $XDG_CACHE_HOME/muse-desktop/temp', () => {
    expect(resolveAppPaths({ platform: 'linux', env: { XDG_DATA_HOME: '/data', XDG_CACHE_HOME: '/cache' }, home: '/home/a' })).toEqual({
      dataRoot: '/data/muse-desktop',
      tempRoot: '/cache/muse-desktop/temp',
    });
  });

  it('Linux without XDG (or blank): ~/.local/share and ~/.cache', () => {
    const expected = { dataRoot: '/home/a/.local/share/muse-desktop', tempRoot: '/home/a/.cache/muse-desktop/temp' };
    expect(resolveAppPaths({ platform: 'linux', env: {}, home: '/home/a' })).toEqual(expected);
    expect(resolveAppPaths({ platform: 'linux', env: { XDG_DATA_HOME: '  ', XDG_CACHE_HOME: '' }, home: '/home/a' })).toEqual(expected);
  });
});
