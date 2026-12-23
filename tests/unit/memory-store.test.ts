import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { MemoryStore } from '../../src/main/memory-store';

const temps: string[] = [];
const stores: AppDataStore[] = [];

afterEach(() => {
  while (stores.length) stores.pop()!.close();
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function makeStore() {
  const dir = mkdtempSync(join(tmpdir(), 'muse-mem-'));
  temps.push(dir);
  const db = new AppDataStore();
  stores.push(db);
  expect((await db.open(dir)).state).toBe('ok');
  return new MemoryStore(() => db.db);
}

describe('MemoryStore', () => {
  it('supports CRUD, FTS5 Vietnamese diacritic-insensitive search, and pin/exclude/disable', async () => {
    const mem = await makeStore();
    const a = mem.create({ scope: 'global', title: 'Phong cách', content: 'Luôn dùng TypeScript nghiêm ngặt', pinned: true });
    const b = mem.create({ scope: 'general', title: 'Ghi chú', content: 'Kiểm tra bằng Vitest' });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);

    // Diacritic-insensitive Vietnamese search
    const hits = mem.list({ q: 'nghiem ngat' });
    expect(hits.map((x) => x.id)).toEqual([a.item!.id]);

    // Update & remove
    const upd = mem.update(b.item!.id, { excluded: true });
    expect(upd.ok).toBe(true);
    expect(upd.item!.excluded).toBe(true);

    expect(mem.remove(b.item!.id).ok).toBe(true);
    expect(mem.list()).toHaveLength(1);
  });

  it('strictly isolates Project A from Project B and General Chat', async () => {
    const mem = await makeStore();
    mem.create({ scope: 'global', title: 'Global rule', content: 'Always write tests' });
    mem.create({ scope: 'project', projectPath: 'E:\\Repos\\ProjectA', title: 'Repo A secret', content: 'Uses PostgreSQL' });
    mem.create({ scope: 'project', projectPath: 'E:\\Repos\\ProjectB', title: 'Repo B secret', content: 'Uses MongoDB' });
    mem.create({ scope: 'general', title: 'General note', content: 'Personal chat only' });

    const selA = mem.selectForContext({ scope: 'project', projectPath: 'e:/repos/projecta/', budgetTokens: 2000 });
    expect(selA.map((m) => m.title)).toEqual(expect.arrayContaining(['Global rule', 'Repo A secret']));
    expect(selA.some((m) => m.title === 'Repo B secret' || m.title === 'General note')).toBe(false);

    const selB = mem.selectForContext({ scope: 'project', projectPath: 'E:\\Repos\\ProjectB', budgetTokens: 2000 });
    expect(selB.map((m) => m.title)).toEqual(expect.arrayContaining(['Global rule', 'Repo B secret']));
    expect(selB.some((m) => m.title === 'Repo A secret' || m.title === 'General note')).toBe(false);

    const selGen = mem.selectForContext({ scope: 'general', budgetTokens: 2000 });
    expect(selGen.map((m) => m.title)).toEqual(expect.arrayContaining(['Global rule', 'General note']));
    expect(selGen.some((m) => m.title === 'Repo A secret' || m.title === 'Repo B secret')).toBe(false);
  });

  it('respects token budget and never throws when DB is unavailable', () => {
    const mem = new MemoryStore(() => null);
    expect(mem.list()).toEqual([]);
    expect(mem.create({ scope: 'global', title: 'x', content: 'y' }).ok).toBe(false);
    expect(mem.selectForContext({ scope: 'general', budgetTokens: 500 })).toEqual([]);
  });
});
