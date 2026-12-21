# Muse Desktop — Đặc tả phát triển tổng hợp v0.5

> **Trạng thái:** Draft — tài liệu yêu cầu và kế hoạch triển khai  
> **Baseline repository:** `DinhDuyQuang/muse-meta-desktop`, README hiện ghi phiên bản `0.4.4`  
> **Định hướng sản phẩm:** Muse Desktop là ứng dụng desktop chuyên biệt cho **Muse Code CLI**. Không bổ sung model provider hoặc coding-agent provider khác. GitHub, Vercel, Telegram và remote/pipeline là các integration/runtime bổ trợ, không phải AI provider mới.

---

## 1. Mục tiêu và nguyên tắc thiết kế

1. Giữ Muse Code CLI là runtime thực thi chính; Muse Desktop quản lý giao diện, session, dữ liệu phụ trợ và kết nối.
2. Phân tách rõ **chat chung** và **chat thuộc dự án**. Không sử dụng dự án giả tên `Khác`.
3. Mở ứng dụng luôn bắt đầu ở Dashboard; Dashboard là màn hình khởi đầu tạm thời, không phải tab cố định.
4. Tất cả dữ liệu Library, Memory, RAG, Cache, Trash và Temp phải nằm ngoài thư mục dự án.
5. Tối ưu token/quota theo nguyên tắc không gửi dữ liệu thừa, không gọi model nền không cần thiết và không giảm chất lượng câu trả lời/code chỉ để giảm token.
6. Mọi tích hợp bên ngoài phải có xác thực, giới hạn quyền, trạng thái kết nối, log và thao tác ngắt kết nối.
7. Mọi API/MSP method mới phải được kiểm tra theo schema/capability của CLI đang chạy; không giả định tính năng có mặt chỉ vì một phiên bản khác hỗ trợ.
8. UI cần gọn hơn nhưng vẫn đủ vùng thao tác, tương thích màn hình Windows/Linux và hỗ trợ giảm chuyển động.

## 2. Các quyết định kiến trúc quan trọng

| Chủ đề | Quyết định/định hướng |
|---|---|
| Model/runtime | Chỉ dùng Muse Code CLI. Không thêm Codex, Claude, Antigravity hoặc provider AI khác. |
| Dashboard | Là màn hình Home độc lập, không nằm trong danh sách tab chat và không thể mở song song như một session. |
| Chat chung | Session không có `projectId`/`workspaceRoot`; lưu trong nhóm **Cuộc trò chuyện chung**. Không tạo project `Khác`. |
| Chat dự án | Chỉ gắn dự án khi người dùng chủ động chọn dự án lúc tạo chat. Chat không dự án không tự động bị gán vào dự án. |
| Session khi khởi động | Không tự resume/mở các session cũ. Người dùng mở lại từ lịch sử khi cần. |
| File Explorer | Bỏ mục File Explorer ở Left Menu. Giữ Right Sidebar và bổ sung tab **Cây thư mục** / **Thay đổi mã nguồn**. |
| Workflows và Library | Mở dưới dạng dialog/popup có nút đóng; không điều hướng sang một page chính mới. |
| Dữ liệu ngoài dự án | Dùng App Data root của Muse Desktop; không ghi Library/Memory/RAG/Cache/Trash/Temp vào workspace của dự án. |
| Temp | Một thư mục Temp root duy nhất cho mọi session/dự án trên mỗi runtime host; không tạo temp rải rác trong project. |
| Telegram | Mặc định dùng Telegram Bot API qua Telegram Bridge/worker. Không cần MCP chỉ để nhận/gửi chat Telegram. MCP Telegram chỉ là tuỳ chọn nếu cần để Muse agent gọi công cụ Telegram từ bên trong một session. |
| Remote | Không giả định `muse serve` có HTTP endpoint từ xa. Muốn dùng URL endpoint cần một Remote Muse Host Gateway chạy `muse serve` qua stdio ở máy chủ và proxy giao thức có xác thực. |
| Pipeline | Dùng chế độ headless `muse exec` cho job/CI; không đánh đồng pipeline run với session chat tương tác. |
| Bảo mật | Không tự động bật auto-approve. Giữ lựa chọn permission hiện tại trong migration; mọi chế độ tắt sandbox phải hiển thị cảnh báo và yêu cầu người dùng chủ động chọn. |

## 3. Bảng yêu cầu tổng hợp

**Mức ưu tiên**  
- **P0 — Nền tảng/bắt buộc:** cần hoàn thành trước khi mở rộng tính năng.  
- **P1 — Quan trọng:** tính năng nghiệp vụ chính, triển khai sau nền tảng.  
- **P2 — Hoàn thiện UX:** cá nhân hóa và polish giao diện.  
- **P3 — Mở rộng/phát hành:** tối ưu và mở rộng nền tảng sau khi core ổn định.

