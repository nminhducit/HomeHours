# Thiết kế HomeHours

Tài liệu cho người muốn hiểu hoặc sửa hệ thống. Hướng dẫn cho bố mẹ nằm ở [README](../README.md).

## 1. Ba phần

```mermaid
flowchart LR
    subgraph Phone["Điện thoại của bố mẹ"]
        Telegram
        Web["Trang quản lý<br/>mở ngay trong Telegram"]
    end
    subgraph Cloud["Cloudflare Worker, gói miễn phí"]
        Bot["Bot<br/>bot.js, language.js"]
        Api["API<br/>web.js, agent.js"]
        Db[("D1<br/>luật, nhật ký")]
        Cron["Hẹn giờ 5 phút<br/>báo cáo tuần, mất liên lạc, bản mới"]
    end
    subgraph PC["Máy của con"]
        Service["Dịch vụ Windows<br/>quyền SYSTEM"]
        Companion["Trợ lý trong phiên của con<br/>màn hình khoá, nhắc giờ, xin thêm giờ"]
    end
    Sheet["Google Sheets"]
    Releases["GitHub Releases"]

    Telegram <--> Bot
    Web <--> Api
    Bot --- Db
    Api --- Db
    Cron --- Db
    Service <-- "HTTPS, 15 giây một lần<br/>máy con luôn là bên gọi" --> Api
    Service <--> Companion
    Sheet -- "đọc nhật ký bằng một công thức" --> Api
    Cron -- "mỗi giờ hỏi có bản mới không" --> Releases
```

Vì sao có phần ở giữa: máy con không cần mở cổng mạng, không giữ token của bot, vẫn chạy khi nhà mạng chặn Telegram, và nhiều máy dùng chung một bot.

## 2. Luồng chạy

### Cài một máy

```mermaid
sequenceDiagram
    actor P as Bố mẹ
    participant B as Bot
    participant S as Máy chủ
    participant E as HomeHours.exe
    P->>B: Thêm máy
    B->>P: Địa chỉ ngắn, có mã dùng một lần, hết hạn sau 24 giờ
    P->>S: Mở địa chỉ đó trên máy con, tải HomeHours.exe
    Note over S,E: Mã và địa chỉ máy chủ được gắn sẵn vào cuối file
    P->>E: Chạy, chọn tài khoản của con, bấm Cài đặt
    E->>E: Con đang là quản trị viên? Tạo tài khoản cho bố mẹ, thử đăng nhập được, rồi mới hạ quyền con
    E->>S: Đổi mã lấy khoá riêng của máy
    S->>P: Đã kết nối máy của An
```

### Bố mẹ đổi luật từ xa

1. Bố mẹ nhắn "cho An thêm 30 phút", bấm nút, hoặc sửa trên trang quản lý. Cả ba đi qua cùng một hàm trong `actions.js`.
2. Luật của An được lưu với số phiên bản mới. Bản cũ được giữ để bấm **Hoàn tác**.
3. Trong vòng 15 giây, máy con hỏi máy chủ, thấy số phiên bản khác thì nhận luật mới, áp dụng và ghi xuống ổ đĩa.
4. Mất mạng thì máy con chạy tiếp theo luật cuối cùng, và gửi bù nhật ký khi có mạng.

### Con xin phép

Con bấm "Xin 15 phút", "Xin 30 phút" hoặc "Xin 1 giờ" trên màn hình khoá (có sẵn vài lý do để chọn), hoặc mở một phần mềm lạ. Bố mẹ nhận tin có nút trả lời. Ai trả lời trước thì tính, tin của người kia đổi theo.

Câu trả lời hiện ngay trên màn hình khoá, kể cả khi bố mẹ chưa cho. Máy khoá vì VPN, mạng lạ hoặc Safe Mode thì không có nút xin, vì thêm giờ cũng không mở được.

### Đưa bản mới tới mọi gia đình

