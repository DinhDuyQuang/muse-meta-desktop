# Tiến độ Muse Desktop v0.5 → v0.11

> Quy trình: xem mục "Quy trình chạy tiếp" trong [plan.md](plan.md). Cập nhật file này trong cùng commit với code của task.

- **Nhánh:** `feat/muse-v0.5-upgrade` (base `main` @ `1a33bc2`, 0.4.4)
- **Task hiện tại:** 2
- **Trạng thái:** Task 1 xong, sẵn sàng bắt đầu Task 2
- **Commit cuối:** Task 1 (xem bảng)

## Đang dở

(trống)

## Chờ người dùng

- Task 7: đồng ý chạy thử workflow thật với CLI (tốn quota) — hỏi khi tới Task 7.
- Task 29, 34: đồng ý chạy benchmark token (tốn quota) — hỏi khi tới.
- Task 37: đăng ký GitHub OAuth App (callback `http://127.0.0.1/callback`, bật Device Flow), nhập Client ID/Secret vào Settings ▸ Bí mật.
- Task 39: đăng ký app Sign in with Vercel, nhập Client ID.
- Task 52, 54: duyệt preview ảnh nền và cursor trước khi đặt mặc định.
- Task 51, 56: kiểm thử trên server Ubuntu thật và máy ảo Linux.

## Bảng task

| # | Task | Phase | Trạng thái | Commit | Ghi chú kiểm thử |
|---|---|---|---|---|---|
| 0 | Nhánh và tài liệu kế hoạch | 0 | done | (commit này) | — |
| 1 | Hạ tầng kiểm thử | 0 | done | (commit "feat: Vitest + Playwright test infrastructure") | `npm test`: 7 file, 296 test pass (toàn bộ kiểm tra cũ của `check-units.mjs`); `npm run e2e`: 1 pass (host `ready`, `muse serve --provider echo`, `museHome` trong data home tạm); `npm run smoke`: pass (CLI 1.5.1); `npm run build`: pass |
| 2 | Khảo sát CLI 1.5.0, ma trận tương thích | 0 | todo | | |
| 3 | Registry capability, chặn method không hỗ trợ | 0 | todo | | |
| 4 | Host ổn định (reconnect, heartbeat, redact) | 0 | todo | | |
| 5 | Nền tảng bảo mật, an toàn extension | 0 | todo | | |
| 6 | Usage đúng + UsageRing trong khung chat | 0 | todo | | |
| 7 | Chẩn đoán Workflows | 0 | todo | | |
| 8 | Phát hành 0.5.0 | 0 | todo | | |
| 9 | AppDataStore (SQLite) | 1 | todo | | |
| 10 | TempFileManager | 1 | todo | | |
| 11 | Home và vòng đời tab | 1 | todo | | |
| 12 | Mô hình cuộc trò chuyện (chat chung) | 1 | todo | | |
| 13 | Sidebar mới và hệ popup | 1 | todo | | |
| 14 | Thùng rác | 1 | todo | | |
| 15 | Library | 1 | todo | | |
| 16 | Đính kèm lại từ Library | 1 | todo | | |
| 17 | Phân tích file đính kèm | 1 | todo | | |
| 18 | Trang Storage | 1 | todo | | |
| 19 | Phát hành 0.6.0 | 1 | todo | | |
| 20 | Design tokens và mật độ | 2 | todo | | |
| 21 | Markdown renderer | 2 | todo | | |
| 22 | Context menu | 2 | todo | | |
| 23 | Xem và sửa ảnh | 2 | todo | | |
| 24 | Artifact do CLI tạo | 2 | todo | | |
| 25 | Mascot | 2 | todo | | |
| 26 | Right Sidebar: Cây thư mục / Thay đổi | 2 | todo | | |
| 27 | Diff Viewer | 2 | todo | | |
| 28 | Phát hành 0.7.0 | 2 | todo | | |
| 29 | Đo lường token, benchmark | 3 | todo | | |
| 30 | ContextComposer, Cá nhân hoá | 3 | todo | | |
| 31 | Memory | 3 | todo | | |
| 32 | RAG | 3 | todo | | |
| 33 | Quản lý cache | 3 | todo | | |
| 34 | Tối ưu token, so sánh baseline | 3 | todo | | |
| 35 | Phát hành 0.8.0 | 3 | todo | | |
| 36 | SecretStore (secrets.json) và khung tích hợp | 4 | todo | | |
| 37 | Kết nối GitHub | 4 | todo | | |
| 38 | Quản lý GitHub | 4 | todo | | |
| 39 | Vercel | 4 | todo | | |
| 40 | Catalog Plugins | 4 | todo | | |
| 41 | Catalog MCP | 4 | todo | | |
| 42 | Hook recipes | 4 | todo | | |
| 43 | Telegram worker (Windows) | 4 | todo | | |
| 44 | Telegram MCP tuỳ chọn | 4 | todo | | |
| 45 | Phát hành 0.9.0 | 4 | todo | | |
| 46 | Tách lớp Transport | 5 | todo | | |
| 47 | Gateway trong muse-host | 5 | todo | | |
| 48 | Kết nối Remote từ Desktop | 5 | todo | | |
| 49 | Telegram worker trên server | 5 | todo | | |
| 50 | Pipeline Runner | 5 | todo | | |
| 51 | Gói .deb muse-host, phát hành 0.10.0 | 5 | todo | | |
| 52 | Ảnh nền | 6 | todo | | |
| 53 | Font theo khu vực | 6 | todo | | |
| 54 | Bộ cursor | 6 | todo | | |
| 55 | Bản build Linux | 6 | todo | | |
| 56 | Kiểm thử Linux, phát hành 0.11.0 | 6 | todo | | |