| ID | Nhóm | Yêu cầu hợp nhất | Hướng triển khai kỹ thuật | Tiêu chí nghiệm thu chính | Ưu tiên |
|---|---|---|---|---|---|
| CORE-01 | Muse CLI compatibility | Nâng khả năng tương thích Muse CLI từ baseline 1.4.x/1.4.28 lên CLI mới, hiện có 1.5.0. | Kiểm tra `muse --version`, `muse schema`, MSP handshake, event/request schema, method policy, image/video artifact, skills/plugins và workflow. Sinh lại `msp.d.ts`; kiểm tra khác biệt breaking/additive. Kiểm tra lại ID skill/plugin cũ như `bundled:blender` thay vì giả định vẫn hợp lệ. | App nhận diện phiên bản; không crash khi schema có field mới; method không hỗ trợ được disable có lý do; session start/resume/turn/approval/input/interrupt/fork/rewind hoạt động trên bản CLI được hỗ trợ. Có ma trận phiên bản test. | P0 |
| CORE-02 | Runtime reliability | Củng cố host, reconnect, resume, event gap và lỗi CLI/Docker. | Bổ sung trạng thái kết nối, heartbeat/health, reconnect có backoff, request correlation, timeout theo method, phục hồi event gap và phân biệt session read/live. Không tự gửi lại lệnh ghi nếu không xác định được kết quả lần trước. | Ngắt CLI giữa turn không làm mất hoặc nhân đôi prompt; lỗi reconnect có hướng dẫn; không tự chạy model khi app khởi động; log không chứa token/secret. | P0 |
| CORE-03 | Security & permission | Làm rõ trust workspace, sandbox, approval, MCP, plugin và hooks. | Giữ `autoApprove=false`. Bảo toàn cài đặt hiện hữu khi migrate. Đưa trạng thái `trustWorkspace`/`disableSandbox` ra UI theo từng runtime/project; cảnh báo khi tắt sandbox. Phân quyền read/write/execute/deploy; ghi audit log cho thao tác thay đổi dữ liệu và chạy lệnh. | Không âm thầm đổi quyền người dùng. Mỗi thao tác ghi/xóa/cài plugin/hook/MCP/deploy có confirmation phù hợp. Không để renderer gọi command tùy ý hoặc truy cập secret. | P0 |
| NAV-01 | Startup & Dashboard | Mỗi lần mở Muse Desktop phải vào Dashboard, không tự mở phiên cũ. Dashboard không còn là tab cố định và không có khung nhập chat. | Xây Home screen độc lập với tab chat. Dashboard hiển thị thông tin tổng quan cần thiết, usage, trạng thái runtime và lối tắt; bỏ composer/chat input. Không tự khôi phục tab/session cũ khi app khởi động. | Khởi động app luôn vào Dashboard. Không có input chat trên Dashboard. Session cũ vẫn tồn tại trong History và chỉ được mở khi người dùng chọn. | P0 |
| NAV-02 | Tab lifecycle | Khi tạo chat mới thì Dashboard tự đóng/ẩn; khi đóng toàn bộ tab chat thì tự quay về Dashboard. | Quản lý `activeView` tách khỏi `sessionTabs`; Dashboard không được tính là session tab. Draft chat chỉ tạo session thật khi gửi prompt đầu tiên. | Tạo chat mới -> Dashboard biến mất và chat mới active. Đóng tab cuối cùng -> Dashboard hiện. Không xuất hiện trạng thái không có view. | P0 |
| NAV-03 | Conversation model | Tạo mục **Cuộc trò chuyện mới** ở Left Menu; chat mặc định không thuộc dự án. Chia History thành chat chung và chat theo dự án. Không hiển thị project `Khác`. | `projectId/workspaceRoot` là nullable. Sidebar chia hai vùng: **Cuộc trò chuyện chung** và **Dự án**. Tạo chat cho phép chọn dự án hoặc để trống. Nếu không chọn, session lưu ở scope chung. Bỏ ô “Tìm kiếm session theo tên”; không bắt người dùng đặt tên session. Danh sách dùng thời gian và trích đoạn nội dung đầu tiên làm nhận diện. | Có thể tạo chat không chọn project. Chat chung không xuất hiện dưới project. Chat có project chỉ nằm trong nhóm project tương ứng. Không còn project `Khác` hoặc ô tìm session theo tên. | P0 |
| NAV-04 | Popups | Chuyển Workflows và Library từ page thành popup/dialog có nút đóng. | Dùng modal/dialog có close button, ESC, focus trap, giữ trạng thái khi đóng/mở lại. Dialog không tạo session hoặc tiêu thụ quota. | Workflows/Library mở dạng popup. Đóng bằng nút, ESC và thao tác ngoài dialog theo chính sách UI. Không mất dữ liệu đang hiển thị. | P1 |
| NAV-05 | Left/Right Sidebar | Bỏ File Explorer khỏi Left Menu; thêm Library vào Left Menu. Right Sidebar tiếp tục là nơi thao tác file dự án. | Left Menu có New Conversation, History, Projects, Library, Trash và các mục điều hướng phù hợp. Library mở popup. Right Sidebar có tab `Cây thư mục` và `Thay đổi`. | Không còn mục File Explorer ở Left Menu. Library truy cập được từ Left Menu. File Explorer dự án vẫn dùng được ở Right Sidebar. | P1 |
| CHAT-01 | Context menu | Thêm chuột phải trong khung chat để Copy/Paste và các thao tác phù hợp. | Context menu theo vùng: input cho Paste/Cut/Copy/Select All; message/code block cho Copy text/Copy code; ảnh cho Copy image/Save image. Tích hợp clipboard Electron với kiểm tra MIME/type. | Chuột phải hiển thị đúng menu theo vùng. Paste text/ảnh hoạt động trong composer; Copy code không lấy nhầm nội dung UI; không cho Paste vào vùng read-only. | P1 |
| CHAT-02 | Markdown renderer | Hiển thị Markdown trong chat giống trải nghiệm ChatGPT. | Render heading, paragraph, list, table, blockquote, link, inline code, fenced code, syntax highlighting, copy code. Hỗ trợ streaming Markdown chưa hoàn chỉnh. Sanitize HTML; chặn script/unsafe URL; không render raw HTML nguy hiểm. | Markdown có bố cục ổn định khi streaming và sau khi hoàn tất. Code block copy chính xác. Link mở an toàn. Không thực thi HTML/script trong câu trả lời. | P1 |
| CHAT-03 | Image viewer/editor | Click ảnh trong chat để phóng to; hỗ trợ copy/download/edit trực tiếp. | Dùng lightbox/zoom, pan, fit/actual size. Copy qua clipboard, tải xuống bằng Save As. Edit tạo bản mới qua Muse Image 2/khả năng CLI hỗ trợ; không ghi đè file gốc, lưu lịch sử phiên bản và prompt chỉnh sửa. | Click ảnh mở viewer. Copy/download giữ đúng file. Edit tạo artifact mới và có thể quay lại bản gốc. Nếu CLI hiện tại không hỗ trợ edit qua protocol thì hiển thị trạng thái chưa hỗ trợ thay vì giả lập thành công. | P1 |
| CHAT-04 | Mascot | Giữ nguyên app icon/logo hiện tại. Khi bắt đầu một cuộc trò chuyện mới, hiển thị bot mascot có hoạt ảnh. | Thêm mascot riêng trong empty/new-chat state; không thay app icon. Animation bằng SVG/Lottie/CSS assets đóng gói local; hỗ trợ `prefers-reduced-motion` và setting Reduce Motion. | Logo/icon ứng dụng không đổi. Bot xuất hiện ở chat mới chưa có nội dung; không che composer; animation dừng/giảm khi Reduce Motion bật. | P2 |
| CHAT-05 | Generated artifacts | Hiển thị đúng output do Muse CLI tạo: ảnh, video và artifact hỗ trợ khác. | Phát hiện output image và `generated_videos/` của Muse Video 2; bổ sung parser đường dẫn có dấu cách; kiểm tra MIME/realpath. Chuẩn bị viewer cho 3D GLB/FBX/USDZ nếu CLI/runtime thực tế tạo được các định dạng này. | Ảnh/video mới sinh xuất hiện trong chat mà không cần người dùng tìm thủ công. File ngoài workspace không được phục vụ bằng media URL. Định dạng không hỗ trợ có nút mở/tải file. | P1 |
| LIB-01 | Library | Bổ sung thư viện file độc lập với dự án và hiển thị dưới dạng popup. | Xây kho Library trong App Data, metadata DB và content storage. Có danh sách/tìm kiếm/lọc theo loại file, ngày, tag, dung lượng; preview và xóa. Không lưu vào workspace. | File Library tồn tại sau khi đóng app; không xuất hiện trong git status của bất kỳ project nào; popup có thao tác quản lý cơ bản. | P1 |
| LIB-02 | Reuse attachments | Cho phép đính kèm lại file/ảnh đã upload trong Library mà không upload lại file gốc. | Mỗi blob có `attachmentId`, hash, MIME, size, source, storage URI và metadata. Chat message chỉ tham chiếu attachment; tạo upload payload cho CLI khi cần. Kiểm tra lại quyền truy cập file ở thời điểm gửi. | Chọn file Library và đính kèm vào chat mới. Không tạo blob trùng khi hash giống nhau. Xóa một tham chiếu chat không xóa blob đang được Library hoặc chat khác sử dụng. | P1 |
| LIB-03 | Attachment analysis | Lưu kết quả phân tích của từng file/hình ảnh; cập nhật khi người dùng yêu cầu phân tích lại. | Lưu `analysisId`, attachment hash/version, nội dung phân tích, thời điểm, model/CLI version, prompt, trạng thái và nguồn. Có nút Phân tích lại; chỉ cập nhật bản phân tích mới sau khi hoàn tất; giữ lịch sử phiên bản cũ. | Phân tích không bị chạy lại mỗi lần mở chat. Khi file thay đổi hash thì đánh dấu analysis cũ là stale. Phân tích lại tạo version mới. Kết quả được đưa vào prompt chỉ khi liên quan và được chọn. | P1 |
| DEV-01 | Changed files | Right Sidebar cần liệt kê các file đã được sửa trong code change, ngoài cây thư mục hiện tại. | Tab `Thay đổi` lấy dữ liệu Git status/diff theo project, nhóm Added/Modified/Deleted/Renamed/Untracked/Staged. Cây thư mục vẫn là tab riêng. Hỗ trợ refresh và trạng thái Git unavailable. | Sau khi Muse sửa code, danh sách thay đổi cập nhật. Phân loại file chính xác; không lẫn thay đổi của project khác hoặc session khác. | P1 |
| DEV-02 | Diff viewer | So sánh code đã sửa trực tiếp trên Muse Desktop. | Unified và side-by-side diff, syntax highlighting, line numbers, jump giữa file, summary additions/deletions. Xác định base là HEAD/index/working tree; hỗ trợ staged, unstaged, untracked, rename và file binary. V1 ưu tiên read-only; không ghi đè nội dung diff. | Có thể mở một file changed và xem rõ dòng thêm/xóa. Diff khớp `git diff` tương ứng. File binary hiển thị thông tin thay vì diff giả. | P1 |
| USG-01 | Usage | Kiểm tra và sửa lại tính toán mức sử dụng tuần. | Đối chiếu output chính thức `usage/read`, `usage/refresh` hoặc `muse usage --json`; ưu tiên giá trị phần trăm/reset do CLI trả về. Không tự giả định tuần bắt đầu ngày nào hoặc múi giờ reset. Hiển thị fetchedAt và timezone rõ ràng. | Giá trị 5 giờ và tuần khớp CLI trong các test fixture. Test null/0/100%, rollover, reset, UTC/Vietnam timezone, lỗi mạng và dữ liệu cũ. Dashboard và header dùng cùng một nguồn dữ liệu. | P0 |
| FLOW-01 | Workflows | Kiểm tra lại Workflows vì hiện có dấu hiệu không hoạt động/không tự chạy khi phù hợp. | Kiểm tra capability workflow theo CLI build/rollout và schema. Kiểm tra workflow event collection, child controls, pause/resume/cancel/retry/skip, stale attempt và recovery. Phân biệt workflow engine do Muse CLI điều phối với UI monitoring của Desktop. Không tự tạo workflow giả khi CLI không hỗ trợ. | Có diagnostics chỉ rõ workflow engine có/không khả dụng. Test bằng CLI thật: một workflow thành công, lỗi, pause/resume, cancel và resume sau restart. Khi feature không được rollout, UI thông báo lý do. | P0 |
| TOK-01 | Token/quota optimization | Tối đa hóa giảm token/quota nhưng giữ chất lượng câu trả lời và code. | Lập baseline token/input/output, số model call, retry và quota cho từng kịch bản. Dùng incremental context, compact history, project summaries, RAG top-k, cache metadata, file diff thay vì gửi toàn bộ file, giới hạn tool output, không gửi lại attachment không đổi. Không gọi model nền trừ khi người dùng yêu cầu hoặc đã bật tùy chọn có giải thích. Không ép model yếu cho tác vụ khó. | Có dashboard/telemetry so sánh trước-sau theo cùng bộ test. Không tăng tỷ lệ lỗi hoặc giảm pass rate code/test. Không hứa giảm 100% vì mức giảm phụ thuộc nội dung và CLI; mục tiêu là giảm lãng phí đo được mà không suy giảm chất lượng. | P0 |
| MEM-01 | Cá nhân hóa | Thêm Settings → Cá nhân hóa để nhập prompt/setup mặc định theo người dùng. | Lưu hồ sơ người dùng trong App Data, không trong project. Đọc profile trước khi gửi yêu cầu tới Muse. Ưu tiên cơ chế context/instruction được CLI hỗ trợ chính thức; nếu chưa có thì xây lớp prompt context tương thích và có kiểm soát. Chỉ đưa phần liên quan vào request để tránh lặp token. | Profile tồn tại sau restart; có xem/sửa/tắt/reset. Chat mới được áp dụng. Thay đổi profile không làm mất user prompt hoặc ghi đè security/policy của CLI. Có test xác minh profile được nạp trước turn đầu tiên. | P1 |
| MEM-02 | Memory | Bổ sung Memory quản lý thông tin dài hạn, không lưu trong thư mục dự án. | Lưu trong App Data DB; tách khỏi RAG và chat history. Có tạo/sửa/xóa/ghim/loại trừ, nguồn gốc, thời gian, scope Global/Project/General Chat và quyền bật/tắt. Không tự suy diễn hoặc lưu dữ liệu nhạy cảm ngoài phạm vi người dùng chủ động cho phép. | Memory có nguồn và scope rõ. Xóa Memory không xóa file project. Người dùng có thể xem và xóa từng mục. Không đưa memory của project A vào project B nếu không được phép. | P1 |
| MEM-03 | RAG | Lưu và truy xuất nội dung cuộc trò chuyện để bổ sung context phù hợp; không lưu trong project. | Index chat chung và chat dự án trong kho App Data. Có namespace riêng theo global/project/conversation. Bắt đầu bằng full-text/search; semantic retrieval chỉ bật nếu có lựa chọn local, không thêm model provider. Chunking có source reference, top-k, recency và token budget. | Câu trả lời có thể truy ngược nội dung được retrieve. Không trộn dữ liệu project. Cho phép exclude/delete/rebuild index. Không gửi toàn bộ lịch sử vào prompt. | P1 |
| CACHE-01 | Cache management | Quản lý cache; thống kê, phân tích và tóm tắt theo project hoặc chat chung. | Trang Settings → Storage/Cache có dung lượng theo loại, project, shared chat, thời gian; clear theo phạm vi; rebuild summaries/index. Phân biệt cache có thể xóa với Library, Memory, RAG và chat history. Ưu tiên summary local/deterministic; AI summary phải có quota estimate và consent. | Người dùng xem được dung lượng. Xóa cache không xóa chat/file/library/memory. Clear theo project không ảnh hưởng project khác. Summary có version/time và được cập nhật theo thay đổi nội dung. | P1 |
| TEMP-01 | Temp file manager | Tất cả file tạm sinh ra trong quá trình code phải nằm chung một đường dẫn; đây là invariant toàn ứng dụng. Người dùng cần quản lý được file temp. | Tạo một Temp root theo OS, ví dụ Windows `%LOCALAPPDATA%/Muse Desktop/temp`, Linux `$XDG_CACHE_HOME/muse-desktop/temp` (fallback `~/.cache/muse-desktop/temp`). Mọi session/project dùng subfolder theo task bên dưới root; tuyệt đối không tạo temp trong workspace. Docker/remote runtime phải dùng một root temp tương ứng được quản lý tập trung. Có size, owner session, createdAt, TTL, cleanup và giữ file đang sử dụng. | Automated test quét project root không phát hiện temp do Desktop tạo. Mọi temp có manifest và nằm dưới root. Có thể xem/xóa file an toàn; không xóa file đang được process sử dụng. Dọn file hết TTL khi khởi động và theo lịch. | P0 |
| REMOTE-01 | Remote Muse Host | Cho phép Desktop kết nối runtime Muse qua URL endpoint/server/cloud server. | Tạo Remote Host Gateway độc lập: Gateway chạy `muse serve` bằng stdio trên máy remote và bridge MSP sang HTTPS/WebSocket có TLS, authentication, capability negotiation, heartbeat, reconnect và workspace mapping. Không expose stdio/process port trực tiếp ra Internet. Endpoint phải allow-list và có thể revoke. | Kết nối được remote host; trạng thái/version/runtime hiển thị. Session, approval và file mapping hoạt động. Sai chứng thư/token hoặc endpoint không tin cậy phải bị từ chối. Không gửi token CLI hoặc file project sang server chưa được xác nhận. | P1 |
| REMOTE-02 | Pipeline/CI | Hỗ trợ kết nối qua pipeline/ống pipeline. | Tách Pipeline Runner khỏi Interactive Host. Tạo job với prompt, project/repository, branch, timeout, step limit, permission profile và artifacts. Dùng `muse exec`/headless trên runner; map run ID, logs, exit code và artifact về Desktop. Gate kết quả bằng test/lint của pipeline, không chỉ dựa vào exit code của Muse. | Tạo/chạy/xem log/hủy job. Kết quả có trạng thái, commit/artifact và lỗi. Job không mở session chat giả. Có giới hạn thời gian, model steps và quyền. | P1 |
| TG-01 | Telegram | Kết nối Telegram bằng Bot Token; tiếp tục chat khi đóng Muse Desktop. | Xây Telegram Bridge/worker độc lập với renderer. Mặc định gọi Telegram Bot API trực tiếp bằng long polling hoặc webhook. Worker duy trì Muse CLI host/session và ánh xạ Telegram user/chat/thread ↔ Muse session. Chỉ cho phép user/chat ID đã pair/allow-list; hỗ trợ rate limit, command allow-list, approval, pause/stop và audit. | Đóng cửa sổ Desktop nhưng worker còn chạy thì Telegram vẫn phản hồi. Khi máy chủ/worker tắt thì trạng thái offline rõ. Token không ghi plaintext vào settings/log; có test revoke/rotate và user không được cấp quyền không thể điều khiển bot. | P1 |
| TG-03 | Telegram MCP | Chỉ tạo/cài MCP Telegram khi cần expose Telegram tool cho agent. | Không bắt buộc MCP cho inbound/outbound chat bridge. Nếu có use case agent cần gửi tin/đọc thông tin Telegram từ session, cung cấp MCP riêng dạng optional; cấu hình global chỉ sau consent, cho phép disable/remove, secret env interpolation. Có nút **Cài đặt MCP Telegram** chỉ hiện khi tính năng MCP được bật. | Bot chat hoạt động mà không cần cài MCP. MCP chỉ bổ sung tool cho agent; không nhân đôi Telegram listener. Có thể gỡ MCP mà Telegram Bridge không bị ảnh hưởng. | P2 |
| EXT-01 | Plugins catalog | Tìm kiếm, chọn, cài đặt, cập nhật và gỡ Plugins. | Tích hợp marketplace/registry mà CLI hiện tại hỗ trợ. Hiển thị nguồn, publisher, version, quyền, dependencies, nội dung thay đổi và trạng thái cài đặt. Cài bằng CLI command chính thức; không sửa trực tiếp thư mục plugin. | Tìm/cài/update/uninstall plugin thành công. Có kiểm tra phiên bản tương thích; plugin không rõ nguồn phải được cảnh báo. Không tự bật plugin sau install nếu cần xác nhận. | P1 |
| EXT-02 | MCP catalog | Tìm kiếm, chọn, cài đặt và quản lý MCP. | Catalog có search/filter theo tên/category/transport. Hỗ trợ `stdio` và `streamable_http` nếu CLI phiên bản đang chạy hỗ trợ. Validate schema, environment variables, secret references và mode optional/required. Dùng `muse mcp`/CLI API chính thức. | Có test config hợp lệ/không hợp lệ; secrets được che; có Connect/Test/Enable/Disable/Remove. Lỗi MCP optional không được làm hỏng toàn bộ session. | P1 |
| EXT-03 | Hooks catalog | Tìm, xem trước, chọn và cài Hooks. | Không giả định Hooks có marketplace hoặc lệnh cài riêng. Tạo danh mục hook recipe đã kiểm tra; hiển thị event, shell command, file/config sẽ ghi và quyền thực thi. Cài bằng cấu hình Muse được hỗ trợ; phải review command trước khi bật. | Người dùng xem command trước khi áp dụng. Hook không tự chạy trong quá trình preview. Cài xong có thể disable/remove. Cảnh báo hook thực thi code theo lifecycle và phụ thuộc trust/permission. | P1 |
| EXT-04 | Extension security | Chuẩn hóa an toàn cho Plugins/MCP/Hooks. | Scan nguồn, hiển thị provenance, version/hash, permission, update diff và cảnh báo lệnh tùy ý. Hook là shell command; MCP server có thể chạy process/HTTP. Áp dụng confirmation và audit. | Không cài extension âm thầm. Không đưa secret vào logs. Update plugin/hook/MCP phải hiển thị thay đổi quyền trước khi apply. | P0 |
| INT-01 | GitHub | Kết nối GitHub và quản lý từ Muse Desktop. | OAuth/GitHub App làm phương án ưu tiên; fine-grained token chỉ là fallback cho cá nhân. Tách quyền read/write; repo list, branch, commit, file changes, PR, issues, checks/actions và clone/open repo. Thao tác write/merge/close/delete cần confirmation. | Đăng nhập/ngắt kết nối. Chỉ truy cập repo trong phạm vi cấp quyền. Read-only mode mặc định; thao tác ghi có confirmation và audit. Hết hạn token phải có flow reconnect. | P1 |
| INT-02 | Vercel | Kết nối Vercel và quản lý từ Muse Desktop. | Dùng Vercel REST API/CLI với token scope tối thiểu. Hiển thị teams/projects/deployments, build status/logs, domains và deployment URLs. Quản lý env vars có phân quyền; tuyệt đối không hiển thị plaintext secret sau khi lưu. Deploy/rollback/env mutation cần confirmation. | Xem được projects/deployment history/status. Có thể trigger deploy/rollback khi user xác nhận. Token được mã hóa trong OS secret store và có chức năng disconnect/revoke guidance. | P1 |
| UI-01 | Background themes | Cho phép thay đổi ảnh nền; đóng gói sẵn 5 background mặc định và cho phép người dùng thêm ảnh. | Thiết kế 5 artwork mặc định local, có preview thumbnail, cover/contain/position/overlay/blur/opacity. Cho phép add/remove/reset ảnh custom. Hỗ trợ kiểm tra kích thước và định dạng, tránh ảnh quá lớn gây chậm. | Có tối thiểu 5 lựa chọn mặc định. Có thể thêm/xóa ảnh custom. Ảnh nền không làm giảm contrast của text/control; reset về theme mặc định hoạt động. | P2 |
| UI-02 | Font per section | Cho phép thay đổi font từng khu vực UI. | Settings → Appearance/Fonts: Chat, Code, Sidebar, Editor/Input, Panels, Headings. Mỗi vùng có font family, size, weight/line-height; preset và reset. Fallback font hỗ trợ tiếng Việt và glyph cần thiết. Không dùng font không rõ license. | Có thể đổi font một khu vực mà không đổi toàn bộ app. Cấu hình được lưu và phục hồi sau restart. Không tràn layout ở font lớn/nhỏ. | P2 |
| UI-03 | Cursor packs | Thay đổi cursor trong ứng dụng; có ít nhất 5 mẫu mặc định và cho phép import mẫu riêng. Cần thiết kế preview để người dùng duyệt trước khi áp dụng. | Thiết kế tối thiểu 5 cursor pack; preview trong trang Settings, chỉ apply sau khi người dùng bấm xác nhận. Cho phép import cursor asset hợp lệ; giới hạn kích thước, định dạng và hotspot. Chỉ thay đổi cursor bên trong cửa sổ Muse Desktop, không thay cursor hệ điều hành ngoài app. | Có ít nhất 5 pack hoạt động; preview không thay cursor đang dùng; Apply/Cancel/Reset hoạt động. Import file sai/ quá lớn bị từ chối. Bộ cursor mặc định chưa được bật trước khi người dùng duyệt thiết kế. | P2 |
| UI-04 | Layout density | Thu gọn input, dropdown và kích thước tổng thể; giảm khoảng trống dư thừa nhưng không làm UI quá nhỏ. | Audit design token: control height, spacing, panel padding, row height, card gaps, sidebar width, typography. Tạo density levels (Comfortable/Compact) hoặc tinh chỉnh default vừa phải. Kiểm tra scaling/DPI và keyboard focus. | Input/dropdown nhỏ hơn hiện tại nhưng đủ vùng click. Layout cân đối ở các màn hình phổ biến và scaling 100–150%. Không có nội dung bị cắt hoặc vùng trống bất hợp lý. | P1 |
| OS-01 | Linux build | Phát hành phiên bản Muse Desktop cho Linux. | Tách OS-specific service: paths, secret store (Secret Service/libsecret), process spawn, clipboard, file picker, notifications, auto-update, Docker engine. Build targets x64 và đánh giá arm64; gói AppImage/deb/rpm theo khả năng đóng gói. CI kiểm tra. | Cài/chạy/gỡ trên distro Linux mục tiêu. CLI detect/login/serve, chat, file picker, media, clipboard, Docker, temp, trash, secret storage hoạt động. Có ma trận distro/package được hỗ trợ. | P1 |
| STORE-01 | Trash | Thêm Thùng rác riêng trong app; tự xóa vĩnh viễn sau 7 ngày. | Soft-delete session/conversation và metadata vào App Data Trash. Lưu `deletedAt`, `expiresAt`, scope/project reference. Restore giữ nguyên session ID, messages, attachments và project relation. Cleanup job xóa sau 7 ngày; cleanup không chạm session active. | Có Restore/Delete permanently. Item quá 7 ngày bị xóa tự động. Test restart giữa thời gian chờ; restore không mất attachment hoặc gán sai scope. | P1 |
| STORE-02 | Storage/cache observability | Quản lý dung lượng Library, Memory, RAG, Cache, Trash và Temp. | Trang Storage tổng quan theo nhóm, có clear/cleanup từng nhóm. Xác định rõ loại dữ liệu có thể tái tạo và loại dữ liệu gốc. Có DB migration, backup/export và integrity check. | Người dùng biết dữ liệu nào sẽ bị xóa trước khi xác nhận. Không có nút clear cache xóa nhầm Library/chat/memory. Có báo lỗi khi DB không mở được và phương án phục hồi. | P1 |

