# Yêu cầu Muse Desktop v0.4: quyết định và tiến độ

Nguồn: 23 yêu cầu của người dùng và câu trả lời của người dùng cho các điểm mở. Trạng thái: ✅ xong · 🟡 một phần · ⏳ chưa làm.

## Quyết định đã chốt

| Điểm | Quyết định |
|---|---|
| D1 Skills/Plugins/Hooks khi chưa mở session | Không tạo session nền. Vẫn xem được cả toàn cục và dự án đang chọn: dùng lệnh một lần của CLI (`muse skills list --workspace`, `muse mcp`, `muse plugins`) |
| D2 Phạm vi cài skill | Cả hai, người dùng chọn Toàn cục hoặc Dự án khi cài |
| D3 Vị trí cài đặt | `%USERPROFILE%\.config\muse-desktop\userSettings.json` |
| D4 Hạn mức | Hạn mức của cả tài khoản (mọi session, mọi đoạn chat), không theo session. Muse chỉ công bố cửa sổ 5 giờ và tuần; không có hạn mức tháng |
| D5 Voice | Chuyển giọng nói thành chữ. Muse CLI có sẵn `muse voice transcribe` (đã xác minh), dùng nó; nút micro ở mỗi câu trả lời để đọc to |
| D6 Video | Tạo video và xem ngay trong khung chat, có nút tải về. Phải miễn phí vĩnh viễn |
| D7 Tự chọn model | Ưu tiên chất lượng, được đổi model giữa chừng, kiểu "Orchestrator". Mặc định có sẵn, người dùng chỉnh model và effort cho từng loại yêu cầu |
| D8 Docker | Đăng nhập trong container bằng `muse login`. Phải đọc được file đính kèm và file trong dự án |
| D9 Thiết kế | Bản mẫu dashboard đã duyệt. Logo: phương án **B** (bong bóng chat, `design/logo-b-bubble.svg`). Bảng màu: giữ kem ấm + hồng của Muse, thêm nhiều sắc độ **cả xanh dương và xanh lá** (theme và màu nhấn đa dạng hơn) |
| D10 Tạo video | Dùng skill `blender` có sẵn của Muse (render trên máy, miễn phí) kết hợp ffmpeg; phát video ngay trong khung chat, có nút tải về |

Ghi chú: Muse Code là sản phẩm của Meta (cài từ `dev.meta.ai`, provider `meta`), không phải Google.

## Tiến độ

