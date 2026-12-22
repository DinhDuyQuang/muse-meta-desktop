/**
 * Project icons and ordering for the sidebar "Dự án" section (NAV-04/NAV-05).
 * Pure: no Node or DOM imports (main reads the folder, the renderer draws).
 */

/** Icon ids, in the order the "Đổi biểu tượng" grid shows them. */
export const PROJECT_ICONS = ['folder', 'typescript', 'node', 'python', 'rust', 'go', 'java', 'dotnet', 'flutter', 'ruby', 'php', 'cpp', 'docker'] as const;
export type ProjectIcon = (typeof PROJECT_ICONS)[number];

export const PROJECT_ICON_LABEL: Record<ProjectIcon, string> = {
  folder: 'Thư mục',
  typescript: 'TypeScript',
  node: 'Node.js',
  python: 'Python',
  rust: 'Rust',
  go: 'Go',
  java: 'Java',
  dotnet: '.NET',
  flutter: 'Flutter',
  ruby: 'Ruby',
  php: 'PHP',
  cpp: 'C/C++',
  docker: 'Docker',
};

export function isProjectIcon(v: unknown): v is ProjectIcon {
  return typeof v === 'string' && (PROJECT_ICONS as readonly string[]).includes(v);
}

/**
 * Icon for a project from the names at its top level. The first rule that
 * matches wins (a Node project with a Dockerfile is `node`). Names compare
 * case-insensitively (Windows folders).
 */
export function detectProjectIcon(names: readonly string[]): ProjectIcon {
  const set = new Set(names.filter((n) => typeof n === 'string').map((n) => n.toLowerCase()));
  const has = (...files: string[]) => files.some((f) => set.has(f));
  const any = (test: (n: string) => boolean) => [...set].some(test);
  if (has('package.json') && has('tsconfig.json')) return 'typescript';
  if (has('package.json')) return 'node';
  if (has('pyproject.toml', 'requirements.txt', 'setup.py')) return 'python';
  if (has('cargo.toml')) return 'rust';
  if (has('go.mod')) return 'go';
  if (has('pom.xml') || any((n) => n.startsWith('build.gradle'))) return 'java';
  if (any((n) => n.endsWith('.csproj') || n.endsWith('.sln'))) return 'dotnet';
  if (has('pubspec.yaml')) return 'flutter';
  if (has('gemfile')) return 'ruby';
  if (has('composer.json')) return 'php';
  if (has('cmakelists.txt')) return 'cpp';
  if (has('dockerfile', 'docker-compose.yml', 'docker-compose.yaml')) return 'docker';
  return 'folder';
}

export type ProjectSort = 'name' | 'recent';

/** What the sidebar knows of one project's chats; undefined while its list has not loaded. */
export interface ProjectStat {
  count: number;
  /** Newest `lastActivityAt ?? updatedAt` of its chats in ms (0 when none). */
  lastActivity: number;
}

const leaf = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

/**
 * Order of the pinned projects. `name`: by folder name (Vietnamese collation,
 * case-insensitive). `recent`: newest chat first; projects without a chat or
 * not loaded yet keep their pinned order after them. `hideEmpty` drops the
 * projects known to have no chat (an unloaded project stays visible).
 * `stats` is keyed by the same strings as `projects`.
 */
export function orderProjects(projects: readonly string[], opts: { sort: ProjectSort; hideEmpty: boolean }, stats: Readonly<Record<string, ProjectStat | undefined>>): string[] {
  const list = projects.filter((p) => !(opts.hideEmpty && stats[p]?.count === 0));
  const pinnedIndex = new Map(projects.map((p, i) => [p, i]));
  const byPin = (a: string, b: string) => pinnedIndex.get(a)! - pinnedIndex.get(b)!;
  if (opts.sort === 'name') {
    return [...list].sort((a, b) => leaf(a).localeCompare(leaf(b), 'vi', { sensitivity: 'base', numeric: true }) || byPin(a, b));
  }
  const last = (p: string) => stats[p]?.lastActivity ?? 0;
  return [...list].sort((a, b) => last(b) - last(a) || byPin(a, b));
}