```mermaid
sequenceDiagram
    actor M as Người làm ra HomeHours
    participant G as GitHub Releases
    participant S as Máy chủ của gia đình
    participant C as Cloudflare
    participant E as Máy của con
    actor P as Bố mẹ
    M->>G: node release.mjs: chạy test, đóng gói, ký, phát hành
    S->>G: Mỗi giờ hỏi số của bản mới nhất
    G->>S: File homehours.update
    S->>S: Kiểm chữ ký và số phiên bản
    S->>C: Thay mã của chính mình, giữ dữ liệu và các khoá
    S->>P: HomeHours đã lên bản mới
    E->>S: Lần liên lạc sau thấy số mới, tải chương trình, so mã băm, tự thay
```

Nhà nào không tạo chìa khoá tự cập nhật thì bot gửi liên kết và các bước. Có khoá mà thử hai lần không được thì bot cũng nhắn như vậy, để không ai bị kẹt ở bản cũ mà không biết.

`pack.mjs` gói đúng những gì `wrangler deploy` gửi đi, nên tự cập nhật và deploy bằng tay cho cùng một kết quả.

## 3. Thuật toán

### Con được làm gì lúc này (`Schedule.cs`)

Xét lần lượt, gặp dòng đúng đầu tiên thì dừng:

| | Điều kiện | Kết quả |
|---|---|---|
| 1 | Người ngồi máy không phải con, hoặc máy đang khoá màn hình | Không tính giờ |
| 2 | Bố mẹ đã khoá | Khoá |
| 3 | Máy ở Safe Mode, hoặc đang đi qua VPN, mạng lạ | Khoá tới khi hết tình trạng đó |
| 4 | Bố mẹ cho thêm giờ | Dùng bình thường, không trừ phút chơi |
| 5 | Đang trong giờ học | Chỉ mở trang học, đóng game, không trừ phút chơi |
| 6 | Đang trong giờ chơi và còn phút | Dùng bình thường, trừ phút chơi |
| 7 | Còn lại | Khoá, báo con giờ mở lại |

Lịch của một ngày cụ thể (nghỉ lễ, ngày thi) được xét trước lịch theo thứ.

### Đồng hồ không ăn gian được

- Múi giờ lưu riêng lúc cài. Con đổi múi giờ Windows không có tác dụng.
- Giờ máy lệch giờ máy chủ quá 2 phút thì dùng giờ máy chủ.
- Không có mạng thì giờ không được chạy lùi so với lần ghi cuối.
- Mỗi nhịp cộng tối đa 30 giây, nên lúc máy ngủ không bị tính.

### Một chương trình có được chạy không (`ProgramJudge.cs`)

```mermaid
flowchart TD
    A["Chương trình mới trong phiên của con"] --> B{"VPN, proxy, Tor,<br/>hay trình duyệt không lọc được?"}
    B -- có --> X["Đóng, báo bố mẹ"]
    B -- không --> C{"Nằm trong Windows<br/>hoặc Program Files?"}
    C -- "có: cần mật khẩu quản trị mới cài được vào đây" --> D{"Bố mẹ chặn, hoặc là game<br/>trong giờ học?"}
    C -- "không: con tự chép vào được" --> E{"Đã được công nhận?"}
    E -- có --> D
    E -- không --> Y["Đóng, hỏi bố mẹ bằng nút<br/>Cho phép / Không"]
    D -- có --> Z["Đóng"]
    D -- không --> OK["Để yên"]
```

"Công nhận" gắn với chữ ký số của hãng, mã gói Microsoft Store, hoặc mã băm của file. Đổi tên file không qua mặt được.

### Chống lách

