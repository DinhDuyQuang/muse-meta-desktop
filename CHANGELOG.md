# Nhật ký thay đổi

Ghi chú của các bản trước 0.5.0: xem mục Releases trên GitHub.

## 0.5.0 (22/12/2026)

Bản đầu tiên của kế hoạch v0.5 → v0.11 (Phase 0: tương thích và an toàn). Đã kiểm thử với Muse Code CLI 1.5.1, vẫn hỗ trợ từ 1.4.28.

### Hạn mức trong khung chat

- Vòng tròn hạn mức nằm cạnh nút Gửi: hiện % của khối gần chạm hạn mức nhất (5 giờ hoặc tuần), đổi màu ở 70 % và 90 %.
- Di chuột lên vòng tròn để xem nhanh, bấm (hoặc gõ `/usage`) để ghim popover: khối 5 giờ và tuần, giờ đặt lại theo múi giờ của bạn (kèm UTC±hh:mm), thời điểm lấy số liệu, nhãn "Dữ liệu cũ", nút Làm mới. Esc hoặc bấm ra ngoài để đóng.
- Bỏ panel Usage ở sidebar phải, nút đồng hồ và thanh "5h/Tuần" trên header. Token, chi phí và ngữ cảnh của session chuyển sang bảng Trạng thái.
- Số liệu đúng như Muse CLI trả: % trên 100 không bị cắt, tên gói lấy `tierName`, tài khoản không có gói hiện "không có gói" thay vì "chưa có số liệu", lỗi mạng và giới hạn tần suất có thông báo riêng. Sửa lỗi hiện "1 giờ 60 phút".

### Kết nối ổn định hơn

- Muse CLI (`muse serve`) thoát hoặc treo thì Desktop tự kết nối lại sau 1, 2, 4, 8, 16, 30 giây (tối đa 6 lần). Thanh "Mất kết nối với Muse CLI. Đang kết nối lại" có đếm ngược và nút "Kết nối lại ngay".
- Desktop không tự gửi lại yêu cầu nào. Lệnh đang chờ lúc mất kết nối được báo "không rõ kết quả"; prompt chưa gửi được nằm lại trong khung soạn. Khi kết nối lại xong, các tab đang mở được đọc lại để hiện đúng những gì CLI đã ghi.
- Kiểm tra định kỳ khi rảnh (không dùng model, không tốn hạn mức) để phát hiện CLI bị treo.
- Token, mật khẩu, header `Authorization` và các secret khác bị che trong nhật ký, stderr và thông báo lỗi.

### Quyền và an toàn

- Cài đặt ▸ **Quyền & Sandbox**: trạng thái sandbox, tin cậy dự án, phê duyệt, mạng trong sandbox theo runtime, và bảng theo từng dự án đã ghim.
- Mọi thay đổi mở rộng quyền đều hỏi xác nhận. Tắt sandbox và bật "Tự động cho phép" phải tick ô "Tôi hiểu rủi ro…". Thu hẹp quyền áp dụng ngay.
- Một hộp thoại xác nhận chung cho cài skill/MCP/plugin, xoá session, cập nhật CLI, mở terminal, đổi runtime: hiện nguồn, phiên bản, quyền, cảnh báo và thay đổi (secret đã che). Hộp thoại hiện chồng lên Cài đặt nên không mất tiến trình đang cài.
- Nhật ký kiểm toán ở `%LOCALAPPDATA%\Muse Desktop\data\audit\audit.jsonl` (đã che secret, xoay vòng 5 file × 1 MB), xem ở Cài đặt ▸ Chẩn đoán ▸ Nhật ký kiểm toán.
- Chuyển dữ liệu từ `desktop-prefs.json` cũ giữ nguyên lựa chọn tin cậy và sandbox đã lưu (0.4 ép về "tin cậy mọi dự án, tắt sandbox"). Mặc định của bản cài mới không đổi.

### Tương thích Muse CLI

- Cài đặt ▸ Chẩn đoán hiện phiên bản CLI, phiên bản tối thiểu (1.4.28) và đã kiểm thử (1.5.1), quyền được cấp và bảng "Phương thức bị tắt" kèm lý do.
- Chức năng CLI không hỗ trợ (CLI cũ hơn, thiếu quyền, hoặc CLI trả "không có phương thức này") bị tắt kèm lý do: Rẽ nhánh, Side chat, Đổi tên session, Gửi phản hồi, lệnh `!` shell.
- Field hoặc event lạ từ CLI bản mới không làm hỏng khung chat.

### Workflows

- Cài đặt ▸ Chẩn đoán ▸ **Workflows**: workflow engine có khả dụng không và vì sao (chế độ `run.workflow_trigger_mode`, các method `workflow/*`). Màn hình Workflows báo lý do khi workflow tắt hoặc không khả dụng; Desktop không tạo workflow giả.
- Tạm dừng và Huỷ không còn để CLI tự chạy tiếp lượt bị gián đoạn (không dùng model).
- Bỏ qua/Chạy lại bước kiểm lại lần chạy hiện tại ngay trước khi gửi; run không có id riêng không còn nút điều khiển; run của session chưa nạp có nhãn "Chưa nạp".

### Sửa lỗi

- Sự kiện bị thiếu (`view/gap`) được lấp đúng thứ tự: thẻ workflow không còn kẹt "đang chạy", chữ không bị lặp, thẻ phê duyệt đang chờ không biến mất khi đọc lại session.

### Cho nhà phát triển

- `npm test` (Vitest, 466 test) và `npm run e2e` (Playwright `_electron`, 10 test, provider `echo` của CLI, không tốn hạn mức). `npm run smoke` hoạt động lại.
- `src/shared/msp/msp.d.ts` sinh từ CLI 1.5.1, có header phiên bản. `npm run msp:diff` so sánh schema; ma trận tương thích ở [docs/cli-compat.md](docs/cli-compat.md).

### Đã biết

- Điều khiển workflow (tạm dừng, tiếp tục, huỷ, chạy lại, phục hồi sau khi CLI khởi động lại) mới kiểm thử bằng unit test và host `echo`, chưa chạy với workflow thật của Muse CLI.
- Máy kiểm thử chưa nhận được số liệu hạn mức từ máy chủ (`server_sent_no_usage`); hiển thị khi có số liệu được kiểm tra bằng dữ liệu mẫu theo schema của CLI.