## 4. Luồng giao diện và nghiệp vụ đích

### 4.1 Startup và quản lý chat

```text
Mở Muse Desktop
       |
       v
   Dashboard (Home, không phải tab chat)
       |
       +----> Cuộc trò chuyện mới (project chưa chọn)
       |              |
       |              +----> Chat chung (projectId = null)
       |
       +----> Cuộc trò chuyện mới + chọn project
       |              |
       |              +----> Chat thuộc project được chọn
       |
       +----> Mở History
                      |
                      +----> Chat chung
                      +----> Chat thuộc từng project

Đóng tab chat cuối cùng --------------------> Dashboard
Mở chat mới khi Dashboard đang hiển thị ---> Ẩn Dashboard, mở chat tab
Khởi động lại app --------------------------> Dashboard, không restore tab cũ
```

**Quy tắc dữ liệu:**
- `projectId = null` đại diện chat chung, không phải project `Khác`.
- Project list chỉ chứa các project thực tế đã ghim/tạo.
- Không bắt người dùng đặt tên session; History hiển thị thời gian và đoạn preview.
- Xóa chat chuyển vào Trash; chỉ hard-delete khi đủ 7 ngày hoặc người dùng chọn Delete permanently.

### 4.2 Sidebar

**Left Sidebar**
- `Cuộc trò chuyện mới`
- `Cuộc trò chuyện chung`
- Nhóm `Dự án` và danh sách project
- `Thư viện` — mở popup
- `Thùng rác`
- Các mục Workflows/Tác vụ nếu vẫn cần — mở popup theo chuẩn chung
- Bỏ `File Explorer` khỏi Left Sidebar
- Bỏ input `Tìm kiếm session theo tên`

