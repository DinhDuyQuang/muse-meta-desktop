import { describe, expect, it } from 'vitest';
import { afterClose, afterOpen, normalize, showHome, type Nav } from '../../src/renderer/nav';

const tabs = (...keys: string[]) => keys.map((key) => ({ key }));
const home: Nav = { activeView: 'home', activeTab: null };

/** The invariant: a chat view always has an active tab that exists. */
function valid(nav: Nav, open: Array<{ key: string }>): boolean {
  if (nav.activeView === 'chat') return nav.activeTab !== null && open.some((t) => t.key === nav.activeTab);
  return nav.activeTab === null || open.some((t) => t.key === nav.activeTab);
}

describe('nav', () => {
  it('opening a tab shows its chat', () => {
    expect(afterOpen(home, 'a')).toEqual({ activeView: 'chat', activeTab: 'a' });
    expect(afterOpen({ activeView: 'chat', activeTab: 'a' }, 'b')).toEqual({ activeView: 'chat', activeTab: 'b' });
  });

  it('closing the active middle tab picks the right neighbour', () => {
    const before = tabs('a', 'b', 'c');
    const next = afterClose({ activeView: 'chat', activeTab: 'b' }, before, 'b');
    expect(next).toEqual({ activeView: 'chat', activeTab: 'c' });
    expect(valid(next, tabs('a', 'c'))).toBe(true);
  });

  it('closing the active last tab picks the left neighbour', () => {
    expect(afterClose({ activeView: 'chat', activeTab: 'c' }, tabs('a', 'b', 'c'), 'c')).toEqual({ activeView: 'chat', activeTab: 'b' });
  });

  it('closing the only tab shows Home', () => {
    expect(afterClose({ activeView: 'chat', activeTab: 'a' }, tabs('a'), 'a')).toEqual(home);
    // Also from Home (context menu "Đóng tất cả tab").
    expect(afterClose({ activeView: 'home', activeTab: 'a' }, tabs('a'), 'a')).toEqual(home);
  });

  it('closing another tab keeps the active one and the view', () => {
    expect(afterClose({ activeView: 'chat', activeTab: 'a' }, tabs('a', 'b'), 'b')).toEqual({ activeView: 'chat', activeTab: 'a' });
    expect(afterClose({ activeView: 'home', activeTab: 'a' }, tabs('a', 'b'), 'b')).toEqual({ activeView: 'home', activeTab: 'a' });
  });

  it('closing the active tab while Home shows keeps Home', () => {
    expect(afterClose({ activeView: 'home', activeTab: 'a' }, tabs('a', 'b'), 'a')).toEqual({ activeView: 'home', activeTab: 'b' });
  });

  it('closing an unknown key changes nothing but still normalises', () => {
    expect(afterClose({ activeView: 'chat', activeTab: 'a' }, tabs('a'), 'zz')).toEqual({ activeView: 'chat', activeTab: 'a' });
  });

  it('Home with tabs open keeps the tabs and the selected one', () => {
    expect(showHome({ activeView: 'chat', activeTab: 'b' })).toEqual({ activeView: 'home', activeTab: 'b' });
    expect(showHome(home)).toEqual(home);
  });

  it('normalises a chat without a valid active tab to Home', () => {
    expect(normalize({ activeView: 'chat', activeTab: null }, tabs('a'))).toEqual(home);
    expect(normalize({ activeView: 'chat', activeTab: 'gone' }, tabs('a'))).toEqual(home);
    expect(normalize({ activeView: 'chat', activeTab: 'a' }, [])).toEqual(home);
    expect(normalize({ activeView: 'chat', activeTab: 'a' }, tabs('a'))).toEqual({ activeView: 'chat', activeTab: 'a' });
    expect(normalize({ activeView: 'home', activeTab: 'gone' }, tabs('a'))).toEqual(home);
  });

  it('no sequence of operations reaches chat without an active tab', () => {
    let open = tabs();
    let nav: Nav = home;
    // Deterministic pseudo-random sequence.
    let seed = 42;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let seq = 0;
    const ops: Array<() => void> = [
      () => {
        const key = `t${seq++}`;
        open = [...open, { key }];
        nav = afterOpen(nav, key);
      },
      () => {
        if (!open.length) return;
        const victim = open[Math.floor(rnd() * open.length)].key;
        nav = afterClose(nav, open, victim);
        open = open.filter((t) => t.key !== victim);
      },
      () => {
        nav = showHome(nav);
      },
    ];
    for (let i = 0; i < 500; i++) {
      ops[Math.floor(rnd() * ops.length)]();
      expect(valid(nav, open)).toBe(true);
    }
  });
});
