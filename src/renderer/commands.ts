/**
 * Every built-in TUI slash command of Muse Code 1.4.10 (from the binary's own
 * help table) and every CLI subcommand, with where the desktop app exposes
 * it. Nothing is silently dropped: commands that are TUI-only are listed with
 * the terminal fallback.
 */

export type Coverage = 'ui' | 'prompt' | 'terminal' | 'na';

export interface CommandInfo {
  name: string;
  aliases?: string[];
  args?: string;
  desc: string;
  coverage: Coverage;
  /** Where to find it in the desktop app. */
  where: string;
  /** Whether running it can consume model usage. */
  usesModel?: boolean;
}

export const SLASH_COMMANDS: CommandInfo[] = [
  { name: 'new', aliases: ['clear'], desc: 'Bắt đầu session mới', coverage: 'ui', where: 'Nút "Session mới", nút + của dự án, hoặc Ctrl+T (mở tab mới)' },
  { name: 'resume', args: '[--last|<id-or-name>]', desc: 'Tiếp tục session trước đó', coverage: 'ui', where: 'Bấm session trong sidebar (mở thành tab), rồi gửi tin nhắn hoặc bấm "Tiếp tục"' },
  { name: 'fork', args: '[prompt]', desc: 'Rẽ nhánh session từ tin nhắn mới nhất', coverage: 'ui', where: 'Menu session ▸ Rẽ nhánh' },
  { name: 'rewind', desc: 'Quay lại một input trước đó', coverage: 'ui', where: 'Di chuột lên tin nhắn của bạn ▸ "Rẽ nhánh từ đây"' },
  { name: 'side', aliases: ['btw'], desc: 'Mở cuộc trò chuyện phụ', coverage: 'ui', where: 'Menu session ▸ Side chat' },
  { name: 'name', aliases: ['rename'], args: '[<name>]', desc: 'Đặt tên session', coverage: 'ui', where: 'Menu session ▸ Đổi tên (khi CLI cấp quyền sessionRename)' },
  { name: 'init', desc: 'Khám phá workspace và tạo/cải thiện AGENTS.md', coverage: 'prompt', where: 'Gõ /init trong khung chat (gửi tới CLI như TUI)', usesModel: true },
  { name: 'deep-research', args: '<question>', desc: 'Nghiên cứu nhiều nguồn có trích dẫn', coverage: 'prompt', where: 'Gõ /deep-research <câu hỏi>', usesModel: true },
  { name: 'subagents', desc: 'Xem subagent đang/đã chạy', coverage: 'ui', where: 'Thẻ subagent trong hội thoại + bảng Trạng thái' },
  { name: 'model', aliases: ['models'], args: '[<model-id>]', desc: 'Chọn model', coverage: 'ui', where: 'Nút model ở khung chat; model mặc định ở Cài đặt ▸ Model' },
  { name: 'effort', args: '[none|minimal|low|medium|high|xhigh|max|ultra]', desc: 'Mức suy luận', coverage: 'ui', where: 'Nút effort ở khung chat' },
  { name: 'settings', aliases: ['config'], desc: 'Mở cài đặt', coverage: 'ui', where: 'Nút bánh răng ở thẻ hồ sơ (cuối sidebar); cấu hình của CLI ở Cài đặt ▸ Cấu hình Muse CLI' },
  { name: 'theme', desc: 'Chọn theme màu', coverage: 'ui', where: 'Cài đặt ▸ Giao diện (theme Muse, màu nhấn, sáng/tối, hoặc theo theme của TUI)' },
  { name: 'compact', desc: 'Tóm tắt hội thoại để giải phóng ngữ cảnh', coverage: 'ui', where: 'Bảng Trạng thái ▸ Nén ngữ cảnh, hoặc /compact', usesModel: true },
  { name: 'export', args: '[transcript|trajectory]', desc: 'Lưu hội thoại / log session', coverage: 'ui', where: 'Menu session ▸ Xuất (muse export)' },
  { name: 'copy', args: '[N]', desc: 'Copy phản hồi / code', coverage: 'ui', where: 'Nút copy trên mỗi phản hồi và khối code' },
  { name: 'recap', desc: 'Tóm tắt hoạt động gần đây', coverage: 'ui', where: '/recap hoặc bảng Trạng thái', usesModel: true },
  { name: 'skills', desc: 'Duyệt và dùng skills', coverage: 'ui', where: 'Gõ / để thấy skills; bật/tắt ở Cài đặt ▸ Skills' },
  { name: 'skill', args: '<id> [prompt]', desc: 'Gọi một skill', coverage: 'ui', where: 'Gõ /<skill> [prompt]', usesModel: true },
  { name: 'plugins', desc: 'Quản lý plugin', coverage: 'ui', where: 'Cài đặt ▸ Plugins (thêm marketplace, cài, bật/tắt, gỡ)' },
  { name: 'goal', args: '[<objective>|edit|clear|pause|resume]', desc: 'Làm việc liên tục hướng tới mục tiêu', coverage: 'ui', where: '/goal ... và banner mục tiêu', usesModel: true },
  { name: 'feedback', args: '[note]', desc: 'Gửi phản hồi nhanh', coverage: 'ui', where: '/feedback hoặc Trợ giúp ▸ Gửi phản hồi' },
  { name: 'bug', desc: 'Báo lỗi', coverage: 'ui', where: '/bug' },
  { name: 'stop', args: '[all]', desc: 'Dừng mọi tác vụ nền', coverage: 'ui', where: 'Bảng Tác vụ ▸ Dừng tất cả' },
  { name: 'mcp', desc: 'Xem MCP server và tools', coverage: 'ui', where: 'Cài đặt ▸ MCP (xem, thêm, sửa JSON)' },
  { name: 'status', desc: 'Trạng thái session hiện tại', coverage: 'ui', where: 'Nút Trạng thái ở header' },
  { name: 'usage', desc: 'Hạn mức 5 giờ và tuần của tài khoản', coverage: 'ui', where: 'Vòng tròn mức sử dụng cạnh nút Gửi (token của session: bảng Trạng thái)' },
  { name: 'upgrade', desc: 'Xem gói đăng ký', coverage: 'ui', where: 'Vòng tròn mức sử dụng (tên gói) — nâng cấp qua Meta Dashboard' },
  { name: 'permissions', desc: 'Chọn quyền của Muse Code', coverage: 'ui', where: 'Nút quyền ở khung chat; mặc định ở Cài đặt ▸ Quyền & Sandbox' },
  { name: 'tasks', aliases: ['ts', 'ps'], desc: 'Tác vụ nền và terminal', coverage: 'ui', where: 'Mục Tác vụ nền ở sidebar, hoặc nút Tác vụ ở header' },
  { name: 'workflows', desc: 'Workflow runs', coverage: 'ui', where: 'Màn hình Workflows ở sidebar, và thẻ workflow trong hội thoại' },
  { name: 'questions', desc: 'Trả lời câu hỏi đang chờ', coverage: 'ui', where: 'Hộp câu hỏi phía trên khung chat' },
  { name: 'login', desc: 'Đăng nhập Meta / API key', coverage: 'ui', where: 'Cài đặt ▸ Tài khoản' },
  { name: 'logout', desc: 'Đăng xuất', coverage: 'ui', where: 'Cài đặt ▸ Tài khoản' },
  { name: 'help', aliases: ['keymap'], desc: 'Trợ giúp / phím tắt', coverage: 'ui', where: 'Nút ⋯ ở thẻ hồ sơ (cuối sidebar) ▸ Trợ giúp & danh sách lệnh, hoặc gõ /help' },
  { name: 'rules', aliases: ['memory'], desc: 'Các file md đang chi phối session', coverage: 'terminal', where: 'Mở trong terminal rồi gõ /rules' },
  { name: 'hud', desc: 'Tuỳ chỉnh thanh trạng thái TUI', coverage: 'na', where: 'Riêng TUI; Desktop có header/thanh trạng thái riêng' },
  { name: 'vim', desc: 'Chế độ Vim cho composer TUI', coverage: 'na', where: 'Riêng TUI' },
  { name: 'voice', args: '[status|debug]', desc: 'Nhập bằng giọng nói', coverage: 'terminal', where: 'Nút micro ở khung chat (chuyển giọng nói thành chữ); gõ /voice để mở trong terminal' },
  { name: 'exit', aliases: ['quit'], desc: 'Thoát', coverage: 'na', where: 'Đóng cửa sổ' },
];

