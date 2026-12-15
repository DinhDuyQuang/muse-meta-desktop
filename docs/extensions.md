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
- **Sửa JSON / thêm mới**: soạn object cấu hình của một server rồi bấm **Apply**. Desktop gọi `muse mcp add-json <tên> '<json>' --user|--project`; CLI từ chối nếu cấu hình sai và không đổi file. Khi sửa một server có sẵn, Desktop gỡ bản cũ trước và đặt lại bản cũ nếu CLI từ chối bản mới, nên không mất server nào.
- MCP nạp khi session bắt đầu, nên sau khi Apply, Desktop kết nối lại Muse CLI để áp dụng ngay (nếu không có lượt chat nào đang chạy).
- Mẫu có sẵn: Browser MCP, server stdio, server HTTP. Nên giữ `"mode": "optional"` để một server lỗi không chặn Muse khởi động.

### Browser MCP (điều khiển Chrome)

```json
{ "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "@browsermcp/mcp@latest"], "mode": "optional" }
```

Desktop tự thêm server này vào MCP toàn cục (`muse mcp add-json browsermcp … --user`) một lần, ở lần kết nối đầu tiên tới Muse CLI trên máy (không làm ở chế độ Docker). Nếu đã có server tên `browsermcp`, Desktop để nguyên. Nếu bạn xoá nó, Desktop không tự thêm lại; dùng thẻ "Thêm Browser MCP" ở màn hình MCP để thêm lại.

Cần Node.js 20+ và extension Browser MCP trong Chrome (https://browsermcp.io/). Lần đầu Muse dùng trình duyệt, extension hiện mã sáu số; kiểm tra đúng mã rồi bấm Allow. Browser MCP chỉ nghe trên `127.0.0.1` của máy, nên không dùng được khi Muse CLI chạy trong Docker.

## Plugins

- `muse plugins list --json`, `--available`, `muse plugins marketplace list --json`.
- Thêm marketplace từ link GitHub, `<owner>/<repo>`, git URL hoặc thư mục: `muse plugins marketplace add <tên> <nguồn>`. Sau đó cài từ danh sách "Có thể cài".
- Cài trực tiếp `<plugin>@<marketplace>` hoặc thư mục plugin; bật, tắt, gỡ, cập nhật marketplace.

## Hooks

CLI không có lệnh liệt kê hook ngoài session. Desktop hiện khoá `hooks` của `settings.json` (toàn cục, chỉ đọc), và khi có session đang mở thì hiện toàn bộ hook có hiệu lực (gồm hook của dự án và plugin) qua `hook/list`.