**Right Sidebar trong chat**
- Tab `Cây thư mục`: cây project, search file, tag file vào prompt.
- Tab `Thay đổi`: danh sách file đã thay đổi theo Git, filter staged/unstaged/untracked/deleted/renamed.
- Click file trong `Thay đổi` mở Diff Viewer.

### 4.3 Library, attachments và phân tích

```text
File được thêm vào Library
        |
        v
Tạo/tra cứu blob theo content hash
        |
        +----> Lưu metadata + preview + loại file
        |
        +----> Phân tích khi được yêu cầu/được bật
        |          |
        |          +----> Lưu analysis version + nguồn + thời điểm
        |
        +----> Chọn file Library trong composer
                   |
                   v
              Chat message tham chiếu attachmentId
                   |
                   v
              Khi gửi: kiểm tra quyền và tạo payload cho Muse CLI
```

- Không upload lại blob nếu file đã có trong Library và hash không đổi.
- Nội dung phân tích không tự động thay thế file gốc.
- Khi hash file đổi, đánh dấu phân tích cũ là stale.
- Nút Phân tích lại tạo version mới, không ghi đè lịch sử.
- Context analysis chỉ được thêm vào prompt khi liên quan, tránh gửi trùng file và analysis.

### 4.4 Temp file invariant

