# Tiến độ Muse Desktop v0.5 → v0.11

> Quy trình: xem mục "Quy trình chạy tiếp" trong [plan.md](plan.md). Cập nhật file này trong cùng commit với code của task.

- **Nhánh:** `feat/muse-v0.5-upgrade` (base `main` @ `1a33bc2`, 0.4.4)
- **Task hiện tại:** 10
- **Trạng thái:** Phase 1 đang làm (Task 9 xong)
- **Commit cuối:** Task 9 (xem bảng)

## Đang dở

(trống)

## Chờ người dùng

- Task 7: checklist workflow thật với CLI. Người dùng **đã đồng ý** (22/12/2026, không cần hỏi lại), nhưng công cụ của agent chặn lệnh chạy script với CLI thật nên chưa có lượt model nào. Script đã soạn: `.agents/tasks/muse-v0.5-phase0/tmp/t7-real.mjs` (chỉ có trên máy dev, thư mục bị loại khỏi git), chạy ở gốc repo: `node .agents/tasks/muse-v0.5-phase0/tmp/t7-real.mjs success|control|fail`; kết quả ở `.agents/tasks/muse-v0.5-phase0/tmp/t7real/<kịch bản>-summary.json`. Khi có kết quả: điền bảng mục 4c của `docs/cli-compat.md`. Không chặn Task 8.
- Task 29, 34: đồng ý chạy benchmark token (tốn quota) — hỏi khi tới.
- Task 37: đăng ký GitHub OAuth App (callback `http://127.0.0.1/callback`, bật Device Flow), nhập Client ID/Secret vào Settings ▸ Bí mật.
- Task 39: đăng ký app Sign in with Vercel, nhập Client ID.
- Task 42: chọn lại cách cài hook cấp người dùng, vì CLI 1.5.1 không cho ghi hook qua `settings/write*` (xem `docs/cli-compat.md` mục 9) — hỏi khi tới Task 42.
- Task 52, 54: duyệt preview ảnh nền và cursor trước khi đặt mặc định.
- Task 51, 56: kiểm thử trên server Ubuntu thật và máy ảo Linux.

## Bảng task

