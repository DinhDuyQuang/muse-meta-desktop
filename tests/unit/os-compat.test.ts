import { describe, expect, it } from 'vitest';
import { launcherScriptName } from '../../src/main/cli-update';
import { resolveAppPaths } from '../../src/main/app-paths';

describe('OS compatibility helpers (OS-01)', () => {
  it('resolves official CLI launcher script per OS', () => {
    expect(launcherScriptName('win32')).toEqual(['.muse-launcher.ps1']);
    expect(launcherScriptName('linux')).toEqual(['.muse-launcher.sh', 'muse']);
  });

  it('resolves XDG paths on Linux and LOCALAPPDATA on Windows', () => {
    const lin = resolveAppPaths({
      platform: 'linux',
      env: { XDG_DATA_HOME: '/home/u/.xdg-data', XDG_CACHE_HOME: '/home/u/.xdg-cache' },
      home: '/home/u',
    });
    expect(lin.dataRoot).toBe('/home/u/.xdg-data/muse-desktop');
    expect(lin.tempRoot).toBe('/home/u/.xdg-cache/muse-desktop/temp');

    const win = resolveAppPaths({
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' },
      home: 'C:\\Users\\u',
    });
    expect(win.dataRoot).toBe('C:\\Users\\u\\AppData\\Local\\Muse Desktop\\data');
    expect(win.tempRoot).toBe('C:\\Users\\u\\AppData\\Local\\Muse Desktop\\temp');
  });
});
