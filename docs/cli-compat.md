# Tương thích Muse CLI

Ma trận tương thích giữa Muse Desktop và Muse CLI, cùng các dữ kiện đã xác minh trên CLI thật. Cập nhật mỗi khi đổi phiên bản CLI hoặc xác minh thêm dữ kiện.

- **Khảo sát:** 22/12/2026, Phase 0 Task 2, Windows x64.
- **Phiên bản đã khảo sát:** `1.4.28-R10562.1` và `1.5.1-R11278.1` (cả hai binary có sẵn trong `%LOCALAPPDATA%\Programs\muse`; `.muse-version` trỏ tới 1.5.1, kênh `muse-stable`). Kế hoạch ghi 1.5.0, nhưng máy dev đã tự cập nhật lên **1.5.1**; mọi dữ kiện "1.5.x" dưới đây đo trên 1.5.1.
- **Cách đo:** chỉ lệnh đọc. `muse --version`, `--help` của các lệnh con, `muse skills list --json`, `muse plugins list [--json]`, `muse usage --json`, `muse schema generate-ts|generate-json-schema [--experimental]` trên cả hai binary; một host `muse serve --provider echo` với `XDG_DATA_HOME` tạm (handshake, `settings/readSchema`, `settings/read`, `usage/read`, `usage/refresh`, `hook/list`, `skill/list`, `plugin/list`, `model/list`, `permissionProfile/list`, một session echo và một turn echo, `session/read`, `session/list`). Không lượt nào dùng model.

## Ma trận

| | 1.4.28 | 1.5.1 |
|---|---|---|
| Trạng thái với Desktop 0.5 | tối thiểu hỗ trợ | đã kiểm thử |
| `serverInfo.version` | 1.4.28 | 1.5.1 |
| Schema MSP (`initialize.schema`) | v1 | v1, `compatibilityEpoch: 2` |
| Số method / notification / server request | 139 / 76 / 7 | 145 / 78 / 7 |
| Số type trong `msp.d.ts` (experimental) | 777 | 812 |
| Method bị bỏ | — | không có |
| Thay đổi breaking với Desktop | — | 9 mục trong schema, Desktop không dùng mục nào (xem dưới) |
| Cờ của `muse exec` | như 1.5.1 | không đổi so với 1.4.28 |
| Id skill `bundled:blender` | có | có, không đổi |

`src/shared/msp/msp.d.ts` hiện sinh từ 1.5.1 (dòng đầu `// Muse CLI: 1.5.1-R11278.1 …`). Bản 1.4.28 cũ được giữ nguyên byte (trừ dòng header thêm vào) ở `tests/fixtures/msp/msp-1.4.28.d.ts`; đã đối chiếu hash với `muse-bin-1.4.28 schema generate-ts --experimental`.

## Công cụ

- `npm run gen:msp`: sinh lại `msp.d.ts` từ CLI đang cài và ghi header `// Muse CLI: <phiên bản>`.
- `npm run msp:diff`: so fixture 1.4.28 với `msp.d.ts` hiện tại, in báo cáo Markdown. Thêm `-- --json` để lấy JSON, `-- --out <file>` để ghi file. Có thể gọi trực tiếp `node scripts/msp-diff.mjs <cũ.d.ts> <mới.d.ts>`.
- Phân loại của `msp-diff`: type client **gửi** (params của method, result của server request và mọi type chúng tham chiếu) breaking khi thêm field bắt buộc, field chuyển optional → required, hoặc union mất thành viên. Type client **nhận** (result của method, params của notification và server request) breaking khi mất field, field chuyển required → optional, hoặc union thêm thành viên không phải literal (ví dụ `null`). Thêm literal vào union nhận được là additive vì Desktop phải chịu được từ vựng lạ. Bỏ method/notification/type là breaking; thêm là additive. Comment bị bỏ qua.
- Báo cáo đầy đủ 1.4.28 → 1.5.1: [msp-diff-1.4.28-1.5.1.md](msp-diff-1.4.28-1.5.1.md).

