# Báo cáo tối ưu token và quota (Phase 3 — TOK-01)

## 1. Baseline thực tế (Task 29)

- Chạy trên **Muse Code 1.5.4** (`node scripts/bench/run.mjs --real --out docs/bench-baseline`), báo cáo chi tiết tại [bench-real.md](bench-baseline/bench-real.md):
  - **4/4 kịch bản** (`chat-explain`, `code-multiply`, `debug-edge`, `media-svg`) hoàn tất với `exitCode = 0` (21–28 giây/lượt).
  - Test gate `node test.mjs` ở `code-multiply` và `debug-edge` đạt **PASS** (100%).
  - **Giới hạn đo đạc của CLI:** `muse exec --json` ở 1.5.4 không xuất sự kiện `session/tokenUsage` ra stdout JSONL, nên cột token từ runner headless ghi `0`. Trong khi đó, khi chạy tương tác qua `muse serve` (MSP), `TelemetryStore` (`turn_telemetry` v6) ghi đầy đủ `promptTokens`, `outputTokens`, `cachedTokens`, `calls`, `durationMs` và `ttftMs` theo từng lượt.

## 2. Các biện pháp tối ưu đã triển khai trong Phase 3

| Biện pháp | Cơ chế | Tác động & Đánh đổi |
|---|---|---|
| **Hồ sơ cá nhân hoá chỉ ở lượt 1** (Task 30) | `Composer.tsx` chỉ ghép khối `Cá nhân hoá` ở lượt đầu tiên (`order.length === 0`); có chip bật/tắt và xem trước. | Tránh lặp lại toàn bộ hướng dẫn người dùng ở lượt 2, 3, … mà vẫn giữ hành vi nhất quán trong session. |
| **`ContextComposer` giới hạn ngân sách token** (Task 30) | Sắp xếp theo độ ưu tiên (`profile` → `memory` → `rag`), bỏ trùng, cắt/loại khối vượt `tokenBudget` (mặc định 1200 token). | Ngăn ngữ cảnh phình to khi người dùng có nhiều Memory hoặc kết quả RAG. Đánh đổi: khối ưu tiên thấp có thể bị cắt bớt khi ngân sách hẹp. |
| **Memory & RAG cục bộ bằng SQLite FTS5** (Task 31–32) | Tìm kiếm toàn văn (`unicode61 remove_diacritics 2`), tách biệt nghiêm ngặt theo namespace dự án, giới hạn `topK = 3` và `budgetTokens = 450`. | Không gọi model để tóm tắt/embedding; không nhồi toàn bộ lịch sử chat vào prompt; tránh trộn ngữ cảnh giữa các dự án. |
| **Tóm tắt dự án tất định & cache theo phạm vi** (Task 33) | `CacheManager` đọc cây thư mục + manifest + README để tạo `summary.json` bằng hash cục bộ, không gọi model. | Chuẩn bị tóm tắt dự án với **0 token**, phát hiện `stale` qua `inputHash`. |
| **Không gửi lại phân tích file không đổi** (Task 34) | `SentAttachmentTracker` ghi nhận `(sessionId, attachmentId, sha256:version)`; các lượt sau trong cùng session bỏ qua `<muse-desktop-analysis>` nếu file và phiên bản phân tích chưa đổi. | Giảm đáng kể prompt token khi đính kèm lại hoặc hỏi tiếp về cùng một file đã phân tích. |
| **Không việc nền dùng model** (toàn app) | Chỉ số hoá RAG, thống kê telemetry, kiểm tra sức khoẻ CLI (heartbeat `read`) và tóm tắt dự án đều chạy cục bộ không tốn model/quota. | Không phát sinh chi phí ngầm khi app đang mở hoặc ở chế độ chờ. |
