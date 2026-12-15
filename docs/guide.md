# Hướng dẫn sử dụng Muse Desktop (v0.4)

Muse Desktop là giao diện cửa sổ cho Muse Code CLI. Mọi việc thực thi (model, công cụ, file) vẫn do CLI làm; Desktop hiển thị và gửi lệnh của bạn. Thao tác nào có thể dùng model (tính vào hạn mức) đều cần bạn bấm, và các thao tác tốn hạn mức ngoài lượt chat thường đều hỏi xác nhận trước.

## Dashboard

App luôn mở ở Dashboard (tab đầu tiên, không đóng được):

- Lời chào và tóm tắt: số workflow đang chạy, số tác vụ nền, hạn mức tuần còn lại.
- Ô bắt đầu nhanh: gõ yêu cầu, chọn dự án, model và mức suy luận, rồi bấm **Bắt đầu** để mở session mới và gửi luôn.
- Ô KPI: cửa sổ 5 giờ và hạn mức tuần của cả tài khoản, workflow đang chạy, tác vụ nền.
- Workflow đang chạy và Session gần đây của mọi dự án. Bấm một dòng để mở session.

## Workflows

Sidebar ▸ **Workflows** (hoặc "Xem tất cả" trên Dashboard) liệt kê mọi workflow trong các session đang mở trên Desktop (tab đang mở hoặc session đã xem). Lọc theo Đang chạy / Tạm dừng / Đã xong / Tất cả. Mỗi thẻ có trạng thái, thanh tiến độ, danh sách bước (tên, trạng thái, model, thời gian, lý do lỗi) và subagent của workflow.

| Nút | Lệnh MSP | Dùng model? |
|---|---|---|
| Tạm dừng | `workflow/pause` | Không |
| Huỷ (hỏi xác nhận) | `workflow/cancel` | Không |
| Tiếp tục (hỏi xác nhận) | `workflow/resume` | Có |
| Bỏ qua bước (hỏi xác nhận) | `workflow/childControl` `skip` | Có thể (workflow chạy tiếp các bước sau) |
| Chạy lại bước lỗi (hỏi xác nhận) | `workflow/childControl` `retry` | Có |

Các lệnh chỉ là "đã nhận"; trạng thái mới hiện khi Muse CLI cập nhật workflow. Nếu bước vừa đổi lần chạy (attempt) trước khi lệnh tới, Desktop báo "Bước này vừa thay đổi, hãy thử lại" và không tự đoán lần chạy mới. Workflow của session chưa mở trên Desktop không hiện ở đây.

## File Explorer và tag file vào chat

File Explorer là một sidebar bên phải khung chat. Nó luôn hiện file của dự án thuộc tab đang mở: chọn một dự án rồi bấm **Session mới**, File Explorer hiện ngay thư mục của dự án đó. Đổi tab sang dự án khác thì File Explorer đổi theo, và giữ nguyên các thư mục đang mở của từng dự án.

- **Bật/tắt:** nút thư mục ở góc phải header, mục **File Explorer** ở sidebar trái, hoặc `Ctrl+Shift+E`. Kéo cạnh trái để đổi độ rộng (220–560 px). Trạng thái bật/tắt và độ rộng được lưu (`explorerOpen`, `explorerWidth` trong `userSettings.json`).
- **Tìm file/đường dẫn:** ô tìm ở đầu File Explorer tìm trong toàn bộ dự án, không chỉ các thư mục đang mở. Gõ một phần tên hoặc đường dẫn (`main/index`, `src\renderer`, `index ts`); mỗi từ phải có trong đường dẫn, tên file khớp được xếp trước. Nếu không có kết quả, Desktop thử khớp các ký tự theo thứ tự (`flexp` tìm được `FileExplorer.tsx`). Kết quả là thư mục thì bấm vào để mở nó trong cây. `↓` đi xuống danh sách, `Esc` xoá ô tìm.
- **Tag nhanh:** di chuột lên một dòng và bấm **@**, hoặc nhấp đúp vào file, hoặc chọn dòng bằng phím rồi bấm `Enter` (trong ô tìm, `Enter` tag kết quả đầu tiên). Mục được thêm thành chip trong khung soạn của tab hiện tại.
- **Tag nhiều mục:** đánh dấu bằng ô chọn, Ctrl + bấm, Shift + bấm (chọn một dải) hoặc phím cách, rồi bấm **Tag (N)** ở cuối File Explorer.
- Mở thư mục bằng cách bấm vào tên hoặc phím mũi tên phải; cây đọc từng cấp khi mở.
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

- **Ảnh:** dán (Ctrl+V), kéo thả hoặc bấm nút kẹp giấy. png, jpg, gif, webp, tối đa 8 MB mỗi ảnh. Ảnh đi kèm lượt chat.
- **Video:** bấm nút kẹp giấy hoặc kéo thả file **mp4** hoặc **mov**, tối đa **50 MB**. Video hiện thành chip; khi bấm Gửi, Desktop tải video lên session bằng `media/upload` (từng phần 1 MB, chỉ khi bạn bấm Gửi), rồi gửi lượt chat có video. Việc tải lên không tự gọi model; model chỉ xem video trong lượt chat bạn gửi.

**Xem ảnh và video Muse tạo ra:** khi câu trả lời hoặc kết quả công cụ nhắc tới một file ảnh/video trong dự án (png, jpg, gif, webp, mp4, webm, mov; đường dẫn tuyệt đối hoặc tương đối với dự án, không có dấu cách), Desktop hiện ảnh hoặc trình phát ngay trong khung chat, có nút **Tải về** (chọn nơi lưu). Desktop chỉ hiện file nằm trong thư mục dự án của session đó.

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