## Khác biệt 1.4.28 → 1.5.1

### Method và notification mới

| Method / notification | Ghi chú | Lớp policy đề xuất cho Task 3 |
|---|---|---|
| `session/setDeveloperPrompt` | Thay developer text của một session (`mode: "replace"`), áp dụng từ turn sau; experimental | `session` |
| `session/setModelFallback` | Đặt chính sách model dự phòng cho session | `session` |
| `skill/reload` | Nạp lại catalog skill của session | `session` (chưa xác minh có ghi gì không) |
| `bundledSkills/list`, `bundledSkills/readFile` | Đọc gói skill có sẵn; cần capability `bundledSkills` | `read` |
| `plugin/marketplaceList` | Liệt kê marketplace plugin | `read` |
| notification `session/modelFallbackChanged` | Model dự phòng được dùng/đổi | — |
| notification `feedback/solicited` | CLI xin feedback | — (Desktop bỏ qua) |

### Breaking theo schema

| Mục | Ảnh hưởng tới Desktop |
|---|---|
| Bỏ `SessionStartParams.nodes`, `.defaultNode`, `SessionStartResult.nodeRoster`, `ApprovalRequestParams.node`, `Item.node`, các type `SessionStartNode*` | Desktop không dùng (đã `git grep`). |
| `SessionReasoningEffortChangedParams.reasoningEffort` có thể là `null` | `src/renderer/store.ts` (case `session/reasoningEffortChanged`) gán thẳng vào `effort`. Task 3 cần coi `null` là "mặc định". |

Typecheck (`npm run typecheck`) pass với `msp.d.ts` của 1.5.1, không cần sửa code.

### Additive đáng chú ý

- `session/list`: tham số `sort: "updated" | "created"`, kết quả có `appliedSort`, `otherWorkspacesHaveSessions`.
- `turn/start`: `clientOrigin` (`composer`), `reply` (`expected`/`optional`); `TurnInputPart.origin` (`person`/`delivery`).
- `turn/completed` và `lastTurn`: `finishReason`, `refusal` (bộ lọc an toàn).
- `session/tokenUsage`: `reportedModelId`.
- `session/resume`: `cwd`, `crashCancelledCalls`; `session/fork`: `missingInputAssets`, `unavailableInputAssets`.
- `plugin/list`: `detail` (manifest, hook, quyền, trust), `managedRosterInForce`.
- `ErrorData.nextStep`, `ErrorData.forkValidationError`.
- `CapabilityName` thêm `feedbackSolicitation`, `bundledSkills`; `SessionClosedReason` thêm `journalError`; `CompactStatus` thêm `steered`.

## Dữ kiện đã xác minh (11 mục của kế hoạch)

### 1. Trường của `session/list` dùng làm preview

- Mỗi dòng là `Session`. Trường dùng được cho preview: `title` (tiêu đề suy ra, heuristic), `firstUserPrompt` (đoạn đầu prompt đầu tiên), `name` (tên đã cấp, đổi được bằng `session/rename`). Cả ba đều optional.
- `generatedName` và `nameOrigin` **không bao giờ** có trên dòng `session/list`; chỉ `session/read` (fold) trả về.
- Đo thực tế (echo): ngay sau turn đầu, dòng `session/list` chưa có `title`/`firstUserPrompt` (index chưa kịp suy ra), còn `session/read { excludeItems: true }` đã có `title: "hello probe"`, `firstUserPrompt: "hello probe"`.
- Hệ quả cho Task 12: preview = `name ?? title ?? firstUserPrompt` từ list; thiếu thì gọi `session/read` với `excludeItems: true` (lớp `read`) và cache.

### 2. Image part của `turn/start`, đọc file ngoài workspace