```text
Windows: %LOCALAPPDATA%/Muse Desktop/temp
Linux:   $XDG_CACHE_HOME/muse-desktop/temp
         (fallback ~/.cache/muse-desktop/temp)

          temp/
            <task-id>/
              manifest.json
              input/
              working/
              output/
```

- Không tạo `.tmp`, temp folder hoặc file staging trong project root.
- Mọi module phải gọi chung `TempFileManager`; cấm tự gọi `os.tmpdir()` hoặc tạo temp riêng nếu không đăng ký vào manager.
- Nếu runtime Docker/remote cần bản sao trong host đó, sử dụng một temp root đã cấu hình cho runtime; ghi lại owner/task và cleanup theo manifest.
- Temp Manager phải bảo vệ symlink/path traversal, không xóa file đang được process sử dụng và cho phép người dùng dọn file đã hoàn thành.

## 5. Thiết kế Remote, Pipeline và Telegram

### 5.1 Remote Muse Host Gateway

Muse Desktop hiện nói chuyện với `muse serve` qua JSON-RPC/MSP trên stdio. Tài liệu Muse công bố session protocol để ứng dụng khác điều khiển session; không nên hiểu điều này là `muse serve` tự có HTTP endpoint public.

Kiến trúc khuyến nghị:

```text
Muse Desktop
    |
    | HTTPS / WebSocket + TLS + auth token
    v
Remote Muse Host Gateway
    |
    | stdio JSON-RPC / MSP
    v
muse serve (Muse Code CLI)
    |
    +---- workspace trên remote host
    +---- Muse CLI auth/config/session
```