export const CLI_SUBCOMMANDS: CommandInfo[] = [
  { name: 'muse [prompt]', desc: 'TUI tương tác', coverage: 'ui', where: 'Toàn bộ ứng dụng; hoặc "Mở trong terminal"' },
  { name: 'muse resume', desc: 'Tiếp tục session', coverage: 'ui', where: 'Sidebar' },
  { name: 'muse exec', desc: 'Chạy một prompt không tương tác', coverage: 'terminal', where: 'Dùng trực tiếp trong terminal (headless)' },
  { name: 'muse export', desc: 'Xuất session ra file', coverage: 'ui', where: 'Menu session ▸ Xuất' },
  { name: 'muse login / logout / auth', desc: 'Thông tin đăng nhập', coverage: 'ui', where: 'Cài đặt ▸ Tài khoản' },
  { name: 'muse sandbox windows setup|check', desc: 'Thiết lập sandbox Windows', coverage: 'terminal', where: 'Cài đặt ▸ Chẩn đoán ▸ Thiết lập sandbox' },
  { name: 'muse skills', desc: 'Quản lý skills', coverage: 'ui', where: 'Cài đặt ▸ Skills' },
  { name: 'muse plugins / mcp', desc: 'Plugin bundles / MCP OAuth', coverage: 'ui', where: 'Cài đặt ▸ MCP và Cài đặt ▸ Plugins' },
  { name: 'muse init', desc: 'Scaffold cấu hình agent', coverage: 'terminal', where: 'Cài đặt ▸ Chẩn đoán ▸ muse init (terminal)' },
  { name: 'muse voice transcribe', desc: 'Chuyển file âm thanh thành chữ', coverage: 'ui', where: 'Nút micro ở khung chat' },
  { name: 'muse config / trace / model-profile / schema / session-message', desc: 'Công cụ nâng cao', coverage: 'terminal', where: 'Dùng trực tiếp trong terminal' },
  { name: 'muse serve', desc: 'MSP host qua stdio', coverage: 'ui', where: 'Desktop dùng chính lệnh này làm lõi thực thi' },
];

export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const;

export function findCommand(name: string): CommandInfo | undefined {
  const n = name.toLowerCase();
  return SLASH_COMMANDS.find((c) => c.name === n || c.aliases?.includes(n));
}