| Con làm | HomeHours làm |
|---|---|
| Cài VPN | Cần mật khẩu quản trị. Bản không cần cài thì bị coi là phần mềm lạ và đóng |
| Dùng VPN có sẵn của Windows | Dịch vụ `RasMan` bị tắt |
| VPN đã có từ trước | Đóng chương trình, ngắt card mạng ảo |
| Tiện ích VPN trong trình duyệt | Không cài được tiện ích nào |
| Trang web proxy | Chặn theo danh sách, và trình duyệt bị buộc đi thẳng |
| Đổi DNS | Trình duyệt chỉ dùng DNS lọc, qua kênh mã hoá |
| VPN trên điện thoại rồi phát Wi-Fi | Máy chủ thấy máy đổi quốc gia hoặc đi qua trung tâm dữ liệu, khoá và báo |
| Firefox, Tor, Cốc Cốc, bản chép từ USB | Đóng |
| Cửa sổ ẩn danh, hồ sơ khác, chế độ khách | Tắt trong trình duyệt |
| Tắt HomeHours trong Task Manager | Dịch vụ chạy quyền SYSTEM. Trợ lý bị tắt thì bật lại sau 2 giây, tắt 5 lần trong một phút thì khoá máy |
| Tạm dừng (đóng băng) trợ lý | Dịch vụ không bao giờ chờ trợ lý. Im lặng quá 10 giây thì bị thay bằng bản mới |
| Safe Mode | Dịch vụ vẫn chạy, và khoá luôn |
| Đổi giờ, đổi múi giờ | Xem mục trên |
| Có được quyền quản trị | Bị hạ lại, báo bố mẹ |
| Biết mật khẩu quản trị và đăng nhập | Bố mẹ nhận tin ngay |
| Rút mạng | Luật vẫn chạy. Máy chủ báo mất liên lạc sau 5 đến 10 phút |

Còn ba cách phần mềm không cản được: khởi động từ USB, cài lại Windows, dùng máy khác. HomeHours báo mất liên lạc trong hai trường hợp đầu. Đặt mật khẩu BIOS để chặn.

### Chọn bộ lọc web

Đo từ một mạng ở Việt Nam, ngày 27/12/2026, chỉ tra tên miền:

| Bộ lọc miễn phí | Người lớn | Cờ bạc | Trang vượt tường lửa | Chặn nhầm trang học |
|---|---|---|---|---|
| **Control D, tuỳ chọn riêng** | 13/13 | **23/25** | 0/7 | 0/32 |
| CleanBrowsing Family | 13/13 | 1/25 | 7/7 | 0/32 |
| AdGuard Family | 13/13 | 1/8 | 0/7 | 0/32 |
| Cloudflare Family (dự phòng) | 13/13 | 0/8 | 0/7 | 0/32 |
| OpenDNS FamilyShield | 13/13 | 0/8 | 7/7 | 0/32 |

Ba dòng cuối đo cờ bạc trên danh sách ngắn hơn. Trang vượt tường lửa và trang của các hãng VPN được chặn thêm bằng danh sách trong `BrowserPolicy.cs`.

### Báo cho bố mẹ (`notices.js`)

Mỗi sự kiện từ máy con được ghi vào nhật ký. Chỉ những loại cần bố mẹ biết ngay mới thành tin nhắn: lần mở máy đầu tiên trong ngày, xin phép, phần mềm lạ, trang người lớn hoặc cờ bạc, VPN, can thiệp hệ thống, mất liên lạc. Cùng một việc lặp lại thì nhắc tối đa 10 phút một lần.

## 4. Dữ liệu

| Bảng | Chứa gì | Giữ bao lâu |
|---|---|---|
| `parent` | Các tài khoản Telegram được quản lý | Tới khi bị gỡ |
| `device`, `child` | Máy, tài khoản của con, luật, trạng thái mới nhất | Tới khi bị gỡ |
| `usage` | Từng đoạn dùng máy: từ mấy giờ đến mấy giờ, ứng dụng, tiêu đề trang | 180 ngày |
| `event` | Sự kiện, gồm cả nhật ký Windows: bật tắt máy, cài phần mềm, tài khoản mới | 180 ngày |
| `ask`, `notice`, `undo`, `code`, `session` | Việc đang chờ | Tự xoá |

