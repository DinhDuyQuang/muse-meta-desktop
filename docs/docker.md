# Chạy Muse CLI trên Docker

Muse Desktop có thể dùng Muse Code CLI chạy trong một container Linux thay cho bản cài trên máy. Desktop vẫn chạy trên Windows; nó gọi `docker exec -i muse-cli muse serve …` thay vì `muse serve` của máy, và các lệnh một lần (skills, MCP, plugins, giọng nói, export) cũng chạy trong container.

File cần thiết nằm trong thư mục [`docker/`](../docker) của repo (Desktop cũng mang theo một bản và chép ra `%USERPROFILE%\.config\muse-desktop\docker\` lần đầu dùng):

| File | Nội dung |
|---|---|
| `Dockerfile` | `debian:bookworm-slim`, người dùng `muse` (uid 1000), cài CLI bằng `curl -fsSL https://dev.meta.ai/install.sh \| bash`, chạy `sleep infinity` |
| `docker-compose.yml` | Service `muse`, container `muse-cli`, `init: true`, `restart: unless-stopped`, hai volume có tên |
| `docker-compose.override.yml` | Desktop sinh từ các dự án đã ghim và thư mục chat chung `<data>/general` (bind mount). Compose tự gộp file này |

## Chuẩn bị

1. Cài Docker Desktop cho Windows, backend **WSL2** (mặc định). Với WSL2 **không cần** bật chia sẻ từng ổ đĩa (mục File sharing chỉ có ở backend Hyper-V cũ). Tuy vậy container chỉ thấy những thư mục được bind-mount, nên mỗi dự án phải được mount (xem phần Mount).
2. Mở Docker Desktop và chờ đến khi Engine running.

## Khởi động

```powershell
cd <thư mục docker>        # docker\ trong repo, hoặc %USERPROFILE%\.config\muse-desktop\docker
docker compose up -d
```

Lần đầu Docker build image: tải Debian, chạy `install.sh` của Meta (launcher vào `~/.local/bin/muse`, binary `~/.local/bin/muse-bin-<phiên bản>`, khoảng 470 MB) rồi kiểm tra `muse --version`. Các lần sau `docker compose up -d` chỉ khởi động container. Container chạy nền và tự bật lại cùng Docker Desktop.

Cách nhanh hơn từ Desktop: Cài đặt ▸ CLI/Runtime ▸ chọn **CLI trên Docker** ▸ **Cập nhật mount theo dự án đã ghim**. Nút này ghi `docker-compose.override.yml` rồi chạy `docker compose up -d` trong thư mục compose (lần đầu sẽ build image).

## Đăng nhập (một lần)

```powershell
docker exec -it muse-cli muse login
```

CLI in một mã thiết bị và đường dẫn; mở đường dẫn trên trình duyệt, nhập mã, đăng nhập tài khoản Meta. Thông tin đăng nhập (`auth.json`) nằm trong volume `muse-config`, nên vẫn còn sau khi khởi động lại hoặc build lại image. Trong Desktop, nút **Mở terminal** ở Cài đặt ▸ CLI/Runtime ▸ Đăng nhập chạy đúng lệnh này.

Đăng nhập của container tách khỏi đăng nhập của CLI trên máy này.

## Volume

| Volume | Đường dẫn trong container | Giữ gì |
|---|---|---|
| `muse-desktop_muse-config` | `/home/muse/.config/muse` | `settings.json`, `auth.json`, skills toàn cục, MCP toàn cục |
| `muse-desktop_muse-data` | `/home/muse/.local/share/muse` | Session, log, cache danh mục model |

`~/.local/bin` (nơi có CLI) không phải volume: image mới mang theo CLI mới. Xoá dữ liệu: `docker compose down -v` (mất session và đăng nhập của container).

## Mount dự án và chuyển đường dẫn

Muse CLI trong container chỉ đọc được file nằm trong thư mục được mount. Desktop mount **mỗi dự án đã ghim** và **thư mục chat chung** (`%LOCALAPPDATA%\Muse Desktop\data\general`, nơi chạy các cuộc trò chuyện không chọn dự án; Desktop tạo thư mục này trước khi mount) theo một quy tắc:

```
E:\CaNhan\Projects\A   →   /host/e/CaNhan/Projects/A
D:\My Projects\Dự án   →   /host/d/My Projects/Dự án
```

(chữ ổ đĩa viết thường, `\` thành `/`). Dự án nằm trong một dự án khác đã ghim thì không cần mount riêng. Chỉ hỗ trợ đường dẫn có chữ ổ đĩa; đường dẫn mạng `\\server\share` không được mount.

`docker-compose.override.yml` do Desktop sinh có dạng:

```yaml
services:
  muse:
    container_name: 'muse-cli'
    volumes:
      - type: bind
        source: 'E:\CaNhan\Projects\A'
        target: '/host/e/CaNhan/Projects/A'
```

Sau khi ghim dự án mới (hoặc lần đầu dùng chat chung trên Docker sau khi nâng cấp từ 0.5), bấm lại **Cập nhật mount theo dự án đã ghim** (container được tạo lại; session đang mở được đóng có trật tự). Bảng trong Cài đặt ▸ CLI/Runtime cho biết dự án nào **Đã mount** / **Chưa mount** (đọc bằng `docker inspect`). Mở session trong dự án chưa mount sẽ báo lỗi kèm hướng dẫn này, thay vì để CLI làm việc trong một thư mục không tồn tại.

Desktop chuyển đường dẫn tự động ở cả hai chiều:

- **Gửi đi:** thư mục dự án của session (`session/start`, `session/list`, `turn/start.workspaceRoots`) và mọi đường dẫn Windows nằm trong dự án đã mount xuất hiện trong tin nhắn (`E:\…\a.ts` → `/host/e/…/a.ts`). Đường dẫn ngoài các dự án đã mount giữ nguyên (CLI trong container không đọc được chúng).
- **Nhận về:** đường dẫn `/host/<ổ>/…` trong câu trả lời, tool call, kết quả lệnh được đổi lại thành `E:\…` để hiển thị, mở file và xem trước ảnh/video.
- **Tag `@file` từ File Explorer:** là đường dẫn tương đối với dự án (`@src/a.ts`), nên đúng ở cả hai phía.
- **Ảnh đính kèm / dán:** gửi kèm tin nhắn dạng base64, không cần mount. **Video đính kèm:** gửi bằng `media/upload` (từng phần 1 MiB), cũng không cần mount; Desktop bỏ trường `sourcePath` (đường dẫn Windows) khi chạy trên Docker.
- **Ảnh/video Muse tạo ra** trong dự án: file nằm trong thư mục đã mount, Desktop đọc trực tiếp trên Windows và hiện ngay trong chat, có nút Tải về.

## Chọn runtime trong Desktop

Cài đặt ▸ CLI/Runtime ▸ **Muse CLI chạy ở đâu**: `CLI trên máy tính` hoặc `CLI trên Docker`. Đổi sẽ hỏi xác nhận rồi kết nối lại Muse CLI. Lựa chọn lưu trong `userSettings.json` (`runtime`, `docker.container`, `docker.composeDir`, xem [settings.md](settings.md)). Chip ở góc trên phải ghi `Muse CLI <phiên bản> · Docker` hoặc `· máy này`.

Máy chỉ dùng Docker (không cài CLI trên Windows):

- Bộ cài `.exe` cho phép cài khi tìm thấy Docker Desktop, kể cả khi Docker Desktop chưa chạy hoặc chưa có container.
- Khi đang ở `CLI trên máy tính` mà không tìm thấy CLI, Desktop kiểm tra Docker: có container (đang chạy hoặc đang dừng) thì tự chuyển sang `CLI trên Docker` và báo một thông báo. Nếu Docker Desktop chưa chạy hoặc chưa có container, màn hình "Chưa tìm thấy Muse Code CLI" có thêm mục **Dùng Muse CLI trên Docker Desktop**.
- Không tự chuyển khi đã chỉ định đường dẫn CLI trong Cài đặt.
- Bản portable (`.zip`) hoạt động giống hệt.

## Giới hạn

- **Browser MCP không dùng được:** extension Chrome lắng nghe ở `127.0.0.1` của Windows; container không kết nối tới được.
- **Nhập bằng giọng nói:** Desktop ghi file WAV vào một tác vụ tạm (thư mục temp của Desktop), chép vào `/tmp/muse-desktop/<task-id>` của container (`docker cp`), chạy `muse voice transcribe` rồi xoá ở cả hai nơi. Mọi file tạm của Desktop trong container nằm dưới `/tmp/muse-desktop/<task-id>`, được ghi trong manifest của tác vụ nên lần dọn sau (khi mở app, mỗi giờ) xoá cả phần trong container nếu lần trước bị ngắt giữa chừng.
- **Session, đăng nhập, skills, MCP toàn cục** của CLI trên Docker tách khỏi CLI trên máy này. Desktop không xoá được session trên Docker (session nằm trong volume `muse-data`).
- **Cài skill từ GitHub (toàn cục):** Desktop tải về máy, chép thư mục skill vào `/tmp/muse-desktop/<task-id>` của container rồi chạy `muse skills install`.
- **MCP stdio** chạy bên trong container (Linux): lệnh như `cmd /c npx …` của Windows không chạy được.
- **Tạo video bằng skill blender:** cần Blender và ffmpeg cài bên trong container (image mặc định không có).
- **Cập nhật CLI:** image đặt `MUSE_NO_AUTO_UPDATE=1`; cập nhật bằng `docker compose build --pull` rồi `docker compose up -d`. Nút cập nhật CLI của Desktop chỉ dành cho CLI trên máy tính.
- **Sandbox Windows** (`muse sandbox windows …`) không áp dụng.

## Xử lý sự cố (theo chip trạng thái)

| Chip | Nghĩa | Cách xử lý |
|---|---|---|
| Chưa cài Docker | Không tìm thấy `docker.exe` (PATH hoặc `C:\Program Files\Docker\Docker\resources\bin`) | Cài Docker Desktop, hoặc chọn lại CLI trên máy tính |
| Docker Desktop chưa chạy | `docker version` không kết nối được engine | Mở Docker Desktop, chờ Engine running, bấm Thử lại |
| Chưa có container | Không có container tên `muse-cli` | `docker compose up -d` trong thư mục compose, hoặc nút Cập nhật mount |
| Container đang dừng | Container có nhưng không chạy | `docker compose up -d` (hoặc `docker start muse-cli`) |
| Container đang chạy | Sẵn sàng | Nếu Muse báo chưa đăng nhập: `docker exec -it muse-cli muse login` |

Lỗi "Dự án … chưa được mount": bấm Cập nhật mount theo dự án đã ghim. Kiểm tra tay: `docker exec muse-cli ls /host` và `docker exec muse-cli muse --version`.
