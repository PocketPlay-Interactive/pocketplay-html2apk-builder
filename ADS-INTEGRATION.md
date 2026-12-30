# Tích hợp quảng cáo vào game

Tài liệu dành cho người viết game web dùng `apk-builder/`. Builder đóng gói SDK native, consent và cấu hình; game quyết định thời điểm hiện quảng cáo và trao thưởng.

## 1. SDK được nạp lúc nào?

Khi sync/build, core tạo bản sao game trong `.web/`, chèn `sdk/ads.config.js`, `sdk/ads.js` và gọi `Ads.init()` trước script game. Source không bị chỉnh sửa.

- **Advertising bật:** khởi tạo khi mở app, kiểm tra consent trước khi xin quảng cáo, nạp sẵn các loại đã bật. Không tự hiện interstitial/rewarded/native toàn màn hình.
- **Advertising tắt:** không khởi tạo hoặc xin quảng cáo qua SDK JS, kể cả quảng cáo mẫu.
- Banner chỉ tự hiện nếu bật cả Banner và **Show when ads initialize**.
- Khởi tạo bất đồng bộ; script game không nên giả định quảng cáo đã sẵn sàng ngay lúc tải trang.
- Có thể gọi lại `await Ads.init()` để lấy kết quả hoặc thử lại sau lần khởi tạo bị lỗi. Không cần tự nhúng SDK lần nữa trong bản Android.
- Trình duyệt thường: các lệnh hiển thị không gọi native; `Ads.init()` trả `false`. Nếu mở source trực tiếp mà không qua core, cần tự cung cấp SDK hoặc kiểm tra `typeof Ads !== 'undefined'` trước khi gọi.

## 2. Cấu hình nằm ở đâu?

Sửa mục `advertising` trong `build.json`: AdMob app ID, công tắc tổng, test mode, ID và cấu hình banner, interstitial, rewarded, native full screen. Build lại sau khi chỉnh. Game tự quản lý thời điểm hiện và trao thưởng.

ID mặc định là ID thử nghiệm công khai của Google. Test mode luôn thay ID yêu cầu quảng cáo bằng ID mẫu; không dùng quảng cáo thật để phát triển. Không tự bấm quảng cáo thật của mình.

## 3. API game sử dụng

| API | Kết quả / trách nhiệm |
|---|---|
| `await Ads.init()` | `true` nếu khởi tạo thành công, `false` nếu tắt, ngoài native hoặc không khởi tạo được |
| `await Ads.showBanner()` | Xin hiện banner theo cấu hình; không có thưởng |
| `await Ads.hideBanner()` | Gỡ banner, xóa khoảng trống CSS |
| `await Ads.interstitial()` | `true` nếu lệnh hiện thành công, `false` nếu tắt/chưa sẵn sàng/lỗi; không phải tín hiệu người chơi đã xem hết hoặc đóng quảng cáo |
| `Ads.rewardReady()` | Quảng cáo thưởng đã tải sẵn hay chưa |
| `await Ads.rewarded()` | `true` chỉ khi plugin báo người chơi nhận thưởng; còn lại `false` |
| `await Ads.nativeScreen()` | Hiện lần lượt các slot đã sẵn sàng; trả `true` khi chuỗi được đóng, `false` nếu không hiện được |
| `Ads.status()` | Trạng thái SDK và log gần đây, dành cho chẩn đoán |

Game tự gọi `Ads.interstitial()` tại điểm nghỉ tự nhiên, tự giới hạn tần suất theo thiết kế. **Không còn `Ads.onGameOver()`**, `interstitialEvery` hoặc `minGapMs`.

Không hiển thị quảng cáo giữa thao tác quan trọng hoặc tự mở quảng cáo toàn màn hình ngay khi vào app. Lệnh interstitial không chờ người chơi đóng quảng cáo; không dùng giá trị trả về để tự tiếp tục ván đang chơi.

### Quảng cáo thưởng

Ở handler người chơi chọn xem, khóa nút khi đang chờ, gọi `Ads.rewarded()`, chỉ trao thưởng nếu kết quả `true`, rồi mở lại nút trong `finally`. Game cần ngăn nhấp trùng, giới hạn số lần nhận và giữ trạng thái ván. Không trao thưởng chỉ vì người chơi bấm nút hoặc quảng cáo đã mở.

### Native full screen

Một ID không rỗng trong danh sách tạo một slot. Hai ID tạo hai slot theo thứ tự. Trong test mode, số slot vẫn lấy từ danh sách nhưng mỗi slot dùng ID mẫu native của Google; không có setting số slot test riêng. Danh sách rỗng tắt native. Slot chưa tải được bị bỏ qua, nên số quảng cáo thực tế có thể ít hơn số ID.

## 4. Banner và bố cục

SDK ghi CSS `--ad-top` hoặc `--ad-bottom` theo vị trí banner; giá trị gồm chiều cao và khoảng cách mép, trở về 0 khi gỡ banner. Game phải trừ khoảng này khỏi vùng chơi/HUD; core không tự bố trí lại giao diện game.

Giữ nút bấm tránh banner, cộng safe area cho tai thỏ và thanh hệ thống. Theo dõi kích thước vùng chơi bằng `ResizeObserver` nếu canvas cần cập nhật khi banner hiện/ẩn; không chỉ dựa vào `window.resize`.

## 5. Vòng đời và âm thanh

Core pause/resume WebView khi Android Activity xuống nền/quay lại. Game vẫn phải xử lý `visibilitychange`, `blur`, `pagehide` để tạm dừng ván và suspend âm thanh. Chỉ resume AudioContext khi người chơi chủ động tiếp tục; không tự phát nhạc khi app còn ở nền.

Không dùng `await Ads.interstitial()` làm thay thế cho lifecycle. Với quảng cáo native, game chủ động tạm dừng trước khi mở và giữ màn hình nghỉ sau khi đóng.

## 6. Phạm vi tích hợp hiện tại

Core không suy ra game over, hồi sinh, chuyển level hoặc điểm nhận thưởng từ HTML. Bật setting chỉ bật khả năng quảng cáo; game vẫn phải có lời gọi API tương ứng. Sau khi tích hợp, xác nhận riêng trên điện thoại với quảng cáo mẫu, mạng lỗi, đóng sớm, xuống nền và khóa màn hình trước khi phát hành.