- `TurnInputPart` với `type: "image"`: bắt buộc `base64Data` và `mediaType`; tuỳ chọn `width` + `height` (đi cặp), `clientRef: { name }` (experimental), `sourcePath` (experimental, đường dẫn tuyệt đối trên máy host, **chỉ là nhãn**: host không bao giờ mở file đó). `type` là union đóng `text | image | skill | video`; video dùng `uploadId` từ `media/upload`.
- Vì bytes đi kèm trong part, việc CLI có đọc được file ngoài workspace hay không không ảnh hưởng tới ảnh đính kèm. Desktop luôn gửi bytes.
- Task 16 (Thư viện, LIB-02): phần ảnh/video được dựng trong main từ blob của Thư viện lúc bấm Gửi (`library:buildPayload`); file loại khác bị từ chối với lý do "Muse CLI 1.5.1 chỉ nhận ảnh và video trong một lượt chat (TurnInputPart: text | image | skill | video)" và không bao giờ được chép vào workspace. Phần video từ Thư viện không gửi `sourcePath`. Đã kiểm với host echo 1.5.1: `session/read` trả mục `userMessage` có `attachments` chứa `{ type: "image", mediaType: "image/png" }` (chỉ metadata, không base64), và `firstUserPrompt` của dòng `session/list` có thêm `[Image #1]` sau chữ.
- Đọc file ngoài workspace bằng tool của model (ví dụ `@đường/dẫn` trong text) phụ thuộc permission profile của session: `:read-only` "Reads files only", `:ask-me` "Edits workspace and temporary files; requires approval for protected writes…", `:unrestricted` không sandbox. **Chưa xác minh** hành vi đọc thật khi sandbox bật, vì cần một turn model (tốn quota).
- Lưu ý: `permissions.default_profile` trong settings của máy dev đang là `:unrestricted`.

### 2b. Sửa ảnh (Task 23, CHAT-03)

- Schema 1.5.1 **không có method sửa ảnh** nào và `initialize` không báo capability cho Muse Image 2. Desktop sửa ảnh bằng một lượt chat bình thường: `turn/start` với phần `text` (yêu cầu lưu kết quả thành file mới, không ghi đè file gốc) và phần `image` (`base64Data` của ảnh, như mục 2); model dùng công cụ ảnh của CLI để ghi file mới vào workspace.
- Điều kiện hiện nút "Sửa ảnh…": Muse CLI ≥ 1.5.0 (bản có Muse Image 2 theo changelog 1.5.0) và `turn/start` khả dụng trong registry capability. Dưới 1.5.0, phiên bản không đọc được, hoặc `turn/start` bị tắt → "Chưa hỗ trợ sửa ảnh" kèm lý do.
- Kết quả chỉ được ghi nhận khi lượt kết thúc `completed` và có một file ảnh mới trong workspace (được nhắc trong các item của lượt hoặc đúng tên Desktop đề xuất, `mtime` sau lúc bắt đầu sửa). Không có thì phiên bản là "Không có ảnh mới". Với provider echo không có công cụ ảnh nên E2E dựng sẵn file kết quả; **chưa kiểm với model thật** (tốn quota, xem `docs/plan-v0.5/progress.md`).

### 3. Instruction/memory cấp người dùng

- **Có cơ chế chính thức** cho instruction:
  - Cấp người dùng: settings key `run.system_prompt_append` (`string`), nằm trong `settings/readSchema`, ghi bằng `settings/writeValue` (lớp `config-write`, cần xác nhận).
  - Cấp session: `SessionConfig.developerPrompt` trên `session/start`/`session/resume` (giá trị khác rỗng thay developer instructions lấy từ settings) và method mới `session/setDeveloperPrompt` (1.5.x, experimental).
  - Rules của dự án: notification `session/rulesChanged` liệt kê các nguồn `rules_file`.