Gateway tối thiểu cần:
- Pairing/token issuance và revoke; ưu tiên short-lived access token.
- TLS bắt buộc, endpoint allow-list, chống replay và giới hạn request size.
- Capability/version handshake; từ chối protocol không tương thích.
- Mapping project/workspace, path và attachment; không cho remote host đọc đường dẫn ngoài vùng được cấp.
- Heartbeat, reconnect, request ID/correlation, event ordering và audit log.
- Permission/approval phải được chuyển xuyên suốt; Gateway không được tự phê duyệt hành động.
- Không expose raw stdio, shell port hoặc credential CLI ra Internet.

### 5.2 Pipeline Runner

```text
Muse Desktop -> Create Pipeline Job -> Runner -> muse exec
                                   |             |
                                   |             +-> stdout/stderr/exit status
                                   |             +-> test/lint/build gates
                                   +-> Artifacts / logs / result -> Desktop
```

- Một pipeline run là job có trạng thái, không phải tab chat.
- Bắt buộc có timeout, max model steps, cancel, permission profile và artifact retention.
- Kết quả của Muse (`exit code`) không thay thế kết quả kiểm thử của repository.
- Job headless dùng cơ chế authentication phù hợp CI; không giả định browser login tương tác có sẵn trên runner.

### 5.3 Telegram Bridge hoạt động độc lập với Desktop

```text
Telegram user
     |
     v
Telegram Bot API
     |
     v
Telegram Worker (Windows service / Linux service / cloud)
     |
     +---- user/chat allow-list + rate limit + audit
     |
     v
Muse CLI Host / Remote Muse Host
     |
     v
Muse response -> Telegram Bot API -> Telegram user
```

- Long polling phù hợp khi worker chủ động kết nối outbound; webhook phù hợp khi có endpoint HTTPS public.
- Nếu Muse Desktop đóng nhưng worker local còn chạy thì Telegram tiếp tục hoạt động.
- Nếu máy local tắt, worker phải chạy trên server/cloud luôn bật; không thể bảo đảm xử lý bằng máy đã tắt.
- Bot token lưu trong OS secret store hoặc secret manager phía server; không ghi vào file JSON plaintext, console log, audit log hoặc prompt.
- Bắt buộc pairing/allow-list người dùng và chat ID; từ chối user chưa cấp quyền.
- Lệnh có side effect phải theo approval policy; không bật `--yolo`/tắt sandbox chỉ để Telegram bot có thể tự động chạy.
- Telegram Bridge là chức năng giao tiếp. Chỉ cài Telegram MCP khi cần cung cấp tool Telegram cho agent trong một session.

## 6. Kiến trúc lưu trữ đề xuất

Tất cả thư mục sau thuộc App Data của Muse Desktop, không thuộc project:

| Store | Nội dung | Có thể xóa độc lập? | Ghi chú |
|---|---|---|---|
| `library/` | File gốc, metadata, thumbnails | Có, sau khi kiểm tra tham chiếu | Dùng content hash để chống trùng |
| `attachments/` | Blob và mapping attachmentId | Chỉ khi không còn tham chiếu | Có thể hợp nhất vật lý với Library nếu storage abstraction hỗ trợ |
| `analysis/` | Kết quả phân tích và lịch sử phiên bản | Có | Phải giữ nguồn và hash file |
| `memory/` | Memory dài hạn do người dùng quản lý | Có | Phân biệt Global/Project/General Chat |
| `rag/` | Chat chunks, index và metadata nguồn | Có thể rebuild | Không trộn namespace giữa các project |
| `cache/` | Dữ liệu tạm có thể tái tạo, summaries/cache | Có | Không bao gồm blob gốc, memory hoặc chat history |
| `trash/` | Soft-deleted sessions/conversations | Tự xóa sau 7 ngày | Restore được trong thời hạn |
| `temp/` | File trung gian trong quá trình chạy | Có theo lifecycle/TTL | Một root duy nhất cho mọi task/session |
| `db/` | Metadata DB và migration | Không xóa thủ công | Có backup/integrity check |

Có thể dùng SQLite với schema migration cho metadata, full-text index và quan hệ. Vector search là phần tùy chọn; không được yêu cầu thêm model provider từ xa. Nếu sử dụng embedding local, phải đo dung lượng, tốc độ, chất lượng retrieval và cung cấp nút rebuild index.

## 7. Quy tắc tối ưu token và quota

Không thể cam kết giảm 100% token/quota trong mọi yêu cầu mà vẫn đảm bảo cùng chất lượng. Mức tiêu thụ còn phụ thuộc prompt, output, tool calls, model, CLI và độ khó tác vụ. Yêu cầu có thể nghiệm thu là **giảm lãng phí đo được, không suy giảm chất lượng**.

| Biện pháp | Quy tắc |
|---|---|
| Context | Không gửi toàn bộ session/project history mặc định. Chọn phần liên quan bằng current turn, summary và RAG top-k. |
| Project context | Dùng file summary có timestamp/hash; chỉ refresh khi file đầu vào liên quan thay đổi. |
| Code context | Ưu tiên diff và vùng code liên quan; không gửi toàn bộ file/repository khi không cần. |
| Attachments | Dùng attachmentId/hash, không upload hoặc phân tích lại file không đổi. |
| Tool output | Giới hạn output dài; giữ phần lỗi, kết quả, đường dẫn và dòng liên quan; cho phép xem full output khi cần. |
| Memory | Chỉ inject mục liên quan, có giới hạn token; người dùng có thể tắt hoặc loại trừ. |
| RAG | Namespace theo project/chat chung, top-k và token budget; không nhồi tất cả kết quả truy xuất vào prompt. |
| Cache | Cache metadata/listing/schema và kết quả không thay đổi; không dùng cache lỗi thời cho code hoặc trạng thái live. |
| Model choice | Giữ lựa chọn ưu tiên chất lượng; không tự chuyển sang model yếu khi tác vụ code phức tạp. |
| Background work | Không chạy summary, re-analysis, index bằng model hoặc workflow nền nếu chưa có trigger/quyền phù hợp. |
| Retry | Không retry model call vô hạn; có retry budget, backoff và nhận diện lỗi không retry được. |
| Measurement | Đo input/output tokens, số calls, retries, latency, task success/test pass rate và quota trước/sau. |

**Điều kiện đạt:** cùng một bộ tác vụ kiểm thử, token trung bình và model calls giảm so với baseline trong khi tỷ lệ hoàn thành, chất lượng code và test pass rate không suy giảm đáng kể. Mọi đánh đổi chất lượng phải được báo cáo, không che giấu bằng một con số tiết kiệm token.

## 8. UI Personalization chi tiết

### 8.1 Background
- Có 5 background artwork mặc định đóng gói cùng ứng dụng.
- Cho phép thêm ảnh cá nhân, preview, chọn vị trí/crop/overlay/blur/opacity.
- Có nút reset và xóa background cá nhân.
- Lưu ảnh trong App Data, không copy vào project.

### 8.2 Font theo khu vực
- Khu vực tối thiểu: Chat, Code, Composer/Input, Sidebar, Panel, Heading.
- Cho phép chọn family, size, weight và line-height.
- Có preview ngay trong Settings và reset riêng từng khu vực.
- Dùng fallback phù hợp Unicode/tiếng Việt; không phụ thuộc font không được cấp phép.

### 8.3 Cursor packs
- Thiết kế tối thiểu 5 bộ cursor riêng cho Muse Desktop.
- Người dùng phải xem preview và chủ động Apply; chưa được tự đổi cursor đang dùng khi mới cài app.
- Cho phép thêm custom pack; kiểm tra file, kích thước và hotspot.
- Chỉ áp dụng trong cửa sổ ứng dụng, không thay đổi cursor toàn hệ điều hành.

### 8.4 Layout density
- Tinh chỉnh input, dropdown, button, card, sidebar, tab và panel đồng bộ bằng design tokens.
- Default cần gọn hơn hiện tại nhưng không thu nhỏ vùng click, nội dung hoặc focus ring.
- Có thể cung cấp `Comfortable` và `Compact`; không nên tạo quá nhiều mức density khó quản lý.

## 9. Kiểm thử bắt buộc

| Nhóm test | Kịch bản bắt buộc |
|---|---|
| CLI contract | CLI 1.5.0 và bản được hỗ trợ; schema mới; method không có trong allow-list; handshake thất bại; CLI bị kill giữa turn. |
| Session/navigation | Startup Dashboard; không restore old tabs; New Chat chung; New Chat project; đóng tab cuối; mở History; restore từ Trash. |
| Usage | So sánh trực tiếp với output CLI ở 5-hour/week; reset/rollover; timezone; null/zero; stale cache; API error. |
| Workflows | Engine present/absent; auto-start thật do CLI; event gap; pause/resume/cancel; retry/skip; stale child attempt; restart giữa workflow. |
| Storage | App Data không nằm trong project; project không nhận file temp; DB migration; duplicate attachment hash; cleanup cache; trash TTL 7 ngày. |
| Security | Token redaction; untrusted endpoint; permission denial; sandbox off warning; MCP/Hook preview; Telegram allow-list; GitHub/Vercel least privilege. |
| Diff/files | Added/modified/deleted/renamed/staged/untracked/binary; file path có spaces; Git unavailable; file ngoài project bị chặn. |
| Media | Image lightbox/copy/download/edit; video playback/download; generated_videos; file quá lớn; sai MIME; traversal/symlink. |
| UI | Keyboard navigation, context menu, Markdown streaming, reduced motion, background/font/cursor preview, DPI/scaling. |
| Telegram | Worker chạy khi Desktop đóng; worker local restart; cloud worker; token revoke; duplicate update; rate limit; unauthorized chat. |
| Remote/pipeline | Gateway reconnect/version mismatch; TLS invalid; job timeout/cancel; output artifacts; workspace mapping; no duplicate command on retry. |
| Linux | Install/uninstall; process lifecycle; file path; secret store; clipboard; file dialog; Docker; temp; trash; auto-update. |
| Quality/quota | Bộ prompt chuẩn cho chat, code, debugging, image/media; so sánh token/calls/latency và test pass rate trước-sau. |

