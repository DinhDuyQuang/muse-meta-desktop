# Cài đặt của Muse Desktop (`userSettings.json`)

Muse Desktop lưu cài đặt của riêng nó dạng JSON, giống `settings.json` của Muse CLI nhưng ở thư mục riêng:

```
Windows: %USERPROFILE%\.config\muse-desktop\userSettings.json
Linux:   ~/.config/muse-desktop/userSettings.json
```

Dữ liệu ứng dụng (`db`, `library`, `memory`, `rag`, `cache`, `trash`, `backgrounds`, `cursors`, `pipelines`) nằm tại `%LOCALAPPDATA%\Muse Desktop\data` (Windows) hoặc `$XDG_DATA_HOME/muse-desktop` (Linux), và file tạm tại `%LOCALAPPDATA%\Muse Desktop\temp` hoặc `$XDG_CACHE_HOME/muse-desktop/temp`.

Muse CLI không đọc file này, và file này không ghi đè cấu hình của CLI (`%USERPROFILE%\.config\muse\settings.json`). Bạn có thể sửa bằng tay; Desktop theo dõi file và nạp lại ngay khi bạn lưu. Nếu JSON không hợp lệ, Desktop giữ giá trị cũ. Giá trị sai kiểu hoặc ngoài phạm vi được thay bằng mặc định.

Trạng thái giao diện mà app ghi thường xuyên (nhóm đang mở rộng, nhóm "Dự án" đang thu gọn hay không `projectsCollapsed`, lần đo hạn mức gần nhất) nằm ở file khác: `%APPDATA%\Muse Desktop\state.json`. Từ 0.6, app luôn mở ở Trang chủ: `openTabs`/`activeTabIndex` do bản cũ ghi vẫn nằm nguyên trong file nhưng không còn được đọc.

Lần đầu chạy bản 0.4 trở lên, Desktop chuyển dữ liệu từ `%APPDATA%\Muse Desktop\desktop-prefs.json` (bản cũ) sang hai file trên và không xoá file cũ. Từ 0.5, lựa chọn tin cậy và sandbox (`hostFlags`) đã lưu trong file cũ được giữ nguyên; chỉ file chưa có lựa chọn nào mới nhận giá trị mặc định. `autoApprove` không bao giờ được bật khi chuyển dữ liệu.

## Các khoá

