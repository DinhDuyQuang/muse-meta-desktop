# Hướng dẫn sử dụng Muse Desktop (v0.6)

Muse Desktop là giao diện cửa sổ cho Muse Code CLI. Mọi việc thực thi (model, công cụ, file) vẫn do CLI làm; Desktop hiển thị và gửi lệnh của bạn. Thao tác nào có thể dùng model (tính vào hạn mức) đều cần bạn bấm, và các thao tác tốn hạn mức ngoài lượt chat thường đều hỏi xác nhận trước.

## Trang chủ

App luôn mở ở Trang chủ, không mở lại tab của lần trước. Trang chủ không phải là tab và không có ô chat:

- Lời chào và tóm tắt: số workflow đang chạy, số tác vụ nền, hạn mức tuần còn lại.
- Nút **Cuộc trò chuyện mới** mở một tab chat mới (giống nút cùng tên ở sidebar, hoặc `Ctrl+T`).
- Ô hạn mức: cửa sổ 5 giờ và hạn mức tuần của cả tài khoản.
- Lối tắt **Workflows** và **Tác vụ nền**: mở danh sách dạng popup (Esc hoặc nút Đóng để đóng).
- **Trạng thái runtime:** phiên bản Muse CLI, chạy trên máy này hay Docker, sandbox, tự động cho phép; "Cài đặt" mở trang cài đặt runtime.
- Cuộc trò chuyện gần đây của mọi dự án và workflow đang chạy. Bấm một dòng để mở.

Tạo cuộc trò chuyện mới thì Trang chủ ẩn đi. Nút **Trang chủ** (biểu tượng ngôi nhà đầu thanh tab) hoặc logo Muse Desktop ở sidebar đưa bạn về Trang chủ mà không đóng tab nào. Đóng tab cuối cùng thì app tự về Trang chủ.

## Cuộc trò chuyện mới, dự án và Gần đây

Bấm **Cuộc trò chuyện mới** (sidebar, Trang chủ hoặc nút `+` trên thanh tab) để chọn nơi chat chạy:

- **Không chọn dự án (chat chung)** là mặc định. Muse CLI làm việc trong thư mục chat chung của Desktop (`%LOCALAPPDATA%\Muse Desktop\data\general`), không đụng tới dự án nào. File Explorer bên phải hiện thư mục này.
- Một **dự án đã ghim**: chat chạy trong thư mục dự án và nằm trong nhóm của dự án ở sidebar.
- **Thêm dự án…** chọn một thư mục, ghim nó rồi chọn luôn.

Enter hoặc **Tạo** để mở tab, Esc để đóng. `Ctrl+T` mở cuộc trò chuyện mới cùng dự án với tab đang xem (hoặc chat chung khi chưa có tab).

## Sidebar

Từ trên xuống: logo (về Trang chủ), **Cuộc trò chuyện mới**, **Workflows**, **Tác vụ nền**, **Lịch sử**, **Thư viện**, **Thùng rác** (kèm số mục), nhóm **Dự án**, nhóm **Gần đây**, rồi hồ sơ và nút Cài đặt. Không còn nhóm "Khác", ô tìm session theo tên hay mục File Explorer (File Explorer nằm bên phải khung chat, bật/tắt bằng `Ctrl+Shift+E`).

