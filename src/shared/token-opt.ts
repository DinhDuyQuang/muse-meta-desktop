/**
 * Token-efficiency helpers for Muse Desktop (TOK-01, Task 34):
 *  - `SentAttachmentTracker`: remembers `(sessionId, attachmentId, versionKey)`
 *    so unchanged `<muse-desktop-analysis>` blocks are not re-injected across
 *    consecutive turns in the same session.
 *  - `buildCompactTagHint`: when tagging >= 3 files, suggests diff-first
 *    inspection if any tagged file is modified in Git.
 * No `electron` import so unit tests run in Node.
 */

export class SentAttachmentTracker {
  private readonly sent = new Map<string, string>();

  private key(sessionId: string, attachmentId: string): string {
    return `${sessionId}:${attachmentId}`;
  }

  /** Returns true when this exact version has already been sent in `sessionId`. */
  hasSent(sessionId: string, attachmentId: string, versionKey: string): boolean {
    if (!sessionId || !attachmentId || !versionKey) return false;
    return this.sent.get(this.key(sessionId, attachmentId)) === versionKey;
  }

  markSent(sessionId: string, attachmentId: string, versionKey: string): void {
    if (!sessionId || !attachmentId || !versionKey) return;
    this.sent.set(this.key(sessionId, attachmentId), versionKey);
  }

  clearSession(sessionId: string): void {
    const prefix = `${sessionId}:`;
    for (const k of this.sent.keys()) {
      if (k.startsWith(prefix)) this.sent.delete(k);
    }
  }
}

export function buildCompactTagHint(mentions: readonly string[], changedFiles: ReadonlySet<string>): string {
  if (mentions.length < 3 || !changedFiles.size) return '';
  const hit = mentions.some((m) => changedFiles.has(m.replace(/\/$/, '').toLowerCase()));
  if (!hit) return '';
  return '[Gợi ý tối ưu: ưu tiên xem git diff của các file đang thay đổi trước khi đọc toàn bộ file.]';
}