- **Memory:** MSP không có method memory nào. Memory của Desktop (Task 31) phải tự quản lý và đưa vào bằng một trong các cơ chế trên hoặc khối context.
- Hệ quả cho Task 30: ưu tiên `developerPrompt` theo session (không ghi file cấu hình của CLI); `run.system_prompt_append` chỉ khi người dùng chọn áp dụng toàn cục và xác nhận.

### 4. Tín hiệu capability/rollout của workflow engine

- `initialize` không có capability hay cờ rollout nào cho workflow (`grantedCapabilities` rỗng khi không yêu cầu; `CapabilityName` không có mục workflow).
- Tín hiệu duy nhất ở cấu hình: settings key `run.workflow_trigger_mode` với enum `auto | explicit | off` (máy dev: `auto`). Desktop 0.4.4, viết cho 1.4.28, đã có nhãn cho key này trong Settings; `settings/readSchema` chỉ được đo trên 1.5.1.
- Các method `workflow/cancel|pause|resume|childControl` có trong schema của cả hai bản. Gọi `workflow/cancel` với session không tồn tại trả `-32020 sessionNotFound` (method có thật), còn method không có trả `-32601 methodNotFound`.
- Method bị tắt theo gate rollout trả `-32601` kèm `data.gate`, ví dụ `plugin/list` không có `sessionId`: `"the tui_plugins gate is off on this host"`, `data.gate: "tui_plugins"`.
- Hệ quả cho Task 7: Chẩn đoán hiện `run.workflow_trigger_mode`; "không khả dụng" khi mode là `off` hoặc method workflow trả `-32601` (hiện `data.gate` nếu có). Không có cách biết trước model có tool workflow hay không.
- Task 7 (đo lại trên 1.5.1, host echo, không lượt model): `settings/readSchema` trả `run.workflow_trigger_mode` là `{"type":"string","enum":["auto","explicit","off"]}`, **không có mô tả**; nghĩa của `explicit` ("chỉ khi được yêu cầu rõ") và `off` ("tắt") là Desktop suy từ tên giá trị. Máy dev: `auto`. `workflow/pause`, `workflow/cancel`, `workflow/childControl` với session không tồn tại đều trả "session … not found" (method có thật, không phải `-32601`).

### 4b. Workflow: event gap, `stale_attempt`, phục hồi sau restart (Task 7, theo schema 1.5.1)

- Item `workflow` được gửi lại **nguyên vẹn** mỗi lần thay đổi (`children[]` theo `(childId, attempt)`, `paused`, `stopAvailable`); `revision` là thứ tự duy nhất (bản `revision` thấp hơn bị bỏ). `workflowRunId` là optional trên item; method `workflow/*` đòi đúng giá trị item ghi, nên item thiếu nó không điều khiển được (Desktop không thay bằng `itemId`).
- `workflow/childControl` với `attempt` không còn là lần hiện tại bị từ chối `"stale_attempt"` (`data.reason`); schema dặn "đọc lại item và tính lại, không đoán". `workflow/cancel` bị từ chối kèm `data.stopRefusal` (`stale_revision`, `post_marker_not_cancellable`, `control_outcome_uncertain`, `transport_lost`, `reply_lost`…).
- Kết quả của `workflow/pause|cancel|childControl` chỉ là "đã nhận" (`{commandId, status}`); `workflow/resume` thêm `turnId` (luôn chạy một lượt, tốn model). Trạng thái thật đi qua view event của item.
- `view/gap { after, next }`: event bị rơi nằm trong `(after, next)`; thông báo gap không có thứ tự so với event bên cạnh, nên event `next` có thể đến trước hoặc sau thông báo. Cách phục hồi được phép: splice-fill (đệm event live từ `next`, `view/page` lấp `(after, next)`, bỏ phần trùng, nối) hoặc đọc lại. `view/page` chỉ trả event bền (không có `item/delta`).
- Sau khi host chết, session về `notLoaded`; item `workflow` đang mở vẫn ghi `inProgress` cho tới khi session được nạp lại. `session/resume` (experimental `autoRecover`, mặc định theo gate `resume_auto_recover` của host) có thể tự chạy tiếp lượt bị gián đoạn, tức là dùng model; `autoRecover: false` nạp session mà không chạy tiếp (`autoRecovery.outcome: refused`, `reason: optedOut`).

