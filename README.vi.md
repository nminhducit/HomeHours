![HomeHours](docs/banner.svg)

# HomeHours

[English](README.md) · **Tiếng Việt**

[![Giấy phép: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-0a84ff.svg)](LICENSE)
[![Nền tảng: Windows 10/11](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-444.svg)](#cài-đặt)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-34c759.svg)](CONTRIBUTING.md)

Bố mẹ quản lý máy tính Windows 10 / 11 của con từ xa, hoàn toàn qua **Telegram**. Miễn phí, không quảng cáo, và **mọi nhật ký nằm trong tài khoản Cloudflare của chính bạn** - không có bên trung gian nào.

Một chương trình ~140 KB trên máy của con, một Cloudflare Worker trên tài khoản miễn phí của bạn. **Mỗi nhà tự host, nên mỗi nhà giữ dữ liệu của mình.**

> **Trạng thái - giai đoạn đầu.** 93 bài kiểm tra tự động (máy khách + máy chủ) đều đạt, các phần đã chạy nối với nhau trên Windows 10, nhưng **chưa được kiểm chứng trên máy một đứa trẻ thật**. Hãy làm phần [Kiểm tra sau khi cài](#kiểm-tra-sau-khi-cài) trước khi tin vào nó.

## Bố mẹ làm được gì

Nhắn cho bot như nói chuyện, có dấu hay không dấu đều được:

| Nhắn | Máy của con |
|---|---|
| *cho An thêm 30 phút* | Mở thêm 30 phút, không trừ vào giờ chơi |
| *khoá máy ngay* | Khoá, bài đang mở vẫn còn nguyên |
| *giờ học thứ 2 đến thứ 6 19h-21h* | Trong giờ đó chỉ mở được trang học, game tự đóng |
| *mai cho chơi từ 14h đến 17h* | Lịch riêng cho ngày mai |
| *chặn tiktok* | Chặn cả trang web lẫn ứng dụng |
| *nhắn con: xuống ăn cơm nhé* | Hiện ngay trên màn hình |
| *con đang làm gì*, *báo cáo tuần* | Trả lời ngay trong Telegram |

Mỗi thay đổi có nút **Hoàn tác**. Nút **Quản lý** mở trang web với đủ lịch, danh sách, báo cáo. Gõ `/moi` để mời người cùng quản lý.

Bot tự nhắn khi: con mở máy lần đầu trong ngày, con xin thêm giờ, có phần mềm lạ, con thử mở trang xấu hoặc VPN, có người can thiệp, máy mất liên lạc. Có **tóm tắt ngắn mỗi tối**, và **báo cáo cả tuần lúc 20:00 Chủ nhật**.

## Cách hoạt động

```
Bot Telegram + trang web  ⇄  Cloudflare Worker + D1  ⇄  HomeHours.exe trên máy của con
```

Mọi thứ nằm gọn trong gói miễn phí. [Bản thiết kế](docs/DESIGN.md) có luồng chạy và lý do của từng lựa chọn.

## Cài đặt

### Phần 1. Dựng bot - làm một lần, khoảng 10 phút

Cần một tài khoản [Cloudflare](https://dash.cloudflare.com/sign-up) miễn phí (không cần thẻ) và một bot Telegram.

1. Trong Telegram, nhắn `/newbot` cho [@BotFather](https://t.me/BotFather), giữ lại **token**.
2. Trong thư mục `server`, bấm đúp **`setup.cmd`**. Nó tự cài Node.js nếu thiếu, rồi hướng dẫn từng bước: đăng nhập Cloudflare và dán token.
3. Bấm liên kết in ra, mở trên điện thoại. Xong.

### Phần 2. Cài lên máy của con - mỗi máy khoảng 2 phút

1. Nhắn bot *thêm máy*. Bot đưa một địa chỉ ngắn.
2. Trên máy của con, mở địa chỉ đó, tải và chạy **HomeHours.exe**.
3. Chọn tài khoản con đang dùng, bấm **Cài đặt**.

Nếu con đang dùng tài khoản quản trị, HomeHours tạo một tài khoản quản trị riêng cho bố mẹ rồi đổi tài khoản của con thành tài khoản thường - file và phần mềm giữ nguyên. Windows cảnh báo "nhà phát hành không xác định" (phần mềm miễn phí, chưa ký số): bấm **Thông tin thêm → Vẫn chạy**.

## Kiểm tra sau khi cài

Trong tài khoản của con:

| Làm | Phải thấy |
|---|---|
| Đăng nhập | Bot báo "vừa mở máy"; máy hiện "đang bật" ở trang quản lý |
| Mở `bet365.com` | Không vào được, bố mẹ nhận cảnh báo |
| Nhắn *khoá máy ngay* | Màn hình khoá hiện ra trong 15 giây |
| Con bấm *Xin 15 phút*, bố mẹ bấm *Cho 15 phút* | Máy tự mở lại |
| Chạy một file `.exe` tải từ mạng | Bị đóng, bố mẹ được hỏi có cho phép không |
| Thêm và kết nối VPN trong Cài đặt Windows | Không kết nối được |

## Để con không lách được

HomeHours chặn VPN, proxy, trình duyệt lạ, cửa sổ ẩn danh, đổi giờ máy, tắt tiến trình, Safe Mode. Bộ lọc web áp **toàn máy qua DNS**, nên web nhúng trong app khác (Telegram, Discord...) và máy ảo cũng bị lọc, không chỉ Chrome/Edge. Agent chạy như một dịch vụ Windows **đã khoá quyền**: tài khoản thường - và cả admin nghịch dại - không stop hay gỡ được; chỉ **mã gỡ** của bố mẹ mới gỡ.

Không phần mềm nào cản được người cầm máy khởi động từ USB hoặc cài lại Windows. Hai việc này tự bố mẹ làm một lần:

1. **Đặt mật khẩu BIOS** và tắt khởi động từ USB.
2. **Giữ kín mật khẩu quản trị.** Có ai dùng nó, bot báo ngay.

Nếu con vẫn lách, máy sẽ mất liên lạc và bot báo cho bạn trong khoảng 10 phút.

## Con thấy gì

HomeHours chạy kín đáo: không biểu tượng cạnh đồng hồ, không cửa sổ thường trực. Con chỉ thấy màn hình khoá (có thể xin thêm giờ tại đó), tin nhắn của bố mẹ, và một thông báo nhỏ trung tính lúc sắp hết giờ. Các thông báo này không nêu tên phần mềm, không nhắc tới việc theo dõi.

Phần mềm **không** giấu khỏi hệ thống: vẫn hiện trong Task Manager, danh sách phần mềm và chương trình diệt virus, với tên HomeHours. Nó **không** chụp màn hình, không ghi phím.

- **Có ghi:** tên ứng dụng, tiêu đề trang trong Chrome và Edge, giờ giấc - giữ 180 ngày trong tài khoản Cloudflare của bạn.
- **Không ghi:** phím bấm, ảnh màn hình, nội dung tin nhắn, tiêu đề của ứng dụng khác.

Bạn tự quyết có nói cho con biết máy có giám sát hay không - HomeHours để việc đó cho bạn.

## Gỡ cài đặt

Chạy lại `HomeHours.exe`, hoặc gỡ trong **Cài đặt → Ứng dụng**. Cần quyền quản trị và **mã gỡ** mà bot đã gửi lúc kết nối máy (cũng có ở trang quản lý, mục Cài đặt). Gỡ xong sẽ trả DNS, dịch vụ VPN và cài đặt trình duyệt về như cũ.

## Dành cho người phát triển

```
agent/     HomeHours.exe - C# (.NET Framework), không cần cài gì trên máy con
server/    Cloudflare Worker - bot, trang quản lý, báo cáo; schema D1 ở server/schema.sql
docs/      bản thiết kế
```

```powershell
.\agent\build.ps1 -Test   # build agent và chạy test
.\agent\build.ps1         # tạo HomeHours.exe
cd server; npm test       # test máy chủ
```

Build agent cần [Build Tools for Visual Studio](https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022) miễn phí. Sửa xong thì tăng `Version` trong `agent/src/Program.cs` và chạy lại `node deploy.mjs`: các máy con tự cập nhật.

Rất hoan nghênh đóng góp - xem [CONTRIBUTING.md](CONTRIBUTING.md).

## Giấy phép

Copyright © 2027 [@nminhducit](https://github.com/nminhducit)

HomeHours là phần mềm tự do, theo giấy phép **GNU AGPL-3.0** - xem [LICENSE](LICENSE). Bạn được tự do dùng, sửa và chia sẻ. Nếu bạn sửa đổi rồi chạy nó thành dịch vụ cho người khác dùng, bạn **phải công khai mã nguồn phần đã sửa** và giữ ghi công này.
