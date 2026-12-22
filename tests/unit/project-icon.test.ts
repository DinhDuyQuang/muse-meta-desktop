import { describe, expect, it } from 'vitest';
import { detectProjectIcon, isProjectIcon, orderProjects, PROJECT_ICON_LABEL, PROJECT_ICONS } from '../../src/shared/project-icon';

describe('detectProjectIcon', () => {
  const table: Array<[string[], string]> = [
    [['package.json', 'tsconfig.json', 'src'], 'typescript'],
    [['package.json', 'README.md'], 'node'],
    [['pyproject.toml'], 'python'],
    [['requirements.txt'], 'python'],
    [['setup.py'], 'python'],
    [['Cargo.toml', 'src'], 'rust'],
    [['go.mod', 'main.go'], 'go'],
    [['pom.xml'], 'java'],
    [['build.gradle'], 'java'],
    [['build.gradle.kts'], 'java'],
    [['App.csproj'], 'dotnet'],
    [['Muse.sln'], 'dotnet'],
    [['pubspec.yaml'], 'flutter'],
    [['Gemfile'], 'ruby'],
    [['composer.json'], 'php'],
    [['CMakeLists.txt'], 'cpp'],
    [['Dockerfile'], 'docker'],
    [['docker-compose.yml'], 'docker'],
    [['notes.txt', 'images'], 'folder'],
    [[], 'folder'],
  ];
  it.each(table)('%j → %s', (names, icon) => {
    expect(detectProjectIcon(names)).toBe(icon);
  });

  it('compares names case-insensitively', () => {
    expect(detectProjectIcon(['PACKAGE.JSON', 'TSConfig.json'])).toBe('typescript');
    expect(detectProjectIcon(['cargo.toml'])).toBe('rust');
  });

  it('takes the first matching rule (a Node project with a Dockerfile is node)', () => {
    expect(detectProjectIcon(['Dockerfile', 'package.json'])).toBe('node');
    expect(detectProjectIcon(['requirements.txt', 'docker-compose.yml'])).toBe('python');
  });

  it('every id has a label and passes isProjectIcon', () => {
    for (const id of PROJECT_ICONS) {
      expect(isProjectIcon(id)).toBe(true);
      expect(PROJECT_ICON_LABEL[id]).toBeTruthy();
    }
    expect(isProjectIcon('emoji')).toBe(false);
    expect(isProjectIcon(3)).toBe(false);
  });
});

describe('orderProjects', () => {
  const a = 'C:\\work\\beta';
  const b = 'C:\\work\\Alpha';
  const c = 'D:\\code\\gamma\\';
  const d = 'E:\\x\\ăn';
  const projects = [a, b, c, d];

  it('sorts by folder name, case-insensitively, Vietnamese letters in place (ă after a, before b)', () => {
    expect(orderProjects(projects, { sort: 'name', hideEmpty: false }, {})).toEqual([b, d, a, c]);
  });

  it('sorts by the newest chat; unknown or empty projects keep the pinned order after them', () => {
    const stats = { [a]: { count: 2, lastActivity: 100 }, [c]: { count: 1, lastActivity: 300 }, [d]: { count: 0, lastActivity: 0 } };
    expect(orderProjects(projects, { sort: 'recent', hideEmpty: false }, stats)).toEqual([c, a, b, d]);
  });

  it('hides projects known to have no chat, never unloaded ones', () => {
    const stats = { [a]: { count: 0, lastActivity: 0 }, [c]: { count: 3, lastActivity: 5 } };
    expect(orderProjects(projects, { sort: 'recent', hideEmpty: true }, stats)).toEqual([c, b, d]);
    expect(orderProjects(projects, { sort: 'name', hideEmpty: true }, stats)).toEqual([b, d, c]);
  });

  it('does not change the input array', () => {
    const input = [...projects];
    orderProjects(input, { sort: 'name', hideEmpty: true }, { [a]: { count: 0, lastActivity: 0 } });
    expect(input).toEqual(projects);
  });
});