### 4c. Kiểm thử workflow với CLI thật (Task 7)

Checklist chạy một workflow thật trên CLI (tốn quota, chỉ chạy khi người dùng đồng ý): thành công, lỗi một bước, tạm dừng/tiếp tục, huỷ, tiếp tục sau khi khởi động lại host.

- Cách model khởi chạy workflow (đọc skill có sẵn `workflow-authoring`, `~/.local/share/muse/skills/bundled/built-in~v1/skills/workflow-authoring/SKILL.md`, không tốn quota): model viết một script JavaScript `export default async function workflow(host)` dùng API V1 (`agent`, `parallel`, `pipeline`, `phase`, `log`, `args`, `budget`, `readResult`, hoặc qua `host.*`) rồi khởi chạy bằng tool Workflow; mỗi `host.agent(...)` là một child (subagent) trả kết quả qua `submit_result`. Desktop không tạo hay khởi chạy workflow.
- Trạng thái: người dùng đã đồng ý chạy (22/12/2026), nhưng lần chạy bị công cụ của agent chặn trước khi gọi CLI, nên **chưa có lượt model nào**. Kịch bản đã soạn sẵn (3 kịch bản, mỗi kịch bản 1 lượt chat + 2–4 child): `success` (2 child tuần tự, rồi `childControl` với `attempt: 99` và `cancel` trên run đã xong), `control` (4 child; `childControl` sai attempt khi đang chạy, `pause`, kill host khi đang tạm dừng, `session/read`, `session/resume` với `autoRecover: false`, `workflow/resume`, `cancel`), `fail` (child đầu không gọi `submit_result`, `retry` rồi `skip`). Xem `docs/plan-v0.5/progress.md` mục "Chờ người dùng".

| Kịch bản | Kết quả |
|---|---|
| Thành công | chưa chạy (bị chặn) |
| Lỗi một bước, Chạy lại/Bỏ qua | chưa chạy (bị chặn) |
| Tạm dừng / Tiếp tục | chưa chạy (bị chặn) |
| Huỷ | chưa chạy (bị chặn) |
| Tiếp tục sau khi khởi động lại host | chưa chạy (bị chặn) |

### 5. Cờ của `muse exec`

- Giống hệt nhau ở 1.4.28 và 1.5.1.
- Permission profile: `--permission-profile <ID>` (id từ `permissionProfile/list`: `:read-only`, `:ask-me`, `:auto-review`, `:unrestricted`).
- Thư mục làm việc: **không có `--cwd`**. CLI dùng thư mục hiện tại của tiến trình; `--workspace <PATH>` gốc cho tool workspace; `-w/--worktree`, `--worktree-base`, `--worktree-existing`.
- Session: `--session-id <UUID>` (dùng một session id cụ thể), `--no-session-log`. `muse exec` không có cờ resume; `muse resume` chỉ cho TUI.
- Khác: `--json` (JSONL), `--prompt-file`, `--max-model-steps`, `--approval-mode untrusted|on-request|never`, `--approval-judge`, `--output-schema`, `--image` (lặp được), `--disable-web-tools`, `--disable-request-user-input`, `--user-input-auto-resolve`, các cờ an toàn `--yolo`, `--trust-workspace`, `--disable-approval`, `--disable-sandbox`, `--sandbox-network`, `--disable-write`, `--disable-shell`.

### 6. Id skill/plugin có sẵn