| # | Yêu cầu | Trạng thái | Ghi chú |
|---|---|---|---|
| 1 | Thêm option giao diện | ✅ | Cài đặt ▸ Giao diện: Sáng / Tối / Theo hệ thống, 7 họ theme Muse (hồng, 3 xanh dương, 3 xanh lá; mỗi họ sáng + tối), 24 theme TUI và "Theo Muse CLI", 9 màu nhấn, mật độ, bo góc, độ rộng khung chat, cỡ chữ, giảm chuyển động. Lưu trong userSettings.json ([settings.md](settings.md)) |
| 2 | Thiết kế lại toàn bộ | ✅ | Hệ thiết kế theo token (`src/renderer/styles/`), sidebar mới, tab dạng viên, thẻ bo 14 px viền mảnh bóng nhẹ, segmented control, status chip có icon + chữ; mọi màn hình (chat, khung soạn, bảng bên, hộp thoại, màn hình khởi động, Skills/MCP/Plugins/Hooks) |
| 3 | Quản lý nhiều workflow | ✅ | Màn hình Workflows: mọi workflow của các session đang mở trên Desktop, lọc Đang chạy/Tạm dừng/Đã xong/Tất cả, tiến độ, bước (model, thời gian, lỗi), subagent; Tạm dừng/Tiếp tục/Huỷ, Bỏ qua/Chạy lại bước (`workflow/childControl`). Dashboard và sidebar dẫn tới đây ([guide.md](guide.md#workflows)). Chưa chạy thật: các nút điều khiển với một workflow thật (provider echo không chạy workflow nên ảnh kiểm thử chỉ có trạng thái rỗng; chạy workflow thật tốn lượt model) |
| 4 | Tác vụ nền không hiển thị | ✅ | Bảng Tác vụ gom mọi session đang mở (không chỉ tab hiện tại), tự làm mới 3 giây, thêm toolCall chạy nền từ transcript, xem output (`task/readTail`) |
| 5 | Hồ sơ, tên hiển thị | ✅ | Thẻ hồ sơ cuối sidebar thay dòng email; bấm vào mở Hồ sơ: trạng thái tài khoản (`account/read`), gói, hạn mức, đăng nhập/đăng xuất, sửa tên hiển thị (`displayName`, chỉ trên Desktop) |
| 6 | Menu Cài đặt | ✅ | Hai cột, có ô tìm kiếm (không phân biệt dấu), nhóm Ứng dụng (Chung, Giao diện, Model, Phê duyệt & quyền), Mở rộng (Skills, MCP, Plugins, Hooks), Muse CLI (Cấu hình Muse CLI, Tài khoản, CLI/Runtime), Hỗ trợ (Chẩn đoán) |
| 7 | Skills đúng danh sách + cài từ GitHub | ✅ | Xem [extensions.md](extensions.md) |
| 8 | MCP xem/sửa/thêm JSON, Apply ngay | ✅ | Ghi qua `muse mcp add-json`, kết nối lại để áp dụng |
| 9 | Plugin và Hook | ✅ | Plugins qua `muse plugins`; Hooks từ settings.json và `hook/list` |
| 10 | Tắt sandbox mặc định | ✅ | `hostFlags.disableSandbox = true`, áp dụng cả bản cài cũ khi chuyển dữ liệu |
| 11 | Bỏ qua Allow/Apply | ✅ | Tuỳ chọn "Tự động cho phép" (`allowAll`), Cài đặt ▸ Phê duyệt & quyền; trạng thái hiện ở góc trên phải |
| 12 | Dashboard khi mở app | ✅ | Tab Dashboard cố định (không đóng được), app luôn mở ở đây; tab cũ vẫn được khôi phục. Lời chào, ô bắt đầu nhanh (dự án, model, effort), ô KPI (cửa sổ 5 giờ, hạn mức tuần, workflow, tác vụ nền), workflow đang chạy, session gần đây của mọi dự án |
| 13 | Dán ảnh vào chat | ✅ | Ctrl+V và kéo thả ảnh vào khung soạn, có ảnh thu nhỏ |
| 14 | Browser MCP | ✅ | Thẻ "Thêm Browser MCP" ở màn hình MCP |
| 15 | Mặc định MEDIUM và muse-spark-1.3 | ✅ | Session mới luôn dùng mặc định của Desktop; ghi vào CLI nếu CLI chưa có |
| 16 | UI và icon theo Muse | ✅ | Logo B ở sidebar, màn hình khởi động, icon cửa sổ/taskbar, `build/icon.ico`/`icon.png` và ảnh bộ cài (sinh bởi `npm run gen:icon`); nền cửa sổ theo chế độ sáng/tối |
| 17 | Voice, ảnh, video | ✅ | Nút micro: ghi âm → WAV → `muse voice transcribe` (CLI 1.4.28) → chữ vào khung soạn; nút loa "Đọc to" trên mỗi câu trả lời (giọng Windows, ưu tiên tiếng Việt). Ảnh như cũ; đính kèm video mp4/mov ≤ 50 MB qua `media/upload` (đã thử với provider echo: 2 phần tải lên, `turn/start` có phần video được nhận). Ảnh/video Muse tạo trong dự án hiện ngay trong chat (scheme `muse-media:`), có nút Tải về. Tạo video: thẻ "Tạo video bằng Blender" ở Cài đặt ▸ Skills bật skill `blender` có sẵn ([guide.md](guide.md#tạo-video-bằng-skill-blender)), cần cài Blender và ffmpeg (miễn phí) trên máy chạy CLI. Khác yêu cầu gốc: nhận dạng giọng nói dùng `muse voice transcribe` thay cho nhận dạng giọng nói của Windows, vì Chromium trong Electron không truy cập được bộ nhận dạng của Windows nếu không thêm thành phần native (cần người dùng xác nhận). Chưa chạy thật (tốn lượt model): chuyển giọng nói thật, model thật phân tích video đã tải lên (catalog `model/list` không có trường cho biết model nào nhận video), phát/tua video, hộp thoại Lưu thành |
| 18 | Tự chọn model | ✅ | Chế độ "Tự động": phân loại tin nhắn / code / ảnh / video / giọng nói, chọn model + effort theo bảng (mặc định ưu tiên chất lượng, sửa ở Cài đặt ▸ Model, lưu `autoModel` trong userSettings.json), đổi model giữa các lượt, chip "Tự động · … → model · effort" dưới tin nhắn ([guide.md](guide.md#chế-độ-model-tự-động)) |
| 19 | userSettings.json | ✅ | Xem [settings.md](settings.md) |
| 20 | Hạn mức | ✅ | `usage/refresh`: cả tài khoản, không cần session, tự kiểm tra mỗi 5 phút. Không có hạn mức tháng vì Muse chỉ công bố cửa sổ 5 giờ và hạn mức tuần (D4) |
| 21 | File Explorer + tag file | ✅ | Sidebar bên phải khung chat (0.4.3), theo dự án của tab đang mở, bật/tắt bằng `Ctrl+Shift+E`, đổi độ rộng; ô tìm file/đường dẫn trong toàn dự án (`git ls-files` hoặc duyệt thư mục, tôn trọng `.gitignore`); tag nhanh bằng nút @, nhấp đúp hoặc Enter; chọn nhiều rồi "Tag (N)"; gửi dạng `@đường/dẫn` ([guide.md](guide.md#file-explorer-và-tag-file-vào-chat)) |
| 22 | Mọi dự án "Tin cậy" | ✅ | `hostFlags.trustWorkspace = true` |
| 23 | CLI trên Docker | ✅ | `docker/` (Dockerfile cài CLI bằng `install.sh`, `docker-compose.yml`: `docker compose up -d` → container `muse-cli`, volume cấu hình/đăng nhập và dữ liệu). Cài đặt ▸ CLI/Runtime: "CLI trên máy tính" / "CLI trên Docker", chip trạng thái Docker, mount từng dự án đã ghim (`E:\x\y` → `/host/e/x/y`, override sinh tự động), chuyển đường dẫn hai chiều cho thư mục dự án, đường dẫn trong tin nhắn, kết quả và xem trước media; ảnh/video đính kèm không cần mount. Đăng nhập: `docker exec -it muse-cli muse login`. Hướng dẫn: [docker.md](docker.md). Đã chạy thật: `docker compose up -d --build` (CLI 1.4.28 cài vào `~/.local/bin`), Desktop ở chế độ Docker với provider echo: mount dự án, `session/start` + `turn/start` qua `docker exec … muse serve`, đường dẫn Windows trong tin nhắn chuyển qua lại, ảnh của dự án hiện inline, `muse skills list` chạy trong container; màn hình lỗi khi Engine tắt. Chưa chạy: `muse login` trong container (cần người dùng), lượt chat thật với model, giọng nói và video trên Docker |

## Kế hoạch còn lại

1. ~~Giai đoạn 2, thiết kế~~: xong (mục 1, 2, 5, 6, 12, 16).
2. ~~Giai đoạn 3, tính năng~~: xong (mục 3, 17, 18, 21). Hướng dẫn: [guide.md](guide.md).
3. ~~Giai đoạn 4, Docker~~: xong ([docker.md](docker.md)).
4. ~~Phát hành~~: phiên bản 0.4.0, bộ cài `release\MuseDesktop-Setup-0.4.0.exe` (`npm run dist`), tài liệu người dùng cập nhật (README, [guide.md](guide.md), [docker.md](docker.md), [settings.md](settings.md)).