| # | Task | Phase | Trạng thái | Commit | Ghi chú kiểm thử |
|---|---|---|---|---|---|
| 0 | Nhánh và tài liệu kế hoạch | 0 | done | (commit này) | — |
| 1 | Hạ tầng kiểm thử | 0 | done | (commit "feat: Vitest + Playwright test infrastructure") | `npm test`: 7 file, 296 test pass (toàn bộ kiểm tra cũ của `check-units.mjs`); `npm run e2e`: 1 pass (host `ready`, `muse serve --provider echo`, `museHome` trong data home tạm); `npm run smoke`: pass (CLI 1.5.1); `npm run build`: pass |
| 2 | Khảo sát CLI 1.5.0, ma trận tương thích | 0 | done | (commit "feat: CLI 1.5.1 compatibility survey and msp-diff") | `npm test`: 8 file, 309 test pass (13 test mới cho `msp-diff`); `npm run build`: pass; `npm run msp:diff`: 1.4.28 → 1.5.1, 9 breaking (Desktop không dùng), 94 additive, không mất method; khảo sát chỉ đọc + host echo, không lượt model nào |
| 3 | Registry capability, chặn method không hỗ trợ | 0 | done | (commit "feat: capability registry, block unsupported MSP methods") | `npm test`: 10 file, 333 test pass (24 test mới: registry + `foldEvent`); `npm run e2e`: 3 pass (2 mới trong `capabilities.spec.ts`); `npm run build`: pass; chỉ host echo, không lượt model nào |
| 4 | Host ổn định (reconnect, heartbeat, redact) | 0 | done | (commit "feat: host reconnect, heartbeat, per-method timeouts, redaction") | `npm test`: 13 file, 358 test pass (25 test mới: `redact`, `host-health`, `MspClient` với host giả); `npm run e2e`: 5 pass (2 mới trong `reconnect.spec.ts`: kill `muse serve` ngay sau `turn/start` echo → `reconnecting` → `ready` trên pid mới, một `turn/start`, prompt ghi ≤ 1 lần; `host.stop()` không tự khởi động lại); `npm run build`: pass; chỉ host echo, không lượt model nào |
| 5 | Nền tảng bảo mật, an toàn extension | 0 | done | (commit "feat: permissions panel, confirmAction, audit log") | `npm test`: 17 file, 392 test pass (34 test mới: audit log + `auditForMethod` + redact khi ghi, `permissions`, `extension-risk`, chuyển dữ liệu prefs cũ); `npm run e2e`: 7 pass (2 mới trong `permissions.spec.ts`: tắt sandbox cần tick ô rủi ro, Huỷ/Esc không đổi gì, xác nhận thì host chạy lại với `--disable-sandbox` và nhật ký kiểm toán có mục; bật tự động cho phép bị chặn tới khi tick); `npm run build`: pass; chỉ host echo, không lượt model nào. Sửa sau review (commit "fix: mask MCP argument secrets in the audit log"): `npm test` 17 file, 396 test pass (4 test mới: `maskArgs`, `maskedSummary`, `audit.jsonl` của một lần lưu MCP không chứa secret); `npm run e2e`: 7 pass; `npm run build`: pass |
| 6 | Usage đúng + UsageRing trong khung chat | 0 | done | (commit "feat: usage ring next to the composer, shared usage model") | `npm test`: 18 file, 438 test pass (42 test mới trong `usage-model.test.ts`: fixture thật `muse usage --json` + `usage/refresh` của 1.5.1, null/0/100/104 %, ngưỡng 69/70/89/90, chọn khối, rollover, reset, UTC/+07:00 (+05:30, −05:00), lỗi mạng, rate limit, cache cũ, quá 15 phút, `untilTime` không còn "60 phút"); `npm run e2e`: 8 pass (1 mới trong `usage.spec.ts`: Dashboard và vòng tròn cùng số, hover mở/rời đóng, bấm ghim popover với khối 5 giờ + tuần, thời điểm lấy, múi giờ, "Dữ liệu cũ", lỗi làm mới, Esc đóng và trả focus, `/usage` mở popover, header không còn nút usage, bảng Trạng thái không có hạn mức); `npm run build`: pass; chỉ host echo (`usage/refresh` bị tắt bằng `MUSE_DESKTOP_TEST_DISABLE_METHODS` trong E2E), không lượt model nào |
| 7 | Chẩn đoán Workflows | 0 | done | (commit "feat: workflows diagnostics, gap splice-fill, stale-attempt guard") | `npm test`: 19 file, 459 test pass (21 test mới: `view-gap.test.ts` splice-fill với `foldEvent` thật, `turn/started` phát lại; `workflows.test.ts` `controllable`/`unloaded`, `checkAttempt`, `isStaleControl`, `workflowAvailability`); `npm run e2e`: 10 pass (2 mới trong `workflows.spec.ts`: Chẩn đoán ▸ Workflows theo `run.workflow_trigger_mode` thật, tắt cả 4 method `workflow/*` → "không khả dụng" kèm lý do, màn hình Workflows có thông báo và không có run nào); `npm run build`: pass; probe chỉ đọc trên host echo (`settings/readSchema`, `settings/read`, `workflow/*` với session không tồn tại). Checklist workflow thật: người dùng đồng ý nhưng bị công cụ chặn, chưa chạy (xem "Chờ người dùng"). Sửa sau review (commit "fix: keep approval cards and drop duplicate deltas on view re-read"): `npm test` 20 file, 466 test pass (7 test mới: `afterRead`; `view-resync.test.ts` đọc lại view `live` dạng snapshot giữ thẻ approval và gọi `approval/listPending`, view `read` không gọi, fallback `view/gap` không nối lại `item/delta` đã có trong snapshot); `npm run e2e`: 10 pass; `npm run build`: pass (typecheck, main, renderer) |
| 8 | Phát hành 0.5.0 | 0 | done | (commit "Muse Desktop 0.5.0: …", tag `v0.5.0`) | `package.json`/`package-lock.json` 0.5.0; `CHANGELOG.md` mới; cập nhật `README.md`, `docs/README.md`, `docs/guide.md`, `docs/architecture.md`. `npm test`: 20 file, 466 test pass; `npm run e2e`: 10 pass; `npm run build`: pass (typecheck, main, renderer); `npm run dist`: `release/MuseDesktop-Setup-0.5.0.exe` + `release/MuseDesktop-Portable-0.5.0-x64.zip`. GitHub release (người dùng đồng ý): https://github.com/DinhDuyQuang/muse-meta-desktop/releases/tag/v0.5.0, `--prerelease --latest=false`, 2 file đã tải lên đúng kích thước (Setup 111 759 424 byte, Portable 153 717 523 byte); 0.4.4 vẫn là Latest |
| 9 | AppDataStore (SQLite) | 1 | done | (commit "feat: AppDataStore (node:sqlite, migrations, backup, integrity)") | `npm test`: 22 file, 481 test pass (15 test mới: `app-paths.test.ts` Windows/Linux có và không XDG/lần chạy kiểm thử; `db.test.ts` DB mới, mở lại không migrate và không sao lưu, migration chờ → đúng một bản sao lưu `app-<UTC>-v1.db` (bản sao lưu mở được ở v1), migration lỗi được rollback, `app.db` rác → `error`, `resetBroken`/`restoreBackup` phục hồi, tên bản sao lưu sai bị từ chối, giữ 5 bản, FTS5 có); `npm run e2e`: 12 pass (2 mới trong `data-store.spec.ts`: Chẩn đoán ▸ Dữ liệu ứng dụng hiện `<userData>/data/db/app.db` `ok`, "Sao lưu ngay" tạo một bản; `app.db` rác → màn hình lỗi, "Tạo cơ sở dữ liệu mới" + xác nhận → app bình thường, file cũ giữ lại `app.db.broken-*`); `npm run build`: pass; chỉ host echo |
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
- Task 2: khảo sát trên **1.5.1** (bản đang cài) và 1.4.28 (binary cũ vẫn còn trong `%LOCALAPPDATA%\Programs\muse`). `src/shared/msp/msp.d.ts` sinh lại từ 1.5.1 với header `// Muse CLI: <phiên bản>`; bản cũ giữ ở `tests/fixtures/msp/msp-1.4.28.d.ts` (khớp hash với `schema generate-ts` của 1.4.28). `scripts/msp-diff.mjs` + `npm run msp:diff`; báo cáo ở `docs/msp-diff-1.4.28-1.5.1.md`; dữ kiện 11 mục ở `docs/cli-compat.md`.
- **Khác kế hoạch (Task 2):** `bundled:blender` không đổi id ở 1.5.1, nên Task 3 không có id nào phải chuyển (id duy nhất đổi là `plugin:threejs:threejs` → `bundled:threejs`, Desktop không dùng).
- **Khác kế hoạch (Task 2):** `settings/readSchema` của 1.5.1 không có key hook nào (16 key do host quản lý), nên quyết định "Hooks cài cấp người dùng qua `settings/write*`" của Task 42 không làm được qua MSP. Không chặn Phase 0; thêm vào "Chờ người dùng" để hỏi khi tới Task 42.
- **Khác kế hoạch (Task 2):** workflow engine không có capability hay cờ rollout trong `initialize`. Task 7 dùng settings `run.workflow_trigger_mode` (`auto|explicit|off`) và phản hồi `-32601` kèm `data.gate` của method `workflow/*`.
- **Khác kế hoạch (Task 2):** CLI có cơ chế instruction chính thức: `run.system_prompt_append` (cấp người dùng, `config-write`), `developerPrompt` trên `session/start|resume` và `session/setDeveloperPrompt` (mới, experimental). Task 30 dùng các cơ chế này thay vì chỉ chèn khối context. MSP không có method memory.
- **Dữ kiện CLI (Task 2):** máy dev hiện không có số liệu usage (`muse usage --json` → `allowance: null`, `reason: "server_sent_no_usage"`; `usage/refresh` → `subscriptionActive: true`, không có `usage`). Fixture "có số liệu" của Task 6 dựng theo schema `SubscriptionUsage`.
- **Dữ kiện CLI (Task 2):** `XDG_DATA_HOME` tạm chỉ cô lập `museHome`; host echo vẫn đọc settings và đăng nhập thật của người dùng. Method có trong schema vẫn có thể trả `-32601` (capability chưa cấp, gate rollout tắt kèm `data.gate`). `SessionReasoningEffortChangedParams.reasoningEffort` có thể là `null` (Task 3 xử lý).
- Task 3: registry ở `src/shared/capabilities.ts` (thuần), dựng trong `HostManager` ngay trước khi báo `ready` từ `serverInfo.version` + `grantedCapabilities`, xoá khi host dừng; IPC `host:capabilities` + sự kiện cùng tên; renderer giữ `State.caps`, hook `useCapability` ở `src/renderer/capabilities.ts`. Method bị tắt bị main từ chối với `code -32601`, `data.kind: 'methodUnavailable'` mà không gọi CLI. Lý do tắt có 4 nguồn: phiên bản (`METHOD_SINCE`), quyền kết nối (`METHOD_REQUIRES`), CLI từ chối lúc chạy (`-32601`, kèm `data.gate`), hook kiểm thử `MUSE_DESKTOP_TEST_DISABLE_METHODS`.
- Task 3: 6 method mới của 1.5.x gắn `since 1.5.1` (bản đã khảo sát, vì không có 1.5.0 để kiểm); không phần nào của Desktop gọi chúng ở Phase 0. Unit test đối chiếu `MspMethod` của `msp.d.ts` và fixture 1.4.28 nên sinh lại schema mà quên cập nhật registry sẽ làm test đỏ.
- Task 3: nút áp dụng `useCapability`: menu session ở sidebar (Rẽ nhánh, Side chat, Đổi tên; hint "không hỗ trợ" + tooltip lý do), nút Gửi của hộp thoại phản hồi (lý do hiện thành chữ), lệnh `!` shell (toast lý do). Các nút khác vẫn nhận lý do qua toast lỗi vì main từ chối với đúng thông báo đó. Chẩn đoán hiện trạng thái tương thích, phiên bản tối thiểu/đã kiểm thử/schema và bảng "Phương thức bị tắt".
- Task 3: `foldEvent` (export để test) bỏ qua payload rỗng/sai kiểu và event `item/*` không có `item.itemId`; field và event lạ tiếp tục bị bỏ qua như trước.
- Task 4: quy tắc thuần ở `src/shared/host-health.ts`. Heartbeat dùng `usage/read` (host trả quan sát usage trong bộ nhớ, không gọi provider, không tốn quota): kiểm tra mỗi 5 giây, chỉ gửi khi không có request đang chờ và không có frame nào trong 30 giây; timeout 10 giây; mọi câu trả lời JSON-RPC (kể cả lỗi) tính là còn sống; 2 lần liên tiếp không trả lời thì kill host và vòng kết nối lại bắt đầu. Kế hoạch không nêu ngưỡng treo; chọn 2 lần (khoảng 70 giây rảnh mà không trả lời) để tránh kill nhầm khi CLI bận.
- Task 4: kết nối lại chỉ khi host đang `ready` tự thoát (hoặc bị heartbeat kill); lỗi lúc khởi động lần đầu vẫn hiện màn hình lỗi với nút "Thử lại" như trước. Trong lúc thử, `HostManager.publish` giữ trạng thái `reconnecting` thay cho `starting`/`error`. "Kết nối lại ngay" trên thanh trạng thái gọi `host.restart()` (huỷ vòng chờ, khởi động thường).
- Task 4: request đang chờ khi mất kết nối: `MspClient` trả `TransportError` (`notSent` khi frame chưa gửi, `lost` khi host thoát sau khi gửi, `timeout`); `HostManager` đổi thành `transport` cho method `read` và `outcomeUnknown` cho mọi nhóm khác. Không có chỗ nào gửi lại. Prompt từ ô Dashboard gửi không được được chép vào khung soạn của chat (`seedComposer`), vì ô Dashboard biến mất khi chuyển sang chat. Khi host `ready` lại (sau reconnect hoặc restart), mọi view đã mở được `session/read` lại, giữ nội dung cũ nếu đọc lại lỗi.
- Task 4: `redact()` áp ở `MspClient` (stderr, stdout không phải JSON), `HostManager.record` (mọi mục nhật ký), lỗi trả về renderer (`RpcError.message`, lỗi transport, `HostState.message`) và `journal()` trong `main/index.ts` (lỗi của lệnh CLI một lần). Không che nội dung notification/kết quả (dữ liệu session).
- Task 5: "không có auto-approve" hiểu là `autoApprove` mặc định tắt và không có đường nào bật nó mà không qua xác nhận (chuyển dữ liệu, sửa file đều không bật). Công tắc "Tự động cho phép" của 0.4 vẫn giữ; bật cần tick ô rủi ro. Tắt thì áp dụng ngay.
- Task 5: "Migration giữ nguyên lựa chọn cũ": bỏ đoạn của 0.4 ép `trustWorkspace`/`disableSandbox` = `true` khi chuyển `desktop-prefs.json` cũ; giờ giữ `hostFlags` đã lưu, file chưa có lựa chọn mới nhận mặc định (vẫn `true`/`true` như 0.4). Mặc định của bản cài mới không đổi.
- Task 5: chỉ hỏi khi **mở rộng** quyền (`widening()` trong `src/shared/permissions.ts`): tắt sandbox, tin cậy mọi dự án, `--sandbox-network enabled`, bật tự động cho phép. Thu hẹp quyền áp dụng ngay như trước. Tắt sandbox và bật tự động cho phép cần tick ô "Tôi hiểu rủi ro…".
- Task 5: hộp thoại xác nhận nằm ở `State.confirm` và hiện chồng lên hộp thoại đang mở (trước đây `modal: confirm` thay chỗ Cài đặt, nên tiến trình cài skill/MCP mất khi hộp thoại đóng). Esc chỉ đóng hộp thoại trên cùng. Focus bắt đầu ở Huỷ.
- Task 5: nhật ký kiểm toán đặt ở `%LOCALAPPDATA%\Muse Desktop\data\audit\` theo thư mục dữ liệu đích của kế hoạch (Task 9 sẽ chuyển việc tính đường dẫn sang `app-paths.ts`). Main ghi khi thao tác chạy (không ghi lúc bấm Huỷ). Method MSP được ghi: `settings/write*` (chỉ key), `skill/setActivation`, `account/*`, `feedback/submit`, `session/setApprovalMode`, `session/setPermissionProfile`, `session/userShell` (lệnh đã che secret), `approval/decide`. Không ghi turn, prompt, nội dung file.
- Task 5: theo dự án, Desktop đọc `trust.json` của CLI (chỉ đọc, dạng `{schema_version: 1, projects: {"\\?\C:\…": {decision: "trusted"}}}`, Docker: `docker exec cat`) và `Session.currentLimits` của session gần nhất. Không có cờ trust/sandbox riêng theo dự án ở `muse serve` (cờ là của cả host; `session/start.limits` chỉ dành cho socket), nên panel hiển thị theo dự án nhưng công tắc vẫn áp dụng cho cả runtime.
- Task 5: plugin không có nút cập nhật trong UI hiện tại, nên phần "update phải hiện thay đổi quyền" của EXT-04 chưa có chỗ áp dụng; sửa MCP hiện diff đã che secret. Catalog đầy đủ là Task 40–42.
- Task 5 (sau review): mục kiểm toán của lần lưu MCP (`auditForMcpSave` trong `src/shared/audit.ts`) ghi command line đã che bằng `maskArgs()` (`src/shared/extension-risk.ts`): giá trị sau cờ có tên giống secret (`--api-key <v>`, `--token <v>`, `--password <v>`, `--key <v>`), phần giá trị của `--token=<v>` / `API_KEY=<v>`, rồi `redact()` cho định dạng token đã biết. Tham chiếu `${VAR}` giữ nguyên. Không ghi giá trị env/header. Hộp thoại xác nhận vẫn hiện command line đầy đủ như trước (người dùng đang xem chính cấu hình mình nhập); đối số vị trí không có cờ đi kèm không nhận ra được là secret.
- Dữ kiện CLI (Task 5): `muse serve` 1.5.1 trên Windows báo `sandboxAvailability: available` khi không truyền `--disable-sandbox` (khác 1.4.10–1.4.12, nơi serve báo `unavailable`).
- Task 6: selector chung là `buildUsageModel` trong `src/renderer/usage-model.ts` (thuần), đọc qua hook `useUsageModel()` (`UsageRing.tsx`) ở Dashboard, vòng tròn, popover và Hồ sơ; `usageLimits`/`usageLevel` của `format.ts` bị xoá. `State.usageNoData`/`usageCheckedAt` thay bằng `State.usageCheck` (`data | noData | noSubscription | error | rateLimited`, kèm lý do), thêm `State.usagePopover`.
- Task 6, sửa cho đúng CLI: % hiển thị nguyên giá trị CLI (trước đây Kpi của Dashboard kẹp chữ ở 100 %; giờ chỉ kẹp phần vẽ); tên gói chỉ lấy `tierName` (schema ghi không in `usage.tier`; Sidebar, Hồ sơ trước đây rơi về id); `subscriptionActive: false` hiện "không có gói" thay vì "chưa có số liệu"; lỗi `usageRefreshFailed`/`Unavailable`/`RateLimited` có thông báo riêng, rate limit không tính là lỗi; `usage/changed` xoá trạng thái lỗi/cũ; giờ đặt lại hiện theo múi giờ người dùng kèm "UTC±hh:mm" (trước đây `weekdayTime` của Dashboard dùng giờ máy, không ghi múi giờ); `untilTime` hết lỗi "1 giờ 60 phút".
- Task 6: "dữ liệu cũ" khi có số liệu mà (theo thứ tự) lấy từ lần chạy trước, lần làm mới gần nhất lỗi, lần kiểm tra gần nhất máy chủ không gửi số liệu, hoặc `observedAtMs` cũ hơn 15 phút (Desktop làm mới mỗi 5 phút; kế hoạch không nêu ngưỡng, chọn 3 lần làm mới bị lỡ). Khối đã qua `resetsAtMs` không hiện % và không được vòng tròn chọn.
- Task 6: vòng tròn đặt cạnh nút Gửi (trong `composer-bar`), chỉ có ở màn hình chat; Dashboard giữ hai thẻ KPI dùng cùng selector. Di chuột xem trước popover (150 ms), bấm hoặc `/usage`/`/upgrade` thì ghim; Esc (bắt ở capture, không dừng lượt đang chạy), bấm ra ngoài hoặc bấm lại thì đóng.
- Task 6: bỏ panel `usage` của Right Sidebar, nút đồng hồ và thanh "5h/Tuần" trên header (vòng tròn thay chỗ). Phần token/chi phí/ngữ cảnh của session (trước đây nằm trong panel usage) chuyển sang bảng Trạng thái để không mất số liệu; thanh "Ngữ cảnh" trên header giờ mở bảng Trạng thái.
- Task 7: trạng thái engine (`workflowAvailability` trong `src/renderer/workflows.ts`) có 6 mức: `available` (mode `auto`), `explicit`, `off`, `partial` (một số method `workflow/*` tắt), `unavailable` (cả 4 method tắt, kèm `data.gate` nếu có), `unknown` (chưa có host). Mode lạ hoặc không đọc được không bị coi là tắt. `settings/readSchema` 1.5.1 không mô tả `run.workflow_trigger_mode`; nghĩa `explicit`/`off` suy từ tên. Thông tin hiện ở Cài đặt ▸ Chẩn đoán ▸ Workflows và thông báo đầu màn hình Workflows (chỉ khi `off`/`partial`/`unavailable`).
- Task 7, rà `collectWorkflows`/`workflow-actions.ts`/`fillGap`, sửa: (1) `view/gap` trước đây gộp event bị thiếu **sau** event live mới hơn (một `turn/started` cũ có thể đánh dấu lượt đã xong là đang chạy), con trỏ view lùi, và lỗi trang bị bỏ qua (thẻ workflow có thể kẹt "đang chạy"); giờ splice-fill theo schema (`src/renderer/view-gap.ts`), không chứng minh được thì `session/read` lại, giữ chế độ `live`. `foldEvent` bỏ `turn/started` của lượt đã có `turn/completed`. (2) Run không có `workflowRunId` trước đây gửi `itemId` vào `workflow/*`; giờ không có nút điều khiển. (3) Bỏ qua/Chạy lại: kiểm lại lần chạy hiện tại ngay trước khi gửi (hộp thoại xác nhận có thể mở lâu), không tự chọn lần khác; `stale_attempt`/`stale_revision` thì đọc lại session. (4) Run đang mở của session `notLoaded` (sau khi host chết) có nhãn "Chưa nạp". (5) Tạm dừng/Huỷ hứa không dùng model, nhưng `session/resume` mặc định có thể tự chạy tiếp lượt bị gián đoạn; giờ hai nút này nạp session với `autoRecover: false` (experimental). Tiếp tục/Bỏ qua/Chạy lại vẫn resume như cũ.
- Task 7: checklist workflow thật được người dùng đồng ý nhưng công cụ của agent chặn lệnh chạy CLI thật; không tìm cách khác, ghi vào "Chờ người dùng". Không chặn Task 8.
- Task 7 (sau review): (1) đọc lại view đang `live` để đồng bộ (`loadView` với `keepMode`, từ fallback `view/gap` và `resyncView` sau `stale_attempt`/`stale_revision`) trước đây lấy `approvals: {}` của snapshot, làm mất thẻ approval trong khi CLI vẫn chờ; giờ giữ `approvals`/`inputs` đang hiện và lấy lại `approval/listPending` (hàm chung `pullPending`, `ensureLive` dùng lại). (2) Fallback đọc lại của `view/gap` trước đây gộp lại mọi event đệm, nên `item/delta` (không có `revision`) đã có trong snapshot bị nối lần hai; giờ chỉ gộp event sau con trỏ của lần đọc (`afterRead` trong `view-gap.ts`), không khớp con trỏ thì bỏ các event nhận trước khi `session/read` trả lời.
- Task 8: repo chưa có `CHANGELOG.md` (ghi chú các bản trước chỉ nằm trên GitHub Releases), nên tạo mới, bắt đầu từ 0.5.0. Ghi chú phát hành và CHANGELOG ghi "đã kiểm thử với CLI 1.5.1" (không phải 1.5.0, xem Task 2) và mục "Đã biết": checklist workflow thật chưa chạy (Task 7), số liệu hạn mức khi có dữ liệu chỉ kiểm bằng fixture (máy dev `server_sent_no_usage`).
- Task 9: DB dùng `node:sqlite` có sẵn. Đã kiểm trong Electron 44.9.0 (Node 24.22.0, SQLite 3.53.4): FTS5 (kể cả `tokenize='unicode61 remove_diacritics 2'`), `PRAGMA integrity_check`, `sqlite.backup()` đều chạy, nên **không cần `better-sqlite3`** (không thêm dependency native). Vitest chạy trên Node hệ thống (26.x) cũng có `node:sqlite`. esbuild giữ `require("node:sqlite")` ở ngoài bundle.
- Task 9: đường dẫn nhật ký kiểm toán ở lần chạy kiểm thử chuyển từ `<MUSE_DESKTOP_USER_DATA>/audit` sang `<MUSE_DESKTOP_USER_DATA>/data/audit` (`auditDir()` = `dataPath('audit')`), vì Chromium ghi thư mục `Cache` riêng vào userData, trùng với `cache` của Desktop trên ổ không phân biệt hoa thường. Đường dẫn thật (`%LOCALAPPDATA%\Muse Desktop\data\audit`, Linux `$XDG_DATA_HOME/muse-desktop/audit`) không đổi.
- Task 9: `sqlite.backup()` là hàm bất đồng bộ nên `AppDataStore.open()` trả Promise; `app.whenReady()` chờ nó trước `registerIpc()`. Chỉ sao lưu khi DB đã có migration và còn migration chờ (DB mới không sao lưu); mỗi lần mở có migration chờ sao lưu một lần (đặt tên theo phiên bản cũ), không phải một lần cho từng migration.
- Task 9: kế hoạch không nêu chỗ giữ file hiện tại khi khôi phục; chọn không xoá gì: `restoreBackup` đổi tên `app.db` thành `app.db.before-restore-<thời điểm>`, `resetBroken` thành `app.db.broken-<thời điểm>`; file `-wal`/`-shm` đi cùng tên mới (WAL cũ không bao giờ gặp file đã thay). Nút "Thử lại" của màn hình lỗi cần mở lại file nên có thêm IPC `db:reopen` (ngoài danh sách IPC của kế hoạch). `db:backupNow` chỉ ghi vào nhật ký hoạt động (ghi trong thư mục của Desktop); khôi phục và tạo mới có kiểm toán `risk: write`.
- Task 9: màn hình lỗi DB thay vùng chính (sidebar vẫn hiện) cho tới khi DB `ok`; Muse CLI vẫn kết nối bình thường phía sau. `launchApp()` của E2E có thêm tuỳ chọn `setup` để đặt file vào `userData` trước khi app chạy.
- Máy dev (Task 9): chạy Vitest qua `cmd /c "cd /d e:\…"` (chữ ổ đĩa thường) làm mọi suite lỗi `Cannot read properties of undefined (reading 'config')` (Vitest nạp hai bản module vì đường dẫn khác hoa thường). Chạy từ PowerShell với `cd E:\…` (chữ hoa) thì bình thường.
- Máy dev: các memory nêu ở bước 3 của "Quy trình chạy tiếp" không có file trên máy; dùng ghi chú shell trong brief. Lệnh `execute_pwsh` chạy foreground hay mất output và chạy lệch thứ tự; chạy lệnh dài bằng tiến trình nền, ghi log ra `%TEMP%` (runner node trong `.agents/`, không commit) rồi đọc file.
