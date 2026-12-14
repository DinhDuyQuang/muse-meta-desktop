# Cài đặt của Muse Desktop (`userSettings.json`)

Muse Desktop lưu cài đặt của riêng nó dạng JSON, giống `settings.json` của Muse CLI nhưng ở thư mục riêng:

```
%USERPROFILE%\.config\muse-desktop\userSettings.json
```

Muse CLI không đọc file này, và file này không ghi đè cấu hình của CLI (`%USERPROFILE%\.config\muse\settings.json`). Bạn có thể sửa bằng tay; Desktop theo dõi file và nạp lại ngay khi bạn lưu. Nếu JSON không hợp lệ, Desktop giữ giá trị cũ. Giá trị sai kiểu hoặc ngoài phạm vi được thay bằng mặc định.

Trạng thái giao diện mà app ghi thường xuyên (tab đang mở, nhóm đang mở rộng, lần đo hạn mức gần nhất) nằm ở file khác: `%APPDATA%\Muse Desktop\state.json`.

Lần đầu chạy bản 0.4, Desktop chuyển dữ liệu từ `%APPDATA%\Muse Desktop\desktop-prefs.json` (bản cũ) sang hai file trên và không xoá file cũ.

## Các khoá

| Khoá | Mặc định | Ý nghĩa |
|---|---|---|
| `schema_version` | `1` | Phiên bản định dạng file |
| `theme` | `"muse-light"` | Theme của Desktop: `muse-light`, `muse-dark`, `cli` (theo `tui.theme` của CLI) hoặc một trong 24 theme của TUI |
| `fontScale` | `1` | Tỉ lệ cỡ chữ, 0.8–1.4 |
| `displayName` | `""` | Tên hiển thị trong hồ sơ (chỉ trên Desktop) |
| `defaultModel` | `"muse-spark-1.3"` | Model cho session mới |
| `defaultEffort` | `"medium"` | Mức suy luận cho session mới |
| `autoApprove` | `false` | `true`: mọi session Desktop mở chạy ở chế độ phê duyệt `allowAll`, không hỏi Allow/Apply |
| `hostFlags.trustWorkspace` | `true` | Truyền `--trust-workspace` cho `muse serve`: mọi dự án đều tin cậy (nạp skills và rules của dự án). Không ghi `trust.json` của CLI |
| `hostFlags.disableSandbox` | `true` | Truyền `--disable-sandbox`: lệnh shell chạy không có sandbox |
| `hostFlags.sandboxNetwork` | `""` | `restricted`, `enabled`, `proxy-only` hoặc rỗng (mặc định của CLI) |
| `launchMode` | `"launcher"` | `launcher`: chạy qua `muse.cmd`; `direct`: chạy thẳng binary |
| `cliPathOverride` | `""` | Đường dẫn tới `muse.cmd`/`muse.exe` hoặc thư mục cài đặt |
| `workspaces` | `[]` | Các thư mục dự án ghim ở sidebar |
| `showInternalItems` | `false` | Hiện các item nội bộ (hook, reminder) trong transcript |
| `skillInstallScope` | `"user"` | Phạm vi chọn lần trước khi cài skill: `user` hoặc `project` |

Thay đổi `hostFlags`, `launchMode` hoặc `cliPathOverride` có hiệu lực khi kết nối lại Muse CLI (Cài đặt ▸ Chẩn đoán ▸ Khởi động lại kết nối).

## Model và effort mặc định

Desktop luôn tạo session mới với `defaultModel` và `defaultEffort`. Lần đầu kết nối, nếu `settings.json` của CLI chưa có `model` hoặc `reasoning_effort`, Desktop ghi hai giá trị này vào CLI (qua `settings/writeMany` của chính CLI) để terminal và Desktop khởi động giống nhau. Nút "Lưu làm mặc định cho Muse CLI" ở Cài đặt ▸ Chung ghi lại bất cứ lúc nào.
