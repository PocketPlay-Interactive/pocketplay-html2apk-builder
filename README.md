# APK builder

Đóng gói game web tĩnh bằng Capacitor Android. Copy `apk-builder/` sang dự án mới rồi chạy `--init` để tạo cấu hình, ảnh mặc định và khóa ký riêng. Không copy khóa của game khác. Nguồn game cần có `index.html`.

## Cài và build

Cần Node.js 24+, JDK, Android SDK, biến môi trường `JAVA_HOME` và `ANDROID_HOME` hoặc `ANDROID_SDK_ROOT`. Chạy từ root dự án:

Tạo cấu hình và khóa ký mới, chỉ khi chưa tồn tại:

```powershell
node apk-builder/build.cjs --init
```

`--init` tạo folder `gameDir` trong `build.json` nếu chưa tồn tại; tự thêm game web tĩnh có `index.html` trước khi build. `--init` không ghi đè `build.json`, ảnh hoặc khóa hiện có. Khi chưa có khóa, lệnh hỏi alias và mật khẩu trong terminal; mật khẩu không hiện trên màn hình. Nếu hủy, cấu hình và ảnh đã tạo được giữ nguyên; chạy lại để tạo khóa. Mật khẩu tối thiểu 6 ký tự, dùng giá trị mạnh và lưu an toàn. Tạo khóa cần JDK `keytool`. `keystoreFile` phải nằm trong `app-keystore/` khi dùng `--init`. Mẫu chứa tên, application ID và đường dẫn game hiện tại: **đổi cho dự án mới trước khi phát hành**. Mất khóa có thể khiến không cập nhật được ứng dụng.

Sau đó sửa `build.json`, rồi build:

```powershell
npm ci --prefix apk-builder/android-core
node apk-builder/build.cjs          # APK debug, mặc định
node apk-builder/build.cjs --apk    # APK debug
node apk-builder/build.cjs --aab    # AAB release đã ký
```

Gradle và thư viện tải từ mạng. Không chạy hai build cùng lúc trong cùng builder. Nếu tiến trình bị tắt bất thường, chỉ xóa `apk-builder/.build.lock` sau khi chắc chắn không còn build nào đang chạy.

## Cấu hình

Sửa `build.json` ở root; đường dẫn tương đối tính từ file này:

- `format`: định dạng mặc định `apk` hoặc `aab`; `--apk` và `--aab` ghi đè giá trị này.
- `gameDir`, `outputDir`: nguồn web và thư mục kết quả. Không đặt builder hoặc output trong nguồn game.
- `appName`, `applicationId`, `versionCode`, `versionName`: thông tin app.
- `orientation`: `unspecified`, `portrait`, `landscape`. `hideStatusBar`, `hideNavBar`: ẩn thanh hệ thống.
- `abis`: ít nhất một trong `armeabi-v7a`, `arm64-v8a`, `x86`, `x86_64`.
- `icon.directory`: thư mục chứa `mdpi.png`, `hdpi.png`, `xhdpi.png`, `xxhdpi.png`, `xxxhdpi.png`; `icon.background`: `#RRGGBB`.
- `splash.image`: PNG; `splash.background`: `#RRGGBB`.
- `advertising`: AdMob app ID, công tắc, ID và tùy chọn banner, interstitial, rewarded, native full screen. Mặc định dùng ID mẫu Google và tắt quảng cáo.
- `keystoreFile`: đường dẫn khóa ký.

Tất cả file trong nguồn game, trừ `.git`, `node_modules` và `.web`, được đóng gói. Không để dữ liệu riêng tư ở đó. Symlink không được hỗ trợ.

## Ký AAB

Khóa ký phải thuộc đúng ứng dụng. Không commit, công khai hoặc làm mất khóa và mật khẩu. Chạy `node apk-builder/build.cjs --aab`, rồi nhập alias và mật khẩu trong terminal. Builder không lưu mật khẩu vào cấu hình; thông tin được truyền tạm thời cho tiến trình build. File `keystore.properties` cũ có thể chứa mật khẩu và đường dẫn cũ; builder không dùng file đó. APK là bản debug, không dùng để phát hành.

## Quảng cáo

Builder chèn SDK vào bản sao game, không sửa source. Game phải gọi API `Ads` tại thời điểm phù hợp; xem `ADS-INTEGRATION.md`. Không tự bấm quảng cáo thật. Kiểm tra quảng cáo, gameplay và vòng đời trên thiết bị trước khi phát hành.