Không ghi phím bấm, không chụp màn hình, không đọc tin nhắn. Tiêu đề cửa sổ chỉ ghi với trình duyệt.

## 5. Vì sao làm như vậy

| Lựa chọn | Lý do |
|---|---|
| Khoá bằng cách ngắt phiên, không đăng xuất | Mọi ứng dụng vẫn mở, con không mất bài đang làm |
| Ghi luật web vào riêng tài khoản của con | Máy dùng chung thì trình duyệt của bố mẹ không bị ảnh hưởng |
| Tắt đăng nhập trình duyệt trong Edge | [Edge bỏ qua danh sách chặn](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/urlblocklist) khi hồ sơ đăng nhập tài khoản Microsoft cá nhân |
| Hiểu câu nhắn bằng quy tắc, không dùng AI | Câu lệnh đổi được máy của con thì phải luôn có đúng một nghĩa |
| Google Sheets tự đọc nhật ký bằng công thức | Không cần tạo dự án Google, không cần cấp quyền cho ai |
| Phần mềm đang dùng lúc cài được công nhận sẵn | Bộ gõ tiếng Việt và Zalo đều chạy từ thư mục người dùng |
| Thử mật khẩu trống của quản trị viên mỗi ngày một lần | Windows 11 khoá tài khoản sau 10 lần thử sai |
| Giao diện theo Human Interface Guidelines của Apple | Tinh gọn, quen tay, rõ trên điện thoại lẫn máy tính, sáng và tối |
| Mỗi gia đình tự deploy lên Cloudflare của chính mình | Người làm ra HomeHours không đọc được dữ liệu của gia đình nào |
| Máy chủ tự đi lấy bản mới, không ai đẩy xuống | Có đường đẩy xuống là có lối vào mọi gia đình, cho người làm ra HomeHours và cho kẻ chiếm được máy của họ |
| Bản mới được ký bằng khoá không nằm trên GitHub | Chiếm được tài khoản GitHub cũng không gửi được gì tới máy của con |
| Bản mới là các mảnh byte, không phải một JSON lớn | Gói miễn phí của Cloudflare cho 10 ms CPU mỗi lần chạy. Cập nhật kiểu này đo được 6 đến 8 ms, để trong JSON thì thêm khoảng 5 ms |
| Chữ trên máy con không xưng "con" hay "bạn" | Đó là lời của máy, không phải lời bố mẹ. Màn hình khoá chỉ nói vì sao khoá, lúc nào mở lại, làm gì tiếp |
| Máy con chạy kín đáo: không biểu tượng khay, thông báo trung tính | Con ít để ý việc giám sát; nhưng không giấu khỏi Task Manager, danh sách gỡ cài hay diệt virus |

## 6. Bảo mật

- Mỗi máy có khoá riêng 256 bit. Máy chủ chỉ lưu mã băm. Khoá nằm trong thư mục chỉ SYSTEM và quản trị viên đọc được.
- Trang quản lý không có mật khẩu: Telegram ký tên người mở, máy chủ kiểm tra chữ ký đó.
- Bot chỉ nghe những người trong bảng `parent`. Người đầu tiên vào bằng mã in ra lúc dựng máy chủ, người sau cần lời mời.
- Bản mới chỉ được nhận khi chữ ký đúng và số phiên bản bên trong khớp, nên không ai đưa lại được một bản cũ còn lỗi dưới tên mới.
- Chìa khoá tự cập nhật nằm trong phần bí mật của Cloudflare và chỉ sửa được Worker trong tài khoản của gia đình. Tài khoản còn Worker khác thì nên tạo khoá chỉ cho Worker `homehours`: phạm vi Specified Workers, quyền Editor.
- Mọi thứ con viết được (tiêu đề trang, lý do xin giờ, tên phần mềm) được coi là không đáng tin: cắt ngắn, bỏ ký tự điều khiển, và không bao giờ được chèn thành HTML hay công thức bảng tính.