| Khoá | Mặc định | Ý nghĩa |
|---|---|---|
| `schema_version` | `1` | Phiên bản định dạng file |
| `theme` | `"muse-light"` | Theme của Desktop: một theme Muse (`muse-light`/`muse-dark` hồng, `muse-sea-*`, `muse-sky-*`, `muse-indigo-*` xanh dương, `muse-mint-*`, `muse-emerald-*`, `muse-moss-*` xanh lá; mỗi họ có `-light` và `-dark`), `cli` (theo `tui.theme` của CLI) hoặc một trong 24 theme của TUI |
| `colorMode` | `"light"` | `light`, `dark` hoặc `system` (theo cài đặt sáng/tối của Windows). Xem phần dưới |
| `accent` | `""` | Màu nhấn thay cho màu của theme: `rose`, `sea`, `sky`, `indigo`, `mint`, `emerald`, `moss`, `amber`, `violet`; rỗng = màu của theme |
| `density` | `"comfortable"` | `comfortable` (Thoải mái, từ 0.7 gọn hơn trước: control 34 px, sidebar 256 px) hoặc `compact` (Gọn: control 32 px, sidebar 248 px, khoảng cách nhỏ hơn). Ở cả hai mức vùng bấm của mọi control ít nhất 32 px; bảng token ở `design-system/muse-desktop/MASTER.md` |
| `radius` | `"md"` | Bo góc thẻ: `sm` 8 px, `md` 14 px (như bản mẫu), `lg` 18 px |
| `chatWidth` | `"normal"` | Độ rộng tối đa của khung chat: `narrow` 680 px, `normal` 820 px, `wide` 1040 px, `full` (toàn màn hình) |
| `reduceMotion` | `false` | `true`: luôn tắt hiệu ứng chuyển động. `false`: theo cài đặt giảm chuyển động của Windows (Desktop luôn tôn trọng cài đặt này) |
| `fontScale` | `1` | Tỉ lệ cỡ chữ, 0.8–1.4 (thanh trượt trong Cài đặt: 0.85–1.3) |
| `displayName` | `""` | Tên hiển thị trong hồ sơ (chỉ trên Desktop) |
| `defaultModel` | `"muse-spark-1.3"` | Model cho session mới |
| `defaultEffort` | `"medium"` | Mức suy luận cho session mới |
| `autoApprove` | `false` | `true`: mọi session Desktop mở chạy ở chế độ phê duyệt `allowAll`, không hỏi Allow/Apply |
| `hostFlags.trustWorkspace` | `true` | Truyền `--trust-workspace` cho `muse serve`: mọi dự án đều tin cậy (nạp skills và rules của dự án). Không ghi `trust.json` của CLI |
| `hostFlags.disableSandbox` | `true` | Truyền `--disable-sandbox`: lệnh shell chạy không có sandbox |
| `hostFlags.sandboxNetwork` | `""` | `restricted`, `enabled`, `proxy-only` hoặc rỗng (mặc định của CLI) |
| `runtime` | `"local"` | `local`: CLI trên máy tính. `docker`: CLI trong container ([docker.md](docker.md)). `remote`: kết nối qua WSS Gateway tới `muse-host` ([muse-host.md](muse-host.md)) |
| `docker.container` | `"muse-cli"` | Tên container (chữ, số, `_ . -`, bắt đầu bằng chữ hoặc số, tối đa 64 ký tự) |
| `docker.composeDir` | `""` | Thư mục có `docker-compose.yml` (đường dẫn tuyệt đối). Rỗng: bản sao của Desktop ở `%USERPROFILE%\.config\muse-desktop\docker` |
| `launchMode` | `"launcher"` | `launcher`: chạy qua `muse.cmd`; `direct`: chạy thẳng binary |
| `cliPathOverride` | `""` | Đường dẫn tới `muse.cmd`/`muse.exe` hoặc thư mục cài đặt |
| `workspaces` | `[]` | Các thư mục dự án ghim ở sidebar |
| `showInternalItems` | `false` | Hiện các item nội bộ (hook, reminder) trong transcript |
| `skillInstallScope` | `"user"` | Phạm vi chọn lần trước khi cài skill: `user` hoặc `project` |
| `explorerOpen` | `true` | Hiện File Explorer bên phải khung chat (`Ctrl+Shift+E`) |
| `explorerWidth` | `300` | Độ rộng File Explorer, 220–560 px |
| `projectSort` | `"recent"` | Thứ tự dự án ở sidebar: `recent` (lần dùng gần nhất) hoặc `name` (theo tên) |
| `hideEmptyProjects` | `false` | Ẩn dự án đã nạp mà chưa có cuộc trò chuyện nào |
| `projectIcons` | `{}` | Biểu tượng người dùng chọn cho từng dự án: khoá là đường dẫn tuyệt đối của dự án, giá trị là id biểu tượng (`node`, `typescript`, `python`, `rust`, `go`…). Dự án không có trong đây dùng biểu tượng tự nhận diện; tối đa 200 mục |
| `autoModel.enabled` | `false` | Chế độ model "Tự động": trước mỗi lượt Desktop chọn model và mức suy luận theo loại yêu cầu ([guide.md](guide.md#chế-độ-model-tự-động)) |
| `autoModel.rules.text` | `{ "model": "muse-spark-1.3", "effort": "medium" }` | Tin nhắn ngắn |
| `autoModel.rules.code` | `{ "model": "muse-wonder-1.0", "effort": "high" }` | Code / việc phức tạp |
| `autoModel.rules.image` | `{ "model": "muse-wonder-1.0", "effort": "medium" }` | Có ảnh đính kèm |
| `autoModel.rules.video` | `{ "model": "muse-wonder-1.0", "effort": "medium" }` | Có video đính kèm |
| `autoModel.rules.voice` | `{ "model": "muse-spark-1.3", "effort": "medium" }` | Nội dung nói qua micro |
| `personalization` | `{ "enabled": false, "instructions": "", "tokenBudget": 1200 }` | Hồ sơ cá nhân hoá do `ContextComposer` chèn ở lượt đầu |
| `telegramAutoStart` | `false` | Tự khởi động Telegram worker cùng Windows (chỉ khi người dùng bật) |
| `telegramMcpEnabled` | `false` | Hiện nút cài/gỡ Telegram MCP tuỳ chọn trong Cài đặt ▸ Kết nối |
| `remote` | `{ "activeHostId": "", "hosts": [] }` | Danh sách máy chủ Remote (`id`, `name`, `host`, `port`, `fingerprint256`); token lưu riêng trong `SecretStore` |
| `background` | `{ "enabled": false, ... }` | Ảnh nền (5 mẫu SVG hoặc ảnh tuỳ chọn), kiểu hiển thị, overlay tự giữ tương phản, blur, opacity |
| `fonts` | `{ "preset": "default", "areas": { ... } }` | Font, cỡ chữ, độ đậm, line-height cho 6 khu vực (`chat`, `code`, `composer`, `sidebar`, `panel`, `heading`) |
| `cursors` | `{ "enabled": false, "packId": "none" }` | Bộ con trỏ chuột (5 bộ SVG hoặc file tuỳ chọn), chỉ áp dụng trong cửa sổ app |

Thay đổi `runtime` hoặc `docker.*` từ Cài đặt ▸ CLI/Runtime tự kết nối lại. Thay đổi `hostFlags`, `launchMode` hoặc `cliPathOverride` có hiệu lực khi kết nối lại Muse CLI (Cài đặt ▸ Chẩn đoán ▸ Khởi động lại kết nối).

## Quyền & Sandbox

Cài đặt ▸ Quyền & Sandbox hiện trạng thái đang áp dụng: runtime (máy tính hoặc Docker), sandbox (bật, tắt, không khả dụng theo `muse serve`), mạng trong sandbox, chế độ phê duyệt, và bảng theo từng dự án đã ghim (tin cậy theo cờ `--trust-workspace` hoặc theo `trust.json` của Muse CLI, chỉ đọc; giới hạn Muse CLI báo cho session gần nhất của dự án).

Thay đổi mở rộng quyền luôn có hộp thoại xác nhận: bật `autoApprove`, bật `hostFlags.trustWorkspace`, bật `hostFlags.disableSandbox`, đặt `hostFlags.sandboxNetwork` thành `enabled`. Tắt sandbox và bật tự động cho phép còn phải tick ô "Tôi hiểu rủi ro…" trước khi nút xác nhận bật lên. Thu hẹp quyền áp dụng ngay.

Mọi thay đổi các khoá trên (từ app hoặc sửa file bằng tay) được ghi vào nhật ký kiểm toán `%LOCALAPPDATA%\Muse Desktop\data\audit\audit.jsonl` (JSONL đã che secret, xoay vòng 5 file × 1 MB), xem ở Cài đặt ▸ Chẩn đoán ▸ Nhật ký kiểm toán. Nhật ký này cũng ghi các thao tác cài/gỡ skill, MCP, plugin, ghi cấu hình Muse CLI, xoá session, cập nhật CLI, mở terminal, lệnh `!` shell và quyết định phê duyệt.

## Lưu trữ

Cài đặt ▸ Lưu trữ (nhóm "Ứng dụng") không có khoá nào trong `userSettings.json`: trang đo dữ liệu của chính Muse Desktop trong `%LOCALAPPDATA%\Muse Desktop\data` (và thư mục tạm `%LOCALAPPDATA%\Muse Desktop\temp`), không đụng tới dự án hay thư mục của Muse CLI. Mỗi nhóm một thẻ: dung lượng, số file, đường dẫn và nhãn **dữ liệu gốc** hoặc **tái tạo được**.

| Nhóm | Thư mục | Loại | Dọn |
|---|---|---|---|
| Thư viện | `data\library` (blob + ảnh thu nhỏ) | dữ liệu gốc | Không; nút **Mở Thư viện** để xoá từng file |
| Memory | `data\memory` | dữ liệu gốc | Không (chưa có thao tác dọn ở Phase 1) |
| RAG | `data\rag` | tái tạo được | **Dọn…** |
| Cache | `data\cache` | tái tạo được | **Dọn…** |
| Thùng rác | `data\trash` | dữ liệu gốc | **Dọn…** (= xoá vĩnh viễn mọi mục, trừ chat Muse CLI đang nạp) và **Mở Thùng rác** |
| File tạm | `temp` | tái tạo được | **Dọn…** (tác vụ đang dùng được giữ lại) |
| Cơ sở dữ liệu | `data\db` (gồm `backups`) | dữ liệu gốc | Không; **Sao lưu ngay**, **Xuất bản sao lưu…** (hộp thoại lưu file `.db`), **Kiểm tra toàn vẹn** (`PRAGMA integrity_check`) |

**Dọn…** luôn hỏi trước và liệt kê đúng các mục sẽ bị xoá (50 mục đầu, phần còn lại ghi "… và N mục khác") cùng tổng dung lượng. Chỉ các mục trong danh sách đó bị xoá; mục xuất hiện sau khi hộp thoại mở được giữ lại. Mỗi lần dọn và mỗi lần xuất bản sao lưu được ghi vào nhật ký kiểm toán.

## Chế độ màu, theme và màu nhấn

- Theme có cặp sáng/tối (mọi theme Muse và các cặp TUI `catppuccin-latte`/`catppuccin-mocha`, `everforest-light`/`everforest-dark`, `github-light-default`/`github-dark-default`, `gruvbox-light-medium`/`gruvbox-dark-medium`, `kanagawa-lotus`/`kanagawa-wave`, `one-light`/`one-dark-pro`, `rose-pine-dawn`/`rose-pine-moon`, `ayu-light`/`ayu-dark`): Desktop hiện biến thể đúng với `colorMode`, dù `theme` ghi biến thể nào. Ví dụ `"theme": "muse-sea-light", "colorMode": "dark"` hiện `muse-sea-dark`. Với `system`, Desktop đổi theo Windows ngay khi Windows đổi.
- Theme chỉ có một biến thể (ví dụ `dracula`, `nord`, `tokyo-night`): `colorMode` không áp dụng.
- `cli`: theo `tui.theme` của Muse CLI, bỏ qua `colorMode`.
- `accent` chỉ thay màu nhấn (nút chính, mục đang chọn, vòng hạn mức); bản sáng hay tối của màu nhấn đi theo theme đang hiện.
- Nền cửa sổ và giao diện gốc của Windows (thanh cuộn, hộp thoại) theo cùng lựa chọn.
- File cũ chưa có `colorMode`: Desktop suy ra từ `theme` (theme tối → `dark`), nên giao diện không đổi khi nâng cấp. Khoá này chỉ được ghi vào file ở lần lưu cài đặt kế tiếp.
- Mọi theme Muse và mọi màu nhấn đạt độ tương phản ≥ 4.5:1 cho chữ (kiểm tra bằng `npm run check`).

## Model và effort mặc định

Desktop luôn tạo session mới với `defaultModel` và `defaultEffort`. Lần đầu kết nối, nếu `settings.json` của CLI chưa có `model` hoặc `reasoning_effort`, Desktop ghi hai giá trị này vào CLI (qua `settings/writeMany` của chính CLI) để terminal và Desktop khởi động giống nhau. Nút "Lưu làm mặc định cho Muse CLI" ở Cài đặt ▸ Model ghi lại bất cứ lúc nào.

Muse CLI 1.4.28 chỉ nhận `model` khi `provider` được ghi trong cùng một lệnh `settings/writeMany` (ghi riêng `model` bị từ chối với lỗi "settings `model` is not writable as given"). Vì vậy Desktop luôn gửi kèm `provider` của model đó (thường là `meta`), kể cả khi bạn sửa `model` ở Cài đặt ▸ Cấu hình Muse CLI.

## Chế độ model "Tự động" (`autoModel`)

`autoModel.rules` có đúng năm loại `text`, `code`, `image`, `video`, `voice`; mỗi loại là `{ "model", "effort" }`. Loại lạ bị bỏ, loại thiếu hoặc `effort` không hợp lệ (không thuộc `none, minimal, low, medium, high, xhigh, max, ultra`) lấy giá trị mặc định ở bảng trên. Nếu Muse CLI không còn phục vụ model của một loại, Desktop dùng `defaultModel` cho lượt đó; mức suy luận được giữ trong các mức model đó hỗ trợ. Sửa trong Cài đặt ▸ Model (bảng "Chế độ Tự động", nút "Khôi phục mặc định") hoặc trực tiếp trong file.

## Hồ sơ

`displayName` sửa được ở thẻ hồ sơ cuối sidebar (Hồ sơ ▸ Tên hiển thị). Tên này dùng cho lời chào trên Dashboard và thẻ hồ sơ, chỉ trên Desktop; tài khoản Meta không đổi. Để trống thì Desktop dùng nhãn tài khoản của Muse CLI.