- `bundled:blender` **không đổi** ở 1.5.1 (scope `bundled`). Code hiện tại (`Extensions.tsx` tìm `bundled:blender`) vẫn đúng.
- Id duy nhất đổi chỗ: `plugin:threejs:threejs` (plugin ở 1.4.28) thành `bundled:threejs` ở 1.5.1. Desktop không tham chiếu id này. Settings của máy dev vẫn còn key cũ `skills.activation.plugin.plugin:threejs:threejs`.
- Skill có sẵn mới ở 1.5.1: `bundled:gamedev`, `bundled:threejs`, `bundled:video-generation` (mặc định `off`).
- Hai cách gọi tên: CLI `muse skills list --json` dùng `id` (`bundled:blender`); MSP `skill/list` (cần `sessionId`) dùng `selector` (`blender`) + `source` (`bundled`). Key settings dạng `skills.activation.<scope>.<id>` với enum `on | user-invocable-only | off`. Có cả skill của plugin có sẵn, ví dụ `plugin:meta-3d-generation:3d-asset-generation` (`skill/list` báo `source: "bundled"`).

### 7. Thư mục session log tuỳ chỉnh

- `settings/readSchema` không có key nào cho thư mục session log.
- `Session.path` là đường dẫn tuyệt đối của log, dạng `<museHome>\sessions\YYYY\MM\DD\<sessionId>\session.jsonl`; rỗng khi host chạy ephemeral (`--no-session-log`). `museHome` (trả trong `initialize`) theo `XDG_DATA_HOME` khi có: `<XDG_DATA_HOME>\muse`.
- Hệ quả cho Task 14: Thùng rác lấy thư mục từ `dirname(Session.path)` của từng session, không tự dựng đường dẫn; bỏ qua session có `path` rỗng.
- Khôi phục từ Thùng rác (Task 14, quan sát với host echo của 1.5.1, `tests/e2e/trash.spec.ts`): sau khi thư mục session về lại chỗ cũ, `session/read` thấy session ngay. Host khởi động **trước** khi xoá vẫn liệt kê session trong `session/list` (index trong bộ nhớ chưa bỏ nó). Host khởi động **trong lúc** session nằm trong Thùng rác không liệt kê nó ở lần `session/list` ngay sau khi khôi phục, nhưng liệt kê lại sau vài giây mà không cần restart. Không trường hợp nào đã thấy cần khởi động lại host; Desktop vẫn giữ đường dự phòng (`sessionNotFound`, hoặc không thấy trong `session/list` sau khoảng 6 giây → khởi động lại host khi rảnh).

### 8. Ảnh do tool trả về

- Item có danh sách `ModelVisibleContent` (`type: "image"`, `mediaType`, `path`, `sourceToolName`, `width`/`height`, `outputRef`). Bytes lấy bằng `item/readOutput { sessionId, itemId, outputRef: outputRef.id }` (lớp `read`), trả `encoding: "base64"`, `mediaType`, có phân trang `offsetBytes`/`lengthBytes` (tối đa 6 MiB mỗi lần). Không đổi giữa 1.4.28 và 1.5.1.

- Task 24 (CHAT-05): Desktop hiện ảnh này trong khung chat qua `muse-media://toolimg/<sessionId>/<itemId>/<outputRef.id>`; main đọc mọi trang bằng `item/readOutput` (`offsetBytes` tăng theo số byte đã nhận, tới `eof`), chỉ nhận `encoding: "base64"` và `mediaType` PNG/JPEG/GIF/WebP, tối đa 32 MiB. Chỉ kiểm bằng unit test với host giả (provider echo không gọi công cụ nào nên không có `modelVisibleContent`).
- Muse Video 2 (changelog 1.5.0) lưu video vào `generated_videos/` của thư mục làm việc. Schema 1.5.1 không có method hay item riêng cho video tạo ra; Desktop tìm đường dẫn trong text của câu trả lời và của công cụ như với ảnh. Câu chữ thật của một lượt Muse Video 2 **chưa xác minh** (tốn quota).

### 9. Schema hooks trong `settings/readSchema`

