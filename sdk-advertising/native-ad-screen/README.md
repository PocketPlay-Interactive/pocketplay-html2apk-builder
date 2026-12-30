# native-ad-screen

Plugin Capacitor (Android) hiện quảng cáo AdMob **native** toàn màn hình, với bố cục tự thiết kế thay cho giao diện quảng cáo xen kẽ có sẵn.

- Một quảng cáo, hoặc nhiều quảng cáo liền nhau trên cùng một màn hình.
- Thanh thời gian ở mép trên, chia thành mỗi quảng cáo một đoạn. Đoạn hiện tại chạy đầy; đầy rồi thì nút **X** tròn hiện ở góc. Bấm X sang quảng cáo kế tiếp, X cuối cùng đóng màn hình.
- Nhãn hiện "Ad", hoặc "Ad 1 of 2", "Ad 2 of 2".
- Ảnh hoặc video, icon, tiêu đề, nhà quảng cáo, nội dung và nút kêu gọi đều được đăng ký với SDK của Google, nên lượt hiện và lượt bấm được tính.

## Yêu cầu

- Capacitor 9, Android.
- Đã cài `@capacitor-community/admob`. Plugin này dùng chung Google Mobile Ads SDK với nó, và cần `AdMob.initialize()` (cùng bước consent) chạy xong trước. Không thêm một bản SDK thứ hai khác phiên bản.

## Cài đặt

```bash
npm install ../native-ad-screen      # đường dẫn tới folder này
npx cap sync android
```

Capacitor tự đăng ký plugin. Không cần thêm gì vào `MainActivity`.

## API (tên plugin `NativeAdScreen`)

| Hàm | Làm gì |
|---|---|
| `load({ slot, adId })` | Nạp một quảng cáo native vào một slot có tên (mặc định `"main"`). Trả về khi đã sẵn sàng, báo lỗi nếu nạp thất bại. |
| `isReady({ slot })` | `{ ready: boolean }` |
| `show({ slots, skipAfter })` | Hiện lần lượt các quảng cáo đã nạp trong `slots`, theo đúng thứ tự. `skipAfter` = số giây trước khi hiện nút X trên mỗi quảng cáo (mặc định 5, 0 = hiện ngay). Trả về sau khi bấm X cuối cùng. Slot chưa nạp thì bỏ qua; báo lỗi nếu không slot nào đã nạp. |

Mỗi quảng cáo đã nạp chỉ hiện được một lần. Lần sau muốn hiện thì nạp lại.

Gọi từ script thường (không dùng bundler) qua cầu nối của Capacitor:

```js
const call = (m, o) => Capacitor.nativePromise('NativeAdScreen', m, o || {});
await call('load', { slot: 'a', adId: 'ca-app-pub-xxx/111' });
await call('load', { slot: 'b', adId: 'ca-app-pub-xxx/222' });
await call('show', { slots: ['a', 'b'], skipAfter: 5 });
```

ID quảng cáo native **test** của Google: `ca-app-pub-3940256099942544/2247696110`. Dùng nó cho mọi slot trong lúc phát triển.

## Lưu ý chính sách (đừng đổi khi chỉnh giao diện)

- Giữ nhãn "Ad" và biểu tượng AdChoices luôn hiện.
- Giữ nút đóng dễ bấm (vùng chạm 44dp) và không che biểu tượng AdChoices. Nút đóng được phép hiện trễ theo thanh thời gian, nhưng không bao giờ bị ẩn hay ngụy trang.
- Không nối quá nhiều quảng cáo liền nhau, không hiện giữa lúc đang chơi. Chỉ hiện ở những điểm nghỉ tự nhiên, và nên để người chơi tự chọn khi có thể.
