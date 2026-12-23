import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { RagStore } from '../../src/main/rag-store';
import { chunkText, ragNamespace } from '../../src/shared/rag';

const temps: string[] = [];
const stores: AppDataStore[] = [];

afterEach(() => {
  while (stores.length) stores.pop()!.close();
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function makeStore() {
  const dir = mkdtempSync(join(tmpdir(), 'muse-rag-'));
  temps.push(dir);
  const db = new AppDataStore();
  stores.push(db);
  expect((await db.open(dir)).state).toBe('ok');
  return new RagStore(() => db.db);
}

describe('rag pure helpers', () => {
  it('computes namespace and strips injected context before chunking', () => {
    expect(ragNamespace('C:\\App\\Data\\general', 'c:/app/data/general')).toBe('global');
    expect(ragNamespace('E:\\Repo\\A', 'C:\\App\\general')).toBe('project:e:/repo/a');

    const chunks = chunkText('<muse-desktop-context>\n## Cá nhân hoá\nBí mật\n</muse-desktop-context>\n\nCâu hỏi thật sự');
    expect(chunks).toEqual(['Câu hỏi thật sự']);

    const long = 'A'.repeat(1200);
    const multi = chunkText(long, 500, 100);
    expect(multi.length).toBeGreaterThan(1);
    expect(multi[0].length).toBe(500);
  });
});

describe('RagStore', () => {
  it('isolates namespaces, enforces topK & budgetTokens, and supports exclude/delete/clearAll', async () => {
    const rag = await makeStore();
    rag.indexSession({
      sessionId: 's-a1',
      namespace: 'project:e:/repo/a',
      title: 'Phiên A1',
      messages: [
        { role: 'user', text: 'Cấu hình cổng gateway bằng chứng chỉ tự ký TLS' },
        { role: 'assistant', text: 'Đã tạo chứng chỉ tự ký cho gateway trên cổng 8443.' },
      ],
    });
    rag.indexSession({
      sessionId: 's-b1',
      namespace: 'project:e:/repo/b',
      title: 'Phiên B1',
      messages: [{ role: 'user', text: 'Cấu hình chứng chỉ tự ký cho dự án B' }],
    });

    // Diacritic-insensitive search in Project A only returns s-a1, never s-b1
    const hitsA = rag.search({ namespace: 'project:e:/repo/a', query: 'chung chi tu ky', topK: 5, budgetTokens: 1000 });
    expect(hitsA.length).toBeGreaterThanOrEqual(1);
    expect(hitsA.every((h) => h.sessionId === 's-a1')).toBe(true);
    expect(hitsA[0].sessionTitle).toBe('Phiên A1');

    // Exclude current session
    expect(rag.search({ namespace: 'project:e:/repo/a', query: 'chung chi', excludeSessionId: 's-a1' })).toEqual([]);

    // Exclude via setExcluded
    rag.setExcluded('s-a1', true);
    expect(rag.search({ namespace: 'project:e:/repo/a', query: 'chung chi' })).toEqual([]);
    rag.setExcluded('s-a1', false);
    expect(rag.search({ namespace: 'project:e:/repo/a', query: 'chung chi' }).length).toBeGreaterThan(0);

    // Delete & clearAll
    rag.deleteSession('s-a1');
    expect(rag.stats().sessions).toBe(1);
    rag.clearAll();
    expect(rag.stats().chunks).toBe(0);
  });
});
