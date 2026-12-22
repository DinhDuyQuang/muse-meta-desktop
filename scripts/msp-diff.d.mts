// Types for scripts/msp-diff.mjs (imported by tests/unit/msp-diff.test.ts).
export interface MspField {
  optional: boolean;
  type: string;
}
export type MspTypeDef = { kind: 'interface'; extends: string; fields: Map<string, MspField> } | { kind: 'alias'; text: string };
export interface ParsedMsp {
  cliVersion: string | null;
  types: Map<string, MspTypeDef>;
  warnings: string[];
  methods: string[];
  notifications: string[];
  serverRequests: string[];
}
export interface DiffEntry {
  area: 'method' | 'notification' | 'serverRequest' | 'type' | 'field';
  name: string;
  change: 'added' | 'removed' | 'changed';
  severity: 'breaking' | 'additive';
  detail: string;
}
export function splitTopLevel(text: string, sep: string): string[];
export function parseMsp(text: string): ParsedMsp;
export function directions(parsed: ParsedMsp): { out: Set<string>; in: Set<string> };
export function diffMsp(oldP: ParsedMsp, newP: ParsedMsp): DiffEntry[];
export function renderMarkdown(entries: DiffEntry[], oldP: ParsedMsp, newP: ParsedMsp, labels?: { old?: string; new?: string }): string;
