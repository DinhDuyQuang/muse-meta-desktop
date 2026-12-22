import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { diffMsp, parseMsp, renderMarkdown, splitTopLevel } from '../../scripts/msp-diff.mjs';

const OLD = `// Muse CLI: 1.0.0-R1 (test)
// Muse Session Protocol (MSP) v1 TypeScript declarations.

/** Params the client sends. */
export interface FooParams {
  /** Required text. */
  a: string;
  b?: number;
  mode: "x" | "y";
}

export interface FooResult {
  x: string;
  y?: string;
}

export interface NoteParams {
  kind: Kind;
  v: string;
}

export interface Gone {
  z: string;
}

export interface Empty {}

export type Kind = "a" | "b" | (string & {});

export type MspMethod = "foo" | "old/method";

export type MspNotification = "n1";

export type MspServerRequest = "sr";

export interface MspMethodMap {
  "foo": { params: FooParams; result: FooResult };
  "old/method": { params: FooParams; result: FooResult };
}

export interface MspNotificationMap {
  "n1": NoteParams;
}
`;

const NEW = `// Muse CLI: 2.0.0-R2 (test)
// Muse Session Protocol (MSP) v1 TypeScript declarations.

/** Params the client sends (doc text changed, which is ignored). */
export interface FooParams {
  a: string;
  b: number;
  c: string;
  mode: "x";
}

export interface FooResult {
  x?: string;
  w: string;
}

export interface NoteParams {
  kind: Kind;
  v: string | null;
}

export interface Added {
  q?: boolean;
}

export interface Empty {}

export type Kind = "a" | "b" | "c" | (string & {});

export type MspMethod = "foo" | "new/method";

export type MspNotification = "n1" | "n2";

export type MspServerRequest = "sr";

export interface MspMethodMap {
  "foo": { params: FooParams; result: FooResult };
  "new/method": { params: Added; result: FooResult };
}

export interface MspNotificationMap {
  "n1": NoteParams;
  "n2": NoteParams;
}
`;

const find = (entries: ReturnType<typeof diffMsp>, area: string, name: string, change?: string) =>
  entries.filter((e) => e.area === area && e.name === name && (!change || e.change === change));

describe('splitTopLevel', () => {
  it('splits on top-level separators only', () => {
    expect(splitTopLevel('"a" | { b: "x" | "y" } | (string & {})', '|')).toEqual(['"a"', '{ b: "x" | "y" }', '(string & {})']);
    expect(splitTopLevel('"a|b" | c', '|')).toEqual(['"a|b"', 'c']);
    expect(splitTopLevel('string', '|')).toEqual(['string']);
  });
});

describe('parseMsp', () => {
  it('reads the CLI header, interfaces, aliases and index unions', () => {
    const p = parseMsp(OLD);
    expect(p.warnings).toEqual([]);
    expect(p.cliVersion).toBe('1.0.0-R1');
    expect(p.methods).toEqual(['foo', 'old/method']);
    expect(p.notifications).toEqual(['n1']);
    expect(p.serverRequests).toEqual(['sr']);
    const foo = p.types.get('FooParams');
    expect(foo?.kind).toBe('interface');
    if (foo?.kind === 'interface') {
      expect(foo.fields.get('a')).toEqual({ optional: false, type: 'string' });
      expect(foo.fields.get('b')).toEqual({ optional: true, type: 'number' });
    }
    expect(p.types.get('Empty')).toEqual({ kind: 'interface', extends: '', fields: new Map() });
    expect(p.types.get('Kind')).toEqual({ kind: 'alias', text: '"a" | "b" | (string & {})' });
  });

  it('reports lines it cannot parse instead of dropping them silently', () => {
    const p = parseMsp('export interface A {\n  weird member\n}\nexport const x = 1;\n');
    expect(p.warnings).toHaveLength(2);
  });

  it('has no header when the file predates it', () => {
    expect(parseMsp('export type A = string;\n').cliVersion).toBeNull();
  });
});

describe('diffMsp', () => {
  const entries = diffMsp(parseMsp(OLD), parseMsp(NEW));

  it('classifies methods and notifications', () => {
    expect(find(entries, 'method', 'new/method', 'added')[0]?.severity).toBe('additive');
    expect(find(entries, 'method', 'old/method', 'removed')[0]?.severity).toBe('breaking');
    expect(find(entries, 'notification', 'n2', 'added')[0]?.severity).toBe('additive');
    // index-map members are reported once, as methods/notifications
    expect(entries.some((e) => e.name.startsWith('MspMethodMap.') || e.name.startsWith('MspNotificationMap.'))).toBe(false);
  });

  it('treats a type the client sends strictly', () => {
    expect(find(entries, 'field', 'FooParams.c', 'added')[0]?.severity).toBe('breaking');
    expect(find(entries, 'field', 'FooParams.b', 'changed')[0]).toMatchObject({ severity: 'breaking', detail: 'optional → required' });
    expect(find(entries, 'field', 'FooParams.mode', 'changed')[0]).toMatchObject({ severity: 'breaking', detail: '- "y"' });
  });

  it('treats a type the client receives leniently for additions', () => {
    expect(find(entries, 'field', 'FooResult.w', 'added')[0]?.severity).toBe('additive');
    expect(find(entries, 'field', 'FooResult.y', 'removed')[0]?.severity).toBe('breaking');
    expect(find(entries, 'field', 'FooResult.x', 'changed')[0]).toMatchObject({ severity: 'breaking', detail: 'required → optional' });
    expect(find(entries, 'type', 'Kind', 'changed')[0]).toMatchObject({ severity: 'additive', detail: '+ "c"' });
    expect(find(entries, 'field', 'NoteParams.v', 'changed')[0]).toMatchObject({ severity: 'breaking', detail: '+ null' });
  });

  it('classifies added and removed types and ignores doc-only changes', () => {
    expect(find(entries, 'type', 'Added', 'added')[0]?.severity).toBe('additive');
    expect(find(entries, 'type', 'Gone', 'removed')[0]?.severity).toBe('breaking');
    expect(find(entries, 'field', 'FooParams.a')).toEqual([]);
    expect(find(entries, 'type', 'Empty')).toEqual([]);
  });

  it('finds nothing between identical files', () => {
    expect(diffMsp(parseMsp(NEW), parseMsp(NEW))).toEqual([]);
  });

  it('renders a Markdown report with the CLI versions and counts', () => {
    const md = renderMarkdown(entries, parseMsp(OLD), parseMsp(NEW));
    expect(md).toContain('# MSP diff: 1.0.0-R1 → 2.0.0-R2');
    expect(md).toContain('| method | 1 | 1 |');
    expect(md).toContain('`old/method`');
  });
});

describe('real schema files', () => {
  const fixture = parseMsp(readFileSync('tests/fixtures/msp/msp-1.4.28.d.ts', 'utf8'));
  const current = parseMsp(readFileSync('src/shared/msp/msp.d.ts', 'utf8'));

  it('parse without warnings and carry the CLI version header', () => {
    expect(fixture.warnings).toEqual([]);
    expect(current.warnings).toEqual([]);
    expect(fixture.cliVersion).toBe('1.4.28-R10562.1');
    expect(current.cliVersion).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('list the methods the 1.4.28 fixture is known to have', () => {
    expect(fixture.methods.length).toBe(139);
    expect(fixture.notifications.length).toBe(76);
    for (const m of ['initialize', 'session/list', 'turn/start', 'usage/refresh', 'settings/readSchema']) expect(fixture.methods).toContain(m);
  });

  it('diff the fixture against itself to nothing', () => {
    expect(diffMsp(fixture, fixture)).toEqual([]);
  });
});
