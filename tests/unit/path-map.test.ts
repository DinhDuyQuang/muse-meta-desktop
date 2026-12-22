import { describe, expect, it } from 'vitest';
import * as pm from '../../src/shared/path-map';

// Docker runtime: Windows paths <-> /host/<drive>/... inside the container.
const A = 'E:\\CaNhan\\Projects\\A';
const S = 'D:\\My Projects\\Dự án 1';
const roots = [A, S];

describe('toContainer / toHost', () => {
  it('maps both ways', () => {
    expect(pm.toContainer(A)).toBe('/host/e/CaNhan/Projects/A');
    expect(pm.toHost('/host/e/CaNhan/Projects/A')).toBe(A);
    expect(pm.toHost(pm.toContainer(S)!)).toBe(S);
  });

  it('handles drive roots, forward slashes and trailing slashes', () => {
    expect(pm.toContainer('E:\\')).toBe('/host/e');
    expect(pm.toContainer('E:/x/y/')).toBe('/host/e/x/y');
  });

  it('does not map UNC, relative or non-/host paths', () => {
    expect(pm.toContainer('\\\\server\\share\\x')).toBeNull();
    expect(pm.toContainer('relative\\x')).toBeNull();
    expect(pm.toHost('/home/muse/.config')).toBeNull();
  });
});

describe('isMounted / topLevelRoots', () => {
  it('matches children case-insensitively but not same-prefix siblings', () => {
    expect(pm.isMounted('e:\\canhan\\projects\\a\\src', roots)).toBe(true);
    expect(pm.isMounted('E:\\CaNhan\\Projects\\AB', roots)).toBe(false);
  });

  it('dedupes and drops nested/UNC roots', () => {
    expect(pm.topLevelRoots(['E:\\a', 'E:\\a\\b', 'e:\\A\\', 'C:\\c', '\\\\srv\\x'])).toEqual(['E:\\a', 'C:\\c']);
  });
});

describe('text mapping', () => {
  it('maps mounted roots outbound and leaves others unchanged', () => {
    expect(pm.mapOutboundText(`đọc ${A}\\src\\main.ts và "${S}\\docs\\a b.md", bỏ qua C:\\Windows\\x.txt và ${A}B\\x`, roots)).toBe(
      `đọc /host/e/CaNhan/Projects/A/src/main.ts và "/host/d/My Projects/Dự án 1/docs/a b.md", bỏ qua C:\\Windows\\x.txt và ${A}B\\x`,
    );
    expect(pm.mapOutboundText('e:/canhan/projects/a/x.ts', roots)).toBe('/host/e/CaNhan/Projects/A/x.ts');
  });

  it('maps inbound text', () => {
    expect(pm.mapInboundText('Đã sửa /host/e/CaNhan/Projects/A/src/a.ts, xem /host/e/CaNhan/Projects/AB/x', roots)).toBe(
      `Đã sửa ${A}\\src\\a.ts, xem /host/e/CaNhan/Projects/AB/x`,
    );
  });
});

describe('mapInboundValue', () => {
  const inbound = {
    session: { sessionId: 's', workspaceRoot: '/host/e/CaNhan/Projects/A', path: '/home/muse/.local/share/muse/sessions/x' },
    items: [{ text: 'ảnh ở /host/d/My Projects/Dự án 1/out/demo.png' }],
    n: 3,
    keep: { a: 'x' },
  };
  const mapped = pm.mapInboundValue(inbound, roots);

  it('maps workspaceRoot and nested text, leaves container-only paths', () => {
    expect(mapped.session.workspaceRoot).toBe(A);
    expect(mapped.items[0].text).toBe(`ảnh ở ${S}\\out\\demo.png`);
    expect(mapped.session.path).toBe(inbound.session.path);
  });

  it('keeps identity of unchanged subtrees', () => {
    expect(mapped.keep).toBe(inbound.keep);
    expect(mapped.n).toBe(3);
    expect(pm.mapInboundValue(inbound, [])).toBe(inbound);
  });
});

describe('mapOutboundParams', () => {
  it('maps turn/start roots and text, skips base64, drops video sourcePath', () => {
    const out = pm.mapOutboundParams(
      'turn/start',
      {
        sessionId: 's',
        workspaceRoots: [A],
        input: [
          { type: 'text', text: `@src/a.ts xem ${A}\\README.md` },
          { type: 'image', mediaType: 'image/png', base64Data: 'E:\\notapath' },
          { type: 'video', uploadId: 'u', sourcePath: 'C:\\v.mp4' },
        ],
      },
      roots,
    );
    expect('params' in out).toBe(true);
    const p = (out as { params: { workspaceRoots: string[]; input: Record<string, unknown>[] } }).params;
    expect(p.workspaceRoots).toEqual(['/host/e/CaNhan/Projects/A']);
    expect(p.input[0].text).toBe('@src/a.ts xem /host/e/CaNhan/Projects/A/README.md');
    expect(p.input[1].base64Data).toBe('E:\\notapath');
    expect('sourcePath' in p.input[2]).toBe(false);
    expect(p.input[2].uploadId).toBe('u');
  });

  it('reports an unmounted workspace', () => {
    expect(pm.mapOutboundParams('session/start', { commandId: 'c', workspaceRoot: 'F:\\other' }, roots)).toEqual({ unmounted: 'F:\\other' });
  });

  it('maps a workspace inside a mounted root', () => {
    expect(pm.mapOutboundParams('session/start', { workspaceRoot: `${A}\\sub` }, roots)).toEqual({ params: { workspaceRoot: '/host/e/CaNhan/Projects/A/sub' } });
  });
});

describe('composeOverrideYaml', () => {
  const y = pm.composeOverrideYaml([A, `${A}\\nested`, "E:\\it's", '\\\\srv\\x'], 'muse-cli');

  it('mounts top-level roots with quoted sources', () => {
    expect(y).toContain(`source: '${A}'`);
    expect(y).toContain(`target: '/host/e/CaNhan/Projects/A'`);
    expect(y).not.toContain('nested');
    expect(y).toContain(`source: 'E:\\it''s'`);
    expect(y).not.toContain('srv');
  });

  it('sets the container name', () => {
    expect(y).toContain("container_name: 'muse-cli'");
  });
});

describe('isCmdSafe', () => {
  it('allows spaces, Vietnamese and harmless punctuation', () => {
    expect(pm.isCmdSafe(pm.toContainer(S)!)).toBe(true);
    expect(pm.isCmdSafe("/host/e/it's [x] {y} a+b,c=d @#~")).toBe(true);
  });

  it.each(['E:\\Projects\\R&D', 'E:\\a|b', 'E:\\a<b', 'E:\\a>b', 'E:\\a^b', 'E:\\a(b)', 'E:\\a!b', 'E:\\a"b', 'E:\\a%PATH%', 'E:\\a\nb'])('rejects %j', (bad) => {
    expect(pm.isCmdSafe(pm.toContainer(bad) ?? bad)).toBe(false);
  });
});