### Definition of Done cho mỗi issue

- Có acceptance criteria kiểm chứng được.
- Có unit test cho logic thuần và integration test cho IPC/MSP/storage.
- Có UI/E2E test cho luồng người dùng chính.
- Có xử lý loading/empty/error/permission denied/offline.
- Có log chẩn đoán nhưng không chứa secret.
- Có migration/rollback hoặc cách phục hồi dữ liệu nếu thay đổi schema.
- Có cập nhật tài liệu người dùng và tài liệu kiến trúc.
- Không ảnh hưởng session/file/config đang tồn tại ngoài migration được định nghĩa.

## 10. Thứ tự triển khai đề xuất

| Phase | Phạm vi | Kết quả cần có |
|---|---|---|
| Phase 0 — Compatibility & safety | CORE-01, CORE-02, CORE-03, EXT-04, USG-01, FLOW-01 | Muse CLI compatibility matrix, diagnostics, usage/week chính xác, workflow thật và security baseline. |
| Phase 1 — Navigation & data foundation | NAV-01…NAV-05, STORE-01, STORE-02, TEMP-01, LIB-01…LIB-03 | Luồng Dashboard/Chat/History đúng, Trash 7 ngày, Library/Attachment/Temp store ngoài project. |
| Phase 2 — Chat & Developer Experience | CHAT-01…CHAT-05, DEV-01, DEV-02, UI-04 | Markdown, context menu, image viewer, mascot, artifact viewer, changed files và Diff Viewer. |
| Phase 3 — Context & quota | MEM-01…MEM-03, CACHE-01, TOK-01 | Cá nhân hóa, Memory, RAG, cache, đo lường token/quota và bộ kiểm thử chất lượng. |
| Phase 4 — Extensions & integrations | EXT-01…EXT-03, INT-01, INT-02, TG-01…TG-03 | Catalog extension, GitHub/Vercel và Telegram worker/service. |
| Phase 5 — Remote & pipeline | REMOTE-01, REMOTE-02 | Remote Muse Host Gateway và Pipeline Runner tách biệt. |
| Phase 6 — Personalization & Linux release | UI-01…UI-03, OS-01 | 5 background, font theo khu vực, cursor packs được duyệt, Linux packages. |

Phase có thể chạy song song khi không phụ thuộc schema/storage; tuy nhiên không nên triển khai UI tích hợp lớn trước khi hoàn tất Phase 0 và data model ở Phase 1.

## 11. Các điểm cần xác nhận trước khi code

1. **Remote Gateway:** chốt ưu tiên host local khác máy trong LAN, VPS/cloud hay cả hai. Đặc tả hiện thiết kế hỗ trợ cả hai nhưng cần xác định kiểu triển khai đầu tiên.
2. **Telegram:** chốt worker local service hay cloud server là mode mặc định. Muốn Telegram hoạt động khi máy cá nhân tắt thì bắt buộc dùng host luôn bật.
3. **Cursor packs:** cần trình bày bản preview tối thiểu 5 mẫu và nhận duyệt trước khi đặt làm bộ mặc định/apply.
4. **Backgrounds:** cần preview 5 artwork mặc định trước release; có thể thay ảnh trong Settings sau đó.
5. **Linux target:** chọn distro/package ưu tiên để làm CI đầu tiên; Muse CLI hỗ trợ Linux không đồng nghĩa mọi tính năng Electron/Docker/native đều tự động tương thích.
6. **Workflow auto-start:** chỉ bật UI orchestration khi CLI báo workflow capability khả dụng. Nếu yêu cầu “tự chạy workflow khi cần” cần làm rõ đó là auto-orchestration nội tại của Muse CLI hay một trigger rule do Desktop quản lý; không tự suy luận tạo workflow mới khi engine không hỗ trợ.

## 12. Những việc không nằm trong phạm vi

- Không thêm Codex, Claude, Antigravity hoặc provider AI/coding agent khác.
- Không thay Muse Code CLI bằng một agent runtime tự viết.
- Không expose `muse serve` stdio trực tiếp ra Internet.
- Không tự động cho phép mọi tool hoặc tắt sandbox để Telegram/pipeline hoạt động.
- Không lưu Library, Memory, RAG, Cache, Trash hoặc Temp trong thư mục dự án.
- Không cam kết token/quota luôn giảm một tỷ lệ cố định bất kể loại tác vụ.

## 13. Tài liệu tham chiếu

### Repository hiện tại
- [README.md — Muse Desktop](https://github.com/DinhDuyQuang/muse-meta-desktop/blob/main/README.md)
- [docs/architecture.md](https://github.com/DinhDuyQuang/muse-meta-desktop/blob/main/docs/architecture.md)
- [docs/requirements-v0.4.md](https://github.com/DinhDuyQuang/muse-meta-desktop/blob/main/docs/requirements-v0.4.md)

### Muse Code / MSP
- [Muse Code Changelog](https://dev.meta.ai/docs/muse-code/changelog) — kiểm tra phiên bản 1.5.0 phát hành 16/12/2026 và thay đổi schema/runtime.
- [Muse Code Overview](https://dev.meta.ai/docs/muse-code) — nền tảng, Linux/Windows, `muse serve`, `muse exec`, workflow availability.
- [Muse Code Extending and Automating](https://dev.meta.ai/docs/muse-code/extending) — Skills, Hooks, MCP, headless/pipeline và cấu hình extension.
- [Muse Code Permissions and Safety](https://dev.meta.ai/docs/muse-code/permissions) — approval, sandbox và permission boundary.

### Tích hợp
- [Telegram Bot API](https://core.telegram.org/bots/api) — bot token, getUpdates và webhook.
- [GitHub token security](https://docs.github.com/en/rest/authentication/keeping-your-api-credentials-secure) — lựa chọn credential và least privilege.
- [GitHub App installation authentication](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation) — installation token và quyền truy cập.
- [Vercel REST API](https://vercel.com/docs/rest-api) — quản lý project/deployment qua API.
- [Vercel Access Tokens](https://vercel.com/docs/accounts/access-tokens) — phạm vi token và lưu trữ bảo mật.

---

**Ghi chú triển khai:** Đây là đặc tả yêu cầu hợp nhất, không phải xác nhận rằng toàn bộ tính năng đã được code hoặc mọi method đã có sẵn trong Muse CLI. Trước mỗi nhóm triển khai, cần kiểm tra schema/capability của CLI thực tế và cập nhật ma trận tương thích.
