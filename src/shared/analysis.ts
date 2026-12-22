/**
 * Attachment analysis (LIB-03), pure: the fixed request sent with the file,
 * and the block a composer chip's "Kèm phân tích" adds to the turn text.
 */

/** The request sent with the file in the hidden analysis session (never user text). */
export const ANALYSIS_PROMPT =
  'Phân tích file đính kèm để dùng lại làm ngữ cảnh cho các cuộc trò chuyện sau. Trả lời bằng tiếng Việt, ngắn gọn, gồm: ' +
  '1) nội dung chính của file; 2) chữ, số hoặc dữ liệu đọc được trong file (nếu có); 3) chi tiết đáng chú ý khi dùng file này. ' +
  'Chỉ mô tả những gì thấy trong file, không suy đoán thêm. Không chạy công cụ, không sửa file nào.';

const ATTR_ESCAPES: Record<string, string> = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' };

/**
 * `<muse-desktop-analysis name="…">…</muse-desktop-analysis>` for one file.
 * The name is attribute-escaped; a closing tag inside the content is broken
 * up so the block cannot end early.
 */
export function analysisBlock(name: string, content: string): string {
  const n = String(name ?? '').replace(/[&"<>]/g, (c) => ATTR_ESCAPES[c]);
  const body = String(content ?? '').replace(/<\/(muse-desktop-analysis)/gi, '<\\/$1').trim();
  return `<muse-desktop-analysis name="${n}">\n${body}\n</muse-desktop-analysis>`;
}

/** Turn text with the selected analyses appended after the user's text. */
export function withAnalyses(text: string, blocks: Array<{ name: string; content: string }>): string {
  if (!blocks.length) return text;
  return [text.trim(), ...blocks.map((b) => analysisBlock(b.name, b.content))].filter(Boolean).join('\n\n');
}
