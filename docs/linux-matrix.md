# Ma trận kiểm thử Linux (Ubuntu Desktop & Fedora Workstation)

Tài liệu kiểm thử thủ công trên máy ảo Linux cho bản build `deb` / `rpm` của Muse Desktop (`0.11.0`) và `muse-host` (`0.10.0+`).

| Hạng mục | Ubuntu Desktop (`.deb`) | Fedora Workstation (`.rpm`) | Ghi chú |
|---|---|---|---|
| Cài đặt / gỡ gói (`dpkg` / `dnf`) | Chờ kiểm tra | Chờ kiểm tra | — |
| Tìm & cập nhật Muse CLI (`~/.local/bin/muse`, `.muse-launcher.sh`) | Chờ kiểm tra | Chờ kiểm tra | `cli-update.ts` dùng `bash` trên Linux |
| `muse serve` & chat cơ bản | Chờ kiểm tra | Chờ kiểm tra | — |
| File picker, media (ảnh/video), clipboard | Chờ kiểm tra | Chờ kiểm tra | — |
| SecretStore (`libsecret` / `safeStorage`) | Chờ kiểm tra | Chờ kiểm tra | Lưu `<XDG_CONFIG_HOME>/muse-desktop/secrets.json` |
| TempFileManager & Trash (`XDG_CACHE_HOME`, `XDG_DATA_HOME`) | Chờ kiểm tra | Chờ kiểm tra | `app-paths.ts` |
| Docker runtime (`docker exec -i`) | Chờ kiểm tra | Chờ kiểm tra | — |
| CI headless (`ubuntu-latest` + `xvfb-run`) | Đã cấu hình | — | `.github/workflows/ci.yml` |