## Nhật ký quyết định

- Tài liệu kế hoạch đặt ở `docs/plan-v0.5/` vì `.agents/` bị loại bằng `.git/info/exclude` trên máy dev.
- Tag phát hành gắn trên nhánh `feat/muse-v0.5-upgrade`; GitHub release dạng `--prerelease` cho tới khi người dùng cho đánh dấu latest hoặc merge `main`.
- Task 1: Vitest 5.1.2, Playwright 1.66.1, jsdom 31.3.0, @testing-library/react 16.3.3 (+ @testing-library/dom 10.4.2, peer bắt buộc), ghim phiên bản chính xác. Test nằm ở `tests/unit` (môi trường `node`, file component tự bật `jsdom`) và `tests/e2e`; `npm run typecheck` kiểm tra cả `tsconfig.test.json`. `scripts/check-units.mjs` bị xoá, `npm run check` và `npm test` cùng chạy `vitest run`. `npm run e2e` build main + renderer (không typecheck) rồi chạy Playwright, một worker. `npm run smoke` dùng `scripts/smoke-msp.mjs` mới (chỉ CLI local, không Docker).
- Với `--provider echo`, `model/list` trả `providerId: "meta"` và `models: []`, nên E2E không chứng minh provider echo qua `model/list`. E2E kiểm tra command line của tiến trình con `muse serve` (lấy pid main bằng `app.evaluate(() => process.pid)`, vì `app.process()` là tiến trình bọc) và `initialize.museHome` nằm trong data home tạm.
- **Dữ kiện CLI (cho Task 2):** máy dev hiện chạy Muse CLI **1.5.1** (`muse-bin-1.5.1-R11278.1.exe`, kênh `muse-stable`, `serverInfo.version` 1.5.1, schema `compatibilityEpoch: 2`), không phải 1.5.0 như kế hoạch ghi. Task 2 khảo sát bản đang cài và ghi vào `docs/cli-compat.md`.
- Máy dev: các memory nêu ở bước 3 của "Quy trình chạy tiếp" không có file trên máy; dùng ghi chú shell trong brief. Lệnh `execute_pwsh` chạy foreground hay mất output và chạy lệch thứ tự; chạy lệnh dài bằng tiến trình nền, ghi log ra `%TEMP%` (runner node trong `.agents/`, không commit) rồi đọc file.