- **Dự án:** bấm chữ **Dự án** để thu gọn/mở cả nhóm. Nút phễu mở menu **Lần dùng gần nhất** / **Sắp xếp theo tên** và **Ẩn dự án chưa có chat**. Nút `+` ghim một thư mục. Mỗi dự án có biểu tượng theo loại dự án (Node.js, TypeScript, Python, Rust, Go, Java, .NET, Flutter, Ruby, PHP, C/C++, Docker, hoặc thư mục), Desktop tự nhận ra từ các file ở cấp đầu (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`…). Bấm vào dự án để mở danh sách chat của nó, hoặc "Không có cuộc trò chuyện nào".
- **Gần đây:** các chat chung (không có nhãn) và chat ở thư mục chưa ghim (có nhãn tên thư mục), mới nhất ở trên, kèm thời gian.
- **Chuột phải** (hoặc `Shift+F10` trên dòng đang chọn): trên một chat là các thao tác của nó; chat ở thư mục chưa ghim có thêm **Ghim thành dự án**. Trên một dự án: **Cuộc trò chuyện mới ở đây**, **Đổi biểu tượng…** (chọn trong lưới, hoặc **Tự nhận diện** để quay về biểu tượng tự đoán; lựa chọn lưu trong `userSettings.json`), mở terminal/Explorer, copy đường dẫn, **Bỏ ghim (không xoá gì)**.

## Popup Workflows, Tác vụ nền, Lịch sử

Ba mục này mở dạng popup trên Trang chủ hoặc khung chat. Đóng bằng nút **Đóng**, `Esc` hoặc bấm ra ngoài popup; phím Tab chỉ đi trong popup và khi đóng, focus về lại nút đã mở. Mở lại thì popup giữ nguyên bộ lọc và danh sách đã tải. Popup chỉ xem, không tạo session và không dùng model.

**Lịch sử** liệt kê mọi cuộc trò chuyện, mới nhất trước, kèm thời gian và đoạn đầu tin nhắn; chip lọc **Tất cả**, **Chat chung** và từng dự án đã ghim; **Tải thêm** để xem cũ hơn. Không có ô tìm theo tên. Bấm một dòng để mở chat đó.

## Thùng rác

**Xoá session…** (menu của chat, chuột phải hoặc phím `Delete`) chuyển thư mục của chat vào Thùng rác của Muse Desktop (`%LOCALAPPDATA%\Muse Desktop\data\trash`), không còn dùng Thùng rác của Windows. Chat nằm đó 7 ngày rồi tự xoá vĩnh viễn (Desktop dọn lúc mở app và mỗi 6 giờ). Trong lúc đó Muse CLI không thấy chat này, kể cả `muse resume` trong terminal.

Popup **Thùng rác** liệt kê từng chat với tiêu đề, phạm vi (**Chat chung**, tên dự án hoặc tên thư mục), thời điểm xoá và số ngày còn lại. **Khôi phục** đưa chat về đúng chỗ cũ và nó hiện lại ở sidebar; nếu Muse CLI chưa thấy lại nó, Desktop khởi động lại kết nối khi không có lượt chat nào đang chạy. **Xoá vĩnh viễn** (một chat) và **Dọn sạch thùng rác** (tất cả) luôn hỏi lại, vì dữ liệu bị xoá khỏi đĩa và không khôi phục được. Khi chạy CLI trên Docker, Desktop không xoá được session.

## Thư viện

Popup **Thư viện** giữ file của bạn trong thư mục dữ liệu của Muse Desktop (`%LOCALAPPDATA%\Muse Desktop\data\library`), không nằm trong dự án nào, nên không bao giờ hiện trong `git status`. Bấm **Thêm file…** hoặc kéo thả file vào popup (tối đa 200 MB mỗi file). Cùng một nội dung chỉ được lưu một lần, kể cả khi tên file khác. Tìm theo tên (không cần gõ dấu), lọc theo loại, ngày thêm, tag và dung lượng; chọn một file để xem trước ảnh/video, đổi tên, gắn tag hoặc **Xoá** (có xác nhận). File đang được một cuộc trò chuyện dùng thì không xoá được.

**Phân tích** (ảnh và video): bấm **Phân tích** trong khung xem trước, xác nhận (hộp thoại có nhãn "Dùng model": lượt này tính vào mức sử dụng). Muse Desktop gửi file kèm một yêu cầu phân tích cố định trong một cuộc trò chuyện riêng, không hiện ở sidebar, Lịch sử hay Trang chủ, rồi lưu câu trả lời thành phiên bản 1. **Phân tích lại** tạo phiên bản mới; các phiên bản cũ ở **Lịch sử phân tích**. **Thay file…** đổi nội dung của mục (giữ tên và tag); bản phân tích cũ được giữ nhưng có nhãn **Cũ: file đã đổi**. Khi đính kèm file có bản phân tích hiện hành vào chat, chip có nút **Kèm phân tích** (mặc định tắt): bật lên thì nội dung phân tích được thêm vào tin nhắn trong khối `<muse-desktop-analysis>`.

## Hạn mức (vòng tròn cạnh nút Gửi)

Trong khung chat, vòng tròn cạnh nút Gửi hiện % đã dùng của khối gần chạm hạn mức nhất (cửa sổ 5 giờ hoặc tuần). Màu thường dưới 70 %, cảnh báo từ 70 %, nguy hiểm từ 90 %. Số liệu là của cả tài khoản (mọi session, mọi đoạn chat) và giống hệt số ở Trang chủ.

- Di chuột lên vòng tròn để xem nhanh; bấm vào (hoặc gõ `/usage`) để ghim popover. Esc, bấm ra ngoài hoặc bấm lại vòng tròn để đóng.
- Popover có khối 5 giờ và tuần (thanh %, giờ đặt lại theo múi giờ của bạn, kèm UTC±hh:mm), thời điểm lấy số liệu và nút **Làm mới**. Desktop tự làm mới mỗi 5 phút bằng `usage/refresh`, không dùng model.
- **Dữ liệu cũ:** số liệu lấy từ lần chạy trước, lần làm mới gần nhất lỗi, hoặc cũ hơn 15 phút.
- % có thể vượt 100 % nếu Muse CLI báo như vậy. Khối đã qua giờ đặt lại không hiện % tới khi có số liệu mới.
- "Máy chủ chưa gửi số liệu" thường gặp ở đầu một cửa sổ mới, trước lượt dùng đầu tiên. Tài khoản không có gói đăng ký thì không có hạn mức 5 giờ và tuần.

Token, chi phí và ngữ cảnh của session đang mở nằm trong bảng **Trạng thái** (bấm thanh "Ngữ cảnh" trên header).

## Khi mất kết nối với Muse CLI

Nếu `muse serve` thoát hoặc bị treo, thanh **Mất kết nối với Muse CLI. Đang kết nối lại** hiện dưới thanh tab, kèm lần thử và đếm ngược. Desktop thử lại sau 1, 2, 4, 8, 16, 30 giây; bấm **Kết nối lại ngay** để khỏi chờ. Hết 6 lần, Desktop báo lỗi kèm hướng dẫn.

- Trong lúc chờ, tab và nội dung chat vẫn hiện (chỉ đọc).
- Desktop **không tự gửi lại** yêu cầu nào. Lệnh đang chờ lúc mất kết nối được báo "không rõ kết quả"; tin nhắn chưa gửi được nằm lại trong khung soạn để bạn xem rồi gửi lại nếu cần.
- Khi kết nối lại xong, các tab đang mở được đọc lại để hiện đúng những gì Muse CLI đã ghi.
- Desktop kiểm tra kết nối định kỳ khi rảnh, không dùng model.

## Quyền & Sandbox

Cài đặt ▸ **Quyền & Sandbox** hiện quyền Muse CLI đang chạy với: sandbox (bật, tắt hoặc không khả dụng), tin cậy dự án, chế độ phê duyệt, mạng trong sandbox, và bảng theo từng dự án đã ghim (tin cậy, giới hạn của session gần nhất).

- Mở rộng quyền (tắt sandbox, tin cậy mọi dự án, bật mạng trong sandbox, bật **Tự động cho phép**) luôn hỏi xác nhận. Tắt sandbox và bật Tự động cho phép còn phải tick ô "Tôi hiểu rủi ro…". Thu hẹp quyền áp dụng ngay.
- Các thao tác cài skill/MCP/plugin, xoá session, cập nhật CLI, mở session trong terminal, đổi runtime dùng chung một hộp thoại xác nhận: nguồn, phiên bản, quyền, cảnh báo và thay đổi (secret đã che).
- Mọi thao tác này được ghi vào nhật ký kiểm toán (đã che secret), xem ở Cài đặt ▸ Chẩn đoán ▸ **Nhật ký kiểm toán**. Chi tiết: [settings.md](settings.md#quyền--sandbox).

## Chẩn đoán

Cài đặt ▸ **Chẩn đoán**:

- Phiên bản Muse CLI, trạng thái tương thích (tối thiểu 1.4.28, đã kiểm thử 1.5.1), quyền được cấp.
- **Phương thức bị tắt:** chức năng Muse CLI không hỗ trợ và lý do (CLI cũ hơn, thiếu quyền, hoặc CLI báo không có phương thức này). Nút tương ứng trong app bị tắt kèm lý do.
- **Workflows:** workflow engine khả dụng, chỉ khi được yêu cầu, tắt, khả dụng một phần hay không khả dụng, kèm lý do (chế độ `run.workflow_trigger_mode`, các method `workflow/*`).
- **Dữ liệu ứng dụng:** thư mục dữ liệu của Desktop, đường dẫn và trạng thái cơ sở dữ liệu (`app.db`), phiên bản schema, kết quả `integrity_check`, bản sao lưu mới nhất và nút **Sao lưu ngay**.
- **File tạm:** mọi tác vụ tạm trong thư mục tạm duy nhất của Desktop (`%LOCALAPPDATA%\Muse Desktop\temp`), kèm chủ sở hữu và hạn; **Xoá** một tác vụ không còn dùng hoặc **Dọn file hết hạn**. Desktop không tạo file tạm trong dự án.
- Nhật ký thao tác với Muse CLI, stderr và nhật ký kiểm toán.

Nếu cơ sở dữ liệu của Desktop bị hỏng, vùng chính hiện màn hình lỗi (sidebar vẫn dùng được, Muse CLI vẫn chạy): **Khôi phục từ backup** (chọn một bản sao lưu), **Tạo cơ sở dữ liệu mới** (có xác nhận) hoặc **Thử lại**. File cũ không bị xoá mà được đổi tên thành `app.db.broken-…` hoặc `app.db.before-restore-…`. Desktop tự sao lưu trước mỗi lần nâng cấp schema và giữ 5 bản gần nhất.

## Lưu trữ

Cài đặt ▸ **Lưu trữ** đo dữ liệu của chính Muse Desktop theo nhóm: Thư viện, Memory, RAG, Cache, Thùng rác, File tạm và cơ sở dữ liệu. Mỗi thẻ có dung lượng, số file và nhãn **dữ liệu gốc** (mất là mất hẳn) hoặc **tái tạo được**. **Dọn…** liệt kê chính xác từng mục sẽ bị xoá trước khi bạn xác nhận, và chỉ xoá đúng các mục đó. Thư viện, Memory và cơ sở dữ liệu không có nút dọn (Thư viện xoá từng file trong popup Thư viện). Thẻ cơ sở dữ liệu có **Sao lưu ngay**, **Xuất bản sao lưu…** và **Kiểm tra toàn vẹn**. Chi tiết từng nhóm: [settings.md](settings.md#lưu-trữ).

## Workflows

Sidebar ▸ **Workflows** (hoặc lối tắt Workflows, "Xem tất cả" trên Trang chủ) mở popup liệt kê mọi workflow trong các session đang mở trên Desktop (tab đang mở hoặc session đã xem). Lọc theo Đang chạy / Tạm dừng / Đã xong / Tất cả. Mỗi thẻ có trạng thái, thanh tiến độ, danh sách bước (tên, trạng thái, model, thời gian, lý do lỗi) và subagent của workflow.

| Nút | Lệnh MSP | Dùng model? |
|---|---|---|
| Tạm dừng | `workflow/pause` | Không |
| Huỷ (hỏi xác nhận) | `workflow/cancel` | Không |
| Tiếp tục (hỏi xác nhận) | `workflow/resume` | Có |
| Bỏ qua bước (hỏi xác nhận) | `workflow/childControl` `skip` | Có thể (workflow chạy tiếp các bước sau) |
| Chạy lại bước lỗi (hỏi xác nhận) | `workflow/childControl` `retry` | Có |

Các lệnh chỉ là "đã nhận"; trạng thái mới hiện khi Muse CLI cập nhật workflow. Nếu bước vừa đổi lần chạy (attempt) trước khi lệnh tới, Desktop báo "Bước này vừa thay đổi, hãy thử lại" và không tự đoán lần chạy mới. Workflow của session chưa mở trên Desktop không hiện ở đây.

- Tạm dừng và Huỷ nạp session mà không để Muse CLI tự chạy tiếp lượt bị gián đoạn, nên không dùng model.
- Run của session chưa nạp (ví dụ sau khi Muse CLI khởi động lại) có nhãn **Chưa nạp**. Run không có id riêng không có nút điều khiển.
- Khi Muse CLI tắt workflow, popup này hiện thông báo và lý do; xem thêm ở Cài đặt ▸ Chẩn đoán ▸ Workflows.

## File Explorer và tag file vào chat

File Explorer là một sidebar bên phải khung chat. Nó luôn hiện file của dự án thuộc tab đang mở: chọn một dự án rồi bấm **Cuộc trò chuyện mới**, File Explorer hiện ngay thư mục của dự án đó. Đổi tab sang dự án khác thì File Explorer đổi theo, và giữ nguyên các thư mục đang mở của từng dự án.

- **Bật/tắt:** nút thư mục ở góc phải header hoặc `Ctrl+Shift+E` (sidebar trái không còn mục File Explorer). Kéo cạnh trái để đổi độ rộng (220–560 px). Trạng thái bật/tắt và độ rộng được lưu (`explorerOpen`, `explorerWidth` trong `userSettings.json`).
- **Tìm file/đường dẫn:** ô tìm ở đầu File Explorer tìm trong toàn bộ dự án, không chỉ các thư mục đang mở. Gõ một phần tên hoặc đường dẫn (`main/index`, `src\renderer`, `index ts`); mỗi từ phải có trong đường dẫn, tên file khớp được xếp trước. Nếu không có kết quả, Desktop thử khớp các ký tự theo thứ tự (`flexp` tìm được `FileExplorer.tsx`). Kết quả là thư mục thì bấm vào để mở nó trong cây. `↓` đi xuống danh sách, `Esc` xoá ô tìm.
- **Tag nhanh:** di chuột lên một dòng và bấm **@**, hoặc nhấp đúp vào file, hoặc chọn dòng bằng phím rồi bấm `Enter` (trong ô tìm, `Enter` tag kết quả đầu tiên). Mục được thêm thành chip trong khung soạn của tab hiện tại.
- **Tag nhiều mục:** đánh dấu bằng ô chọn, Ctrl + bấm, Shift + bấm (chọn một dải) hoặc phím cách, rồi bấm **Tag (N)** ở cuối File Explorer.
- Mở thư mục bằng cách bấm vào tên hoặc phím mũi tên phải; cây đọc từng cấp khi mở.
- **Tab Thay đổi (Git):** chuyển sang tab **Thay đổi** để xem các file đã sửa, thêm mới, xoá, đổi tên, đã stage hoặc chưa theo dõi; danh sách tự làm mới sau mỗi lượt chat và đánh dấu các file được sửa trong session hiện tại. Bấm vào file để mở **Diff Viewer** (chỉ đọc) xem dạng **Gộp** hoặc **Song song**, chuyển mốc so sánh (`Working tree` / `Index` / `HEAD`) và nhảy qua lại giữa các file.
- **Cá nhân hoá, Memory & RAG:** thiết lập hướng dẫn mặc định và ngân sách token ở Cài đặt ▸ **Cá nhân hoá**; quản lý ghi nhớ dài hạn theo phạm vi và chỉ mục tìm kiếm lịch sử chat (RAG) ở nút **Memory** trên sidebar; tạo tóm tắt dự án không tốn quota và dọn cache từng dự án ở Cài đặt ▸ **Lưu trữ**.
- Session thuộc thư mục chưa ghim: File Explorer đề nghị **Ghim thư mục này** trước khi đọc file.

Khi gửi, mỗi chip thành một mention `@đường/dẫn` ở đầu tin nhắn (thư mục có `/` ở cuối, ví dụ `@src/ @README.md`), đúng cú pháp của TUI. Bấm × trên chip để bỏ. File Explorer luôn ẩn `.git` và `node_modules`; trong một git repo, các mục mà `.gitignore` bỏ qua cũng bị ẩn. Desktop chỉ đọc thư mục bên trong dự án đã ghim (đường dẫn được kiểm tra trong tiến trình chính, kể cả symlink/junction).

## Nói thay vì gõ (voice)

Nút **micro** trong khung soạn:

1. Bấm micro để bắt đầu ghi (chấm đỏ và thời gian ghi hiện cạnh nút). Esc để huỷ.
2. Bấm lần nữa để dừng. Desktop đổi bản ghi sang WAV 16 kHz, rồi chạy `muse voice transcribe <file>` của Muse CLI (file tạm do Desktop tạo, xoá ngay sau đó). Lệnh này có thể dùng model.
3. Chữ được chèn vào vị trí con trỏ; bạn sửa rồi bấm Gửi.

Lần đầu, Windows có thể hỏi quyền micro. Nếu bị từ chối, bật lại ở Windows Settings ▸ Privacy & security ▸ Microphone. Desktop chỉ xin quyền micro (không camera) và chỉ cho trang của chính app.

**Đọc to:** di chuột lên một câu trả lời của Muse và bấm nút loa (Đọc to / Dừng đọc). Desktop dùng giọng đọc có sẵn của Windows, ưu tiên giọng tiếng Việt nếu máy có. Nếu Windows chưa có giọng đọc, cài ở Settings ▸ Time & language ▸ Speech (hoặc Language ▸ Tiếng Việt ▸ Speech).

## Ảnh và video

Mọi file đính kèm đi qua **Thư viện**: ảnh dán (Ctrl+V), file kéo thả và file chọn bằng nút kẹp giấy ▸ **Từ máy tính…** được lưu vào Thư viện trước (cùng nội dung chỉ lưu một lần), rồi hiện thành chip trong khung soạn. Nút kẹp giấy ▸ **Từ Thư viện…** mở Thư viện ở chế độ chọn (chọn nhiều, rồi **Đính kèm (N)**) để gửi lại file đã có mà không phải chọn lại file gốc. Khi bấm Gửi, Desktop kiểm lại file trong Thư viện (băm lại sha256) rồi mới gửi.

- **Ảnh:** png, jpg, gif, webp, tối đa 8 MB mỗi ảnh. Ảnh đi kèm lượt chat.
- **Video:** **mp4** hoặc **mov**, tối đa **50 MB**. Khi bấm Gửi, Desktop tải video lên session bằng `media/upload` (từng phần 1 MB, chỉ khi bạn bấm Gửi), rồi gửi lượt chat có video. Việc tải lên không tự gọi model; model chỉ xem video trong lượt chat bạn gửi.
- **File khác** (pdf, txt, âm thanh…) vẫn lưu được trong Thư viện nhưng không gửi được trong chat: Muse CLI 1.5.1 chỉ nhận ảnh và video trong một lượt chat. Trong chế độ chọn, các file đó bị tắt kèm lý do; Desktop không chép chúng vào thư mục dự án.
- Thư viện ghi lại lượt chat nào đã gửi file nào; file đang được chat dùng không xoá được. Khi một cuộc trò chuyện bị xoá vĩnh viễn khỏi Thùng rác, các tham chiếu của nó bị bỏ, file vẫn ở Thư viện.

**Xem ảnh và video Muse tạo ra:** khi câu trả lời hoặc kết quả công cụ nhắc tới một file ảnh/video trong thư mục làm việc của chat (png, jpg, gif, webp, mp4, webm, mov), Desktop hiện ảnh hoặc trình phát ngay trong khung chat, có nút **Tải về** (chọn nơi lưu). Đường dẫn có thể tuyệt đối hoặc tương đối với thư mục làm việc; đường dẫn có dấu cách được nhận khi nằm trong dấu nháy (`"…"`, `` `…` ``), trong link Markdown, trong `file:///…`, hoặc là đường dẫn tuyệt đối. Video của **Muse Video 2** nằm trong `generated_videos/`: khi câu trả lời chỉ ghi tên file video, Desktop tìm cả trong thư mục đó. Chat chung dùng thư mục `%LOCALAPPDATA%\Muse Desktop\data\general`, nên ảnh/video Muse tạo trong chat chung cũng hiện. Ảnh mà công cụ trả về cho model (ví dụ ảnh chụp màn hình) hiện kèm nhãn "từ công cụ", có **Tải về**, kể cả khi file gốc không nằm trong thư mục làm việc (Desktop đọc ảnh từ Muse CLI, không đọc file trên đĩa).

**File 3D (glb, fbx, usdz):** Desktop chưa có trình xem 3D; file hiện thành thẻ "Mô hình 3D" có **Mở** (mở bằng ứng dụng Windows gắn với loại file đó, ví dụ 3D Viewer hoặc Blender) và **Tải về**.

Desktop chỉ hiện và chỉ phục vụ file có đường dẫn thật (sau khi theo link/junction) nằm trong thư mục làm việc của session đó; file ở ngoài không hiện.

**Trình xem ảnh:** bấm vào ảnh (hoặc chuột phải ▸ **Xem ảnh**) để mở ảnh lớn. Cuộn chuột hoặc `+` `−` để phóng to/thu nhỏ quanh con trỏ, kéo hoặc phím mũi tên để di chuyển, `0` hoặc **Vừa khung** để thấy cả ảnh, `1` hoặc **100%** để xem kích thước thật (bấm đúp để đổi giữa hai chế độ), `Esc` để đóng. Thanh công cụ có **Sao chép** (png, jpg) và **Tải về**.

**Sửa ảnh (Muse Image 2, Muse CLI 1.5.0 trở lên):** trong trình xem ảnh, nhập yêu cầu ở mục **Chỉnh sửa** rồi bấm **Sửa ảnh…** và xác nhận (hộp thoại có nhãn "Dùng model": lượt này tính vào mức sử dụng). Desktop gửi một lượt trong chính cuộc trò chuyện đó, kèm ảnh và yêu cầu lưu kết quả thành file mới cạnh ảnh gốc (ví dụ `meo-v1.png`). Ảnh gốc không bị ghi đè: trước khi gửi, Desktop giữ một bản sao trong `%LOCALAPPDATA%\Muse Desktop\data\image-versions`. Khi lượt chạy xong, ảnh mới (file ảnh mà câu trả lời nhắc tới, được ghi sau lúc bắt đầu sửa) thành **Bản 1**, **Bản 2**… trong mục **Phiên bản**; **Bản gốc** hoặc **Về bản gốc** luôn hiện ảnh như lúc trước khi sửa. Lượt kết thúc mà không có ảnh mới thì phiên bản ghi "Không có ảnh mới" (Muse CLI hoặc model chưa sửa được ảnh này); Desktop không giả kết quả. Nếu Muse CLI cũ hơn 1.5.0 hoặc không nhận lượt chat mới, mục Chỉnh sửa ghi "Chưa hỗ trợ sửa ảnh" kèm lý do. Sửa được ảnh png, jpg, gif, webp tối đa 8 MB; mỗi ảnh một lượt sửa một lúc, và chỉ khi cuộc trò chuyện không có lượt nào đang chạy.

## Menu chuột phải trong khung chat

Chuột phải (hoặc `Shift+F10` khi đang ở khung soạn) mở menu theo vùng; phím mũi tên chọn mục, `Esc` đóng menu và trả con trỏ về chỗ cũ.

- **Khung soạn:** Cắt, Sao chép (khi có chữ được chọn), Dán (khi clipboard có chữ), **Dán ảnh** (ảnh png/jpg/gif/webp trong clipboard được lưu vào Thư viện và thành chip đính kèm, như Ctrl+V), Chọn tất cả. Cắt và Dán đi qua khung soạn nên `Ctrl+Z` hoàn tác được.
- **Tin nhắn** (của bạn và của Muse): Sao chép tin nhắn (toàn bộ nội dung gốc); nếu bạn đã bôi đen một đoạn thì có thêm Sao chép phần đã chọn.
- **Khối mã:** Sao chép mã, chép đúng mã trong khối (không lẫn tên ngôn ngữ hay chữ của nút).
- **Ảnh Muse tạo ra:** Xem ảnh (mở trình xem ảnh), Sao chép ảnh (png, jpg; ảnh được chép dạng PNG để dán vào app khác), Lưu ảnh… (chọn nơi lưu). Desktop kiểm file nằm trong thư mục dự án của session trước khi chép hoặc lưu. Ảnh gif, webp chỉ lưu được.
- Phần còn lại của khung chat chỉ có Sao chép phần đã chọn khi có chữ được bôi đen. Các vùng chỉ đọc không có Cắt hay Dán.

## Tạo video bằng skill blender

Muse CLI có sẵn skill `blender` (dựng cảnh 3D, animation và render ảnh/video ngay trên máy, miễn phí). Skill này tắt theo mặc định.

Chuẩn bị (miễn phí, cài một lần):

1. Cài **Blender** từ <https://www.blender.org/download/> và thêm thư mục cài (chứa `blender.exe`) vào PATH.
2. Cài **ffmpeg** (ví dụ `winget install Gyan.FFmpeg`) để ghép khung hình thành mp4.
3. Mở terminal mới, kiểm tra `blender --version` và `ffmpeg -version`.

Bật skill: Cài đặt ▸ Skills ▸ thẻ **Tạo video bằng Blender** ▸ **Bật skill blender** (Desktop chạy `muse skills enable bundled:blender --scope built-in`). Sau đó yêu cầu trong chat, ví dụ: "Dùng Blender tạo video 5 giây một quả cầu xoay, render ra out/sphere.mp4". Video Muse render trong dự án hiện ngay trong khung chat với nút Tải về.

## Chế độ model "Tự động"

Bật ở nút model trong khung soạn (mục đầu tiên "Tự động (chọn theo yêu cầu)") hoặc Cài đặt ▸ Model ▸ Chế độ Tự động. Trước mỗi lượt, Desktop xếp yêu cầu vào một loại rồi chọn model và mức suy luận theo bảng của bạn:

| Loại | Khi nào | Mặc định |
|---|---|---|
| Video | có video đính kèm | muse-wonder-1.0 · medium |
| Ảnh | có ảnh đính kèm | muse-wonder-1.0 · medium |
| Giọng nói | nội dung nói qua micro | muse-spark-1.3 · medium |
| Code / việc phức tạp | có khối code, file được tag, lỗi/stack trace, từ khoá lập trình (sửa lỗi, bug, refactor, build…), tên file code, hoặc dài hơn 400 ký tự | muse-wonder-1.0 · high |
| Tin nhắn ngắn | còn lại | muse-spark-1.3 · medium |

- Đổi model và mức suy luận cho từng loại ở Cài đặt ▸ Model; "Khôi phục mặc định" trả về bảng trên. Lưu trong `userSettings.json` (khoá `autoModel`, xem [settings.md](settings.md)).
- Model được đổi giữa các lượt (`session/setModel`); mức suy luận gửi kèm từng lượt (không đổi mặc định của session). Khi session đang chạy một lượt (tin mới xếp hàng), Desktop giữ model hiện tại.
- Dưới tin nhắn của bạn có chip "Tự động · Code → muse-wonder-1.0 · high" (hoặc "giữ model hiện tại").
- Nếu model trong bảng không còn trong danh sách của Muse CLI, Desktop dùng model mặc định (`defaultModel`).
- Chọn tay một model ở nút model sẽ tắt chế độ Tự động.

## Bí mật, Kết nối (GitHub, Vercel, Telegram) và Extensions

- **Cài đặt ▸ Bí mật:** lưu Client ID/Secret, PAT hoặc biến môi trường MCP (`mcp.env.<TÊN>`) dưới dạng mã hoá gắn thiết bị.
- **Cài đặt ▸ Kết nối:**
  - **GitHub:** kết nối qua trình duyệt (Web Flow / Device Flow) hoặc PAT dự phòng, mở popup quản lý repo/branch/commit/PR/issue/checks.
  - **Vercel:** Sign in with Vercel (PKCE), xem teams/projects/deployments/logs/domains/env vars (che giá trị) và redeploy/rollback có xác nhận.
  - **Telegram Worker:** chạy worker long-polling ngay trên Windows, tạo mã ghép nối 5 phút (`/pair <mã>`), thu hồi quyền chat bất kỳ lúc nào, và bật/tắt **Telegram MCP tuỳ chọn** khi cần agent gửi tin từ session.
- **Cài đặt ▸ Mở rộng:** quản lý Skills, Catalog MCP (có kiểm tra kết nối & `${VAR}`), Catalog Plugins (cảnh báo nguồn lạ, xem thay đổi quyền khi cập nhật), và Hook Recipes (xem trước lệnh shell trước khi cài).

## Remote Host & Pipeline (Phase 5)

- **Cài đặt ▸ Runtime ▸ Remote:** nhập `IP:port` của máy chủ chạy `muse-host`, bấm **Kiểm tra** để xem độ trễ và **SHA-256 Fingerprint**, nhập mã pairing 6 số để kết nối qua WSS. Khi đã ghép nối, mục **Cài đặt ▸ Kết nối** hiển thị bảng điều khiển Telegram worker trên Remote Host.
- **Popup Pipeline (thanh bên trái):** tạo job chạy `muse exec --json` kèm lệnh kiểm tra gate (ví dụ `npm test`), xem log trực tiếp hoặc huỷ job giữa chừng mà không mở tab chat.
- Xem thêm hướng dẫn cài đặt server Ubuntu tại [muse-host.md](muse-host.md).

## Cá nhân hoá giao diện (Phase 6)

- **Cài đặt ▸ Giao diện:**
  - **Ảnh nền:** chọn 1 trong 5 mẫu SVG hoặc ảnh từ máy (≤ 8 MB), xem trước độ tương phản và điều chỉnh độ mờ/lớp phủ.
  - **Font chữ theo khu vực:** chọn preset (bao gồm bộ `Be Vietnam Pro` tối ưu tiếng Việt) hoặc chỉnh riêng từng khu vực Chat, Code, Khung soạn, Sidebar, Panel, Tiêu đề.
  - **Bộ con trỏ chuột:** thử trực tiếp trong **Vùng xem trước** rồi bấm **Áp dụng** (chỉ có hiệu lực bên trong cửa sổ Muse Desktop).