- **Không có.** `settings/readSchema` (1.5.1) chỉ trả 16 key do host quản lý: `contributor_mode_enabled`, `model`, `permissions.default_profile`, `provider`, `reasoning_effort`, `run.system_prompt_append`, `run.workflow_trigger_mode`, các `skills.activation.*`, `tools.artifact.enabled`, `tools.web_fetch.enabled`, `tools.web_search.mode`, `tui.auto_session_title_enabled`. Có `sessionId` hay không cũng 16 key.
- Hook chỉ đọc được qua `hook/list { sessionId }` (trả `hooks: []` trên máy dev). `hook/declare` là hook của plugin do connection khai báo, không phải cài hook người dùng.
- Hệ quả: quyết định "Hooks mặc định cài cấp người dùng qua `settings/write*`" (Task 42) **không thực hiện được** trên 1.5.1. Cần người dùng chọn lại khi tới Task 42 (ghi trong `progress.md` mục Chờ người dùng).

### 10. Usage

- `usage/read` → `{ usage?: SubscriptionUsage }`; máy dev trả `{}` (host chưa quan sát gì).
- `usage/refresh` (experimental, không chạy model) → `{ subscriptionActive?, tierName?, usage? }`; máy dev trả `{"tierName":"Muse Code Everyday Usage","subscriptionActive":true}` không có `usage`, nghĩa là "người đăng ký nhưng server không gửi số liệu", không phải "không có hạn mức".
- `SubscriptionUsage`: `observedAtMs` (epoch ms lúc host nhận), `tier` (id), `window: { usedPercent, resetsAtMs, windowDurationMins }` (khối kiểu 5 giờ), `weekly: { usedPercent, resetsAtMs }`. `usedPercent` là số nguyên ≥ 0, **có thể > 100**. Notification `usage/changed` mang cùng shape.
- `muse usage --json` (cả hai bản): `{"schemaVersion":1,"allowance":null,"reason":"server_sent_no_usage","hint":"the server sent no usage data for this subscription; this can happen before your first use in a new window"}`. Shape của `allowance` khi có số liệu **chưa xác minh** (server chưa gửi).
- Hệ quả cho Task 6: fixture "có số liệu" dựng theo schema; fixture thật hiện chỉ có trường hợp "không có dữ liệu". Dùng `resetsAtMs`/`observedAtMs` của CLI, hiển thị theo múi giờ người dùng; cho phép % > 100.
- Schema 1.5.1 còn ghi: `UsageRefreshResult.subscriptionActive: false` không kèm `usage` là đăng nhập không có gói (trả theo lượt hoặc không có); client in `tierName`, **không** in `usage.tier` (id). Lỗi riêng của `usage/refresh` (experimental): `usageRefreshRateLimited` (`data.retryAfterMs`), `usageRefreshUnavailable`, `usageRefreshFailed` (`data.failureKind`: `transient` là 5xx/429/lỗi mạng và là loại duy nhất `retryable`, còn `terminal`, `onboarding`, `age_requirement`, `payment_subscription_required`, `credential_rejected`).
- Task 6 (đo lại 22/12/2026 trên 1.5.1, `muse usage --json`): vẫn `allowance: null`, `reason: "server_sent_no_usage"`. Fixture thật ở `tests/fixtures/usage/` (`muse-usage-json-1.5.1.json`, `usage-refresh-1.5.1.json`); `tests/unit/usage-model.test.ts` dùng chúng cùng fixture dựng theo schema (null/0/100/104 %, rollover, reset, UTC/+07:00, lỗi mạng, cache cũ).

### 11. Token in/out theo turn

