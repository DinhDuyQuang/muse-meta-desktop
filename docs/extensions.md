# Skills, MCP, Plugins, Hooks

Các màn hình này trong Cài đặt dùng lệnh một lần của Muse CLI (`muse skills …`, `muse mcp …`, `muse plugins …`). Chúng không cần mở session, và hiện cả phạm vi toàn cục lẫn dự án đang chọn. CLI tự kiểm tra và ghi mọi thay đổi; Desktop chỉ tự ghi trong hai trường hợp CLI không có lệnh tương ứng (xem dưới).

## Skills

- Danh sách: `muse skills list --source all --workspace <dự án> --trust-workspace --json`. Lọc theo Toàn cục / Dự án / Có sẵn / Plugin, tìm theo tên.
- Bật, tắt, "chỉ gọi tay": `muse skills enable|disable|user-only <id> --scope …`.
- Cài từ GitHub: dán link rồi bấm **Cài đặt**. Link hợp lệ:
  - `https://github.com/<owner>/<repo>` (cả repository; nếu có nhiều skill, bạn chọn skill cần cài)
  - `https://github.com/<owner>/<repo>/tree/<nhánh>/<thư mục>`
  - `https://github.com/<owner>/<repo>/blob/<nhánh>/<thư mục>/SKILL.md`
  - `<owner>/<repo>`

  Desktop tải gói `tar.gz` công khai từ `codeload.github.com` (không cần git, giới hạn 200 MB), giải nén vào thư mục tạm bằng `tar.exe` của Windows, tìm các thư mục có `SKILL.md`, rồi:
  - **Toàn cục**: `muse skills install <thư mục> --scope user` (CLI chép vào `~/.config/muse/skills/<id>`).
  - **Dự án**: kiểm tra bằng `muse skills validate`, rồi Desktop chép thư mục vào `<dự án>/.agents/skills/<id>/` (CLI không có lệnh cài cấp dự án).

  "Ghi đè nếu đã có" thay skill cùng tên (bản cũ của skill dự án vào Thùng rác). Thư mục tạm bị xoá sau khi cài, hoặc sau 20 phút.
- Gỡ: skill toàn cục qua `muse skills uninstall`; skill dự án: thư mục được chuyển vào Thùng rác. Skill có sẵn và skill của plugin chỉ tắt được.

## MCP

- Danh sách đọc thẳng từ file cấu hình: khoá `mcpServers` trong `~/.config/muse/settings.json` (toàn cục) và trong `<gốc repository>/.mcp.json` (dự án).
- **Catalog MCP (EXT-02):** lọc theo tên, nhóm và transport (`stdio`, `streamable_http`). Mọi mục trong catalog mặc định `"mode": "optional"` và dùng tham chiếu `${VAR}` (giá trị secret lấy từ **Cài đặt ▸ Bí mật** `mcp.env.<VAR>` khi khởi chạy host).
- **Sửa JSON / thêm mới:** bộ kiểm tra schema cảnh báo lỗi cấu hình, secret ghi thẳng và `${VAR}` chưa khai báo. Bấm **Apply** để gọi `muse mcp add-json` và kết nối lại Muse CLI.
- **Thao tác từng server:** hỗ trợ **Bật/Tắt**, **Kiểm tra** (`mcpTest`), **Đăng nhập** (`muse mcp login` cho HTTP/OAuth), **Sửa JSON** và **Xoá**.

### Browser MCP (điều khiển Chrome)

```json
{ "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "@browsermcp/mcp@latest"], "mode": "optional" }
```

Desktop tự thêm server này vào MCP toàn cục (`muse mcp add-json browsermcp … --user`) một lần, ở lần kết nối đầu tiên tới Muse CLI trên máy (không làm ở chế độ Docker). Nếu đã có server tên `browsermcp`, Desktop để nguyên. Nếu bạn xoá nó, Desktop không tự thêm lại; dùng thẻ "Thêm Browser MCP" ở màn hình MCP để thêm lại.

Cần Node.js 20+ và extension Browser MCP trong Chrome (https://browsermcp.io/). Lần đầu Muse dùng trình duyệt, extension hiện mã sáu số; kiểm tra đúng mã rồi bấm Allow. Browser MCP chỉ nghe trên `127.0.0.1` của máy, nên không dùng được khi Muse CLI chạy trong Docker.

## Plugins

- `muse plugins list --json`, `--available`, `muse plugins marketplace list --json`.
- **Catalog Plugins (EXT-01):** hiển thị nhà phát hành, phiên bản, quyền (`Skills`, `Hooks`, `MCP`, `Lệnh`), phụ thuộc, và cảnh báo **Nguồn lạ** với marketplace chưa cấu hình hoặc thư mục cục bộ.
- Mặc định tuỳ chọn **Tự bật sau khi cài** được tắt để bạn kiểm tra trước khi bật. Khi bấm **Cập nhật**, hộp thoại xác nhận hiển thị các thay đổi về quyền (`diffPluginPermissions`) trước khi thực thi.
- Thêm marketplace từ link GitHub, `<owner>/<repo>`, git URL hoặc thư mục: `muse plugins marketplace add <tên> <nguồn>`.

## Hooks

- **Danh mục Hook Recipes (EXT-03):** cung cấp các mẫu hook chuẩn (`format-on-edit`, `lint-check`, `notify-on-stop`, `git-push-guard`).
- Khi bấm **Xem trước & Cài**, ứng dụng chỉ hiển thị nguyên văn lệnh shell và JSON cấu hình sẽ ghi (tuyệt đối không chạy lệnh khi xem trước), yêu cầu tick xác nhận đã đọc lệnh và xác nhận rủi ro trước khi ghi atomic vào `settings.json` (toàn cục) hoặc `<dự án>/.muse/hooks.json` (dự án).
- Hook đã cài hỗ trợ **Bật/Tắt** và **Gỡ** mà không ảnh hưởng tới các hook tuỳ biến khác trong file. Khi có session đang mở, màn hình cũng liệt kê toàn bộ hook có hiệu lực qua `hook/list`.
