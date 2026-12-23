# Hướng dẫn cài đặt và vận hành `muse-host`

`muse-host` là daemon chạy trên máy chủ Ubuntu/Debian (hoặc Windows để dev) cung cấp WSS Gateway cho Muse Desktop Remote, Telegram worker chạy 24/7, và Pipeline runner.

## Cài đặt gói `.deb` (Ubuntu / Debian)

1. Build bundle và đóng gói bằng `nfpm`:
   ```bash
   npm run build:main
   nfpm pkg --config packages/muse-host/packaging/nfpm.yaml --packager deb
   sudo dpkg -i muse-host_0.10.0_amd64.deb
   ```
2. Khởi tạo chứng chỉ self-signed và thư mục dự án được phép (`allowedRoots`):
   ```bash
   sudo -u muse-host muse-host init --data /var/lib/muse-host --roots /srv/projects --port 7433
   ```
   Lệnh này in ra **SHA-256 fingerprint** của chứng chỉ TLS để đối chiếu khi kết nối từ Muse Desktop.
3. (Tuỳ chọn) Lưu Telegram Bot Token vào secret store được mã hoá (`0600`):
   ```bash
   sudo -u muse-host muse-host secret add --data /var/lib/muse-host telegram.botToken "<TOKEN>"
   ```
4. Bật và chạy systemd service:
   ```bash
   sudo systemctl enable --now muse-host
   sudo systemctl status muse-host
   ```

## Ghép nối với Muse Desktop

1. Trên máy chủ, tạo mã ghép nối 6 số (hạn 5 phút):
   ```bash
   sudo -u muse-host muse-host pair --data /var/lib/muse-host
   ```
2. Trên Muse Desktop: mở **Cài đặt ▸ Runtime**, chọn **Remote**, nhập `IP:7433` → **Kiểm tra** → đối chiếu **SHA-256 Fingerprint** → nhập mã 6 số → **Kết nối**.