- Có: notification `session/tokenUsage`, một lần cho mỗi lần gọi model, mang `turnId`, `modelId`, `reportedModelId?`, `usage: { inputTokens, outputTokens, cachedTokens, reasoningTokens, cacheReadTokens?, cacheWriteTokens? }`, `promptTokens`/`totalTokens` (đếm một lần, dùng để cộng), `durationMs?`, `cumulative` (tổng của session, có `cost?`). Đo với echo: đủ trường, giá trị 0.
- `turn/completed` mang `durationMs`, `timeToFirstTokenMs`. Usage của subagent/workflow child nằm trên item (`WorkflowChild.usage`), không cộng vào `cumulative`; `Item.summarizerUsage` cho compaction.
- Hệ quả cho Task 29: cộng `promptTokens`/`outputTokens` theo `turnId`, không tự suy cache.

## Dữ kiện khác phát hiện khi khảo sát

- **Cô lập kiểm thử:** `XDG_DATA_HOME` tạm chỉ cô lập `museHome` (session, log). Host echo vẫn đọc **settings và thông tin đăng nhập thật** của người dùng (thấy `model`, `permissions.default_profile` thật; `usage/refresh` chạm tài khoản thật). E2E không chạy model nên không tốn quota, nhưng kiểm thử không được giả định settings mặc định.
- **Method có trong schema vẫn có thể trả `-32601`:** `bundledSkills/list` khi capability `bundledSkills` chưa được cấp; `plugin/list` không có `sessionId` khi gate `tui_plugins` tắt (`data.gate`). Task 3 phải cập nhật registry theo lỗi lúc chạy và hiện `data.gate` làm lý do.
- `plugin/marketplaceList` trên máy dev trả `-32603 internal` ("catalog read failed") khi chưa có marketplace nào.
- `session/start.workspaceRoots` đòi đường dẫn canonical (`\\?\C:\…` sau khi resolve); `workspaceRoot` (số ít) nhận đường dẫn thường.
- `initialize` 1.5.1: `sandboxAvailability: "available"`, `sessionDurability: "durable"`, `platformOs: "windows"`. Task 5 xác nhận lại khi `muse serve` chạy **không** có `--disable-sandbox` (host echo, hồ sơ kiểm thử): vẫn `available`, khác 1.4.10–1.4.12 (serve báo `unavailable`).
- `trust.json` (`~/.config/muse/trust.json`, chỉ đọc): `{ "schema_version": 1, "projects": { "\\\\?\\C:\\…": { "decision": "trusted" } } }`, khoá là đường dẫn canonical có tiền tố `\\?\`. Desktop hiển thị ở Cài đặt ▸ Quyền & Sandbox (Task 5). Theo schema 1.5.1, `Session.currentLimits` (experimental, tuỳ chọn; chưa kiểm xem `session/list` có gửi không, panel hiện "—" khi thiếu) mang `sandboxEnabled`, `sandboxNetwork`, `shellEnabled`, `workspaceTrusted`, `writesEnabled` của từng session.

## Việc cần làm ở các task sau

- **Task 3 (xong):** 6 method mới vào `METHOD_POLICY` đúng lớp trong bảng trên; `src/shared/capabilities.ts` ghi `METHOD_SINCE: 1.5.1` cho chúng (1.5.0 chưa khảo sát nên cổng là bản đã xác minh) và `METHOD_REQUIRES` (`session/userShell` → `userShell`, `session/rename` → `sessionRename`, `feedback/submit` → `feedback`, `bundledSkills/*` → `bundledSkills`); `reasoningEffort: null` là mặc định; registry cập nhật khi gặp `-32601`, ghi `data.gate`; cổng phiên bản tối thiểu 1.4.28, đã kiểm thử 1.5.1. Không chuyển id `bundled:blender`.
- **Task 6:** dùng `SubscriptionUsage` như mục 10; xử lý "người đăng ký không có số liệu".
- **Task 7 (xong phần không tốn quota):** Chẩn đoán ▸ Workflows dùng `run.workflow_trigger_mode` và registry capability (`-32601`/`data.gate`) như mục 4; rà gap/stale/restart theo mục 4b. Checklist chạy thật ở mục 4c.
- **Task 12, 14, 29, 30, 42:** xem hệ quả ở các mục 1, 7, 11, 3, 9.
