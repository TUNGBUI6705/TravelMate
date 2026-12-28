# TravelMate Web Admin · Bản tích hợp đầu tiên

## Bản nâng cấp nghiệp vụ, hình ảnh, bản đồ và báo cáo

- Tổng quan và Báo cáo dùng số liệu từ Firestore, bổ sung ngày tạo tài khoản từ Firebase Auth nếu hồ sơ thiếu. Có bộ lọc kỳ tối đa 92 ngày, tỉnh/thành, trạng thái chuyến và nguyên tệ. Bảng số liệu và CSV dùng chung tập tổng hợp của API.
- Điểm đến có bảng, lưới ảnh, bản đồ và biểu mẫu xem trước ảnh, sửa album, chọn vị trí và xuất bản/lưu trữ. Android đọc danh mục được quản trị kết hợp gợi ý cục bộ. Hợp đồng `catalogStatus` phân biệt `published` và `archived`; bản ghi cũ vẫn đọc được trên Web.
- Chuyến có ảnh bìa, ảnh hoạt động, bản đồ theo ngày, phương án lưu trú và album. Album hỗ trợ đặt ảnh bìa từ địa chỉ có thể dùng lâu dài. Bản đồ giữ ghim và danh sách khi dịch vụ nền hoặc tuyến đường chưa có cấu hình.
- Hồ sơ có địa điểm đã lưu, chi tiêu và ngân sách cá nhân theo quyền. Kiểm duyệt đánh giá ghi đồng thời hai bản lưu, kiểm tra phiên bản và cập nhật điểm/số lượt. Client Android đã cập nhật lọc mục ẩn khỏi danh sách công khai.
- Lệnh smoke kèm trình duyệt kiểm tra các quy trình và chụp ảnh trong môi trường Emulator cục bộ.

Các biến sau có thể được cấp riêng cho staging:

| Biến | Mục đích |
|---|---|
| `VITE_ADMIN_MAP_TILES`, `VITE_ADMIN_MAP_ATTRIBUTION` | URL mẫu gạch bản đồ và ghi công cho danh mục công khai. Với gạch chuẩn OpenStreetMap, xem [chính sách gạch bản đồ](https://operations.osmfoundation.org/policies/tiles/). |
| `VITE_ADMIN_PRIVATE_MAP_TILES`, `VITE_ADMIN_PRIVATE_MAP_ATTRIBUTION` | Nhà cung cấp được phê duyệt cho bản đồ chuyến/lưu trú. Khi để trống, bản đồ riêng dùng nền tọa độ. |
| `ADMIN_GOONG_API_KEY` | Khóa máy chủ để lấy tuyến ô tô theo các chặng có tọa độ đã lưu. |
| `ADMIN_SUPABASE_URL`, `ADMIN_SUPABASE_MEDIA_BUCKET`, `ADMIN_SUPABASE_MEDIA_KEY` | Cấu hình cấp URL ngắn hạn cho album riêng sau khi Admin API kiểm tra phạm vi. Nhánh này yêu cầu bucket riêng đã được nghiệm thu với Android. |

Khi tập nguồn vượt 5.000 bản ghi cho một truy vấn, API báo cần nguồn tổng hợp. Khi chuyển lên staging, đối chiếu chỉ mục trong `firestore.indexes.json` với chỉ mục đang có, và chạy lại kiểm tra Android/Web trước khi triển khai Rules. Nhánh ẩn đánh giá hiện áp dụng vào giao diện Android mới và số liệu báo cáo. Chính sách đọc cho tất cả client cần được thiết kế riêng nếu nội dung đã ẩn phải chặn ngay tại nguồn.

Giao diện React dùng dữ liệu qua Node Admin API. Phiên được xác thực bằng Firebase Auth và quyền được kiểm tra phía máy chủ. Web dùng Firebase Emulator trong chế độ demo. Backend chỉ kết nối từ xa khi có cấu hình và cờ bật rõ ràng.

## Chạy cục bộ

Yêu cầu Node hỗ trợ tùy chọn --env-file-if-exists, Java và Firebase CLI. Sao chép .env.admin.example thành .env.admin. Giữ các cổng demo mặc định.

1. Chạy npm run admin:emulators.
2. Chạy npm run admin:api ở cửa sổ thứ hai.
3. Chạy npm run admin:seed với FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 và FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099. Có thể dùng lệnh kiểm thử một lần bên dưới để CLI tự truyền hai biến.
4. Chạy npm run dev:emulator. Đăng nhập bằng tài khoản admin demo trong server/demo-emulator.mjs. Tài khoản và mật khẩu chỉ thuộc Emulator cục bộ.

Kiểm thử một lần từ gốc repo

+ npm test
+ npm run build
+ firebase emulators:exec --only auth,firestore --project demo-travelmate "node server/run-emulator-check.mjs"

Bộ smoke seed dữ liệu tổng hợp, đăng nhập nhiều vai trò, gọi các API và dùng Firebase client SDK để kiểm tra Rules và đường đọc cùng hợp đồng Android.

## Phạm vi bản này

- Có đăng nhập admin, dashboard, danh mục điểm đến, hồ sơ khóa/mở theo trường Android, danh sách đánh giá theo điểm đến, chuyến và các tab lịch trình, thành viên, lưu trú, chi tiêu, ảnh và nhật ký.
- Có thêm/sửa điểm đến, sửa tên và mô tả chuyến với kiểm tra phiên bản, cài đặt riêng Web Admin và audit. Việc khóa/mở ghi trạng thái hồ sơ Android. Tác động lên phiên Auth đang chạy cần kiểm thử và triển khai riêng.
- Điểm đến dùng destinations, đánh giá đọc bản theo địa điểm và chi tiêu tổng hợp riêng từng currency. Các trang đi qua API mới. Mã trang/service legacy được giữ để đối chiếu và giữ bộ kiểm thử cũ.
- Tab Lịch trình cho thêm, chỉnh sửa và gỡ hoạt động. Gỡ hoạt động bị chặn nếu có ảnh hoặc khoản chi liên quan trên máy chủ. Giờ cố định được bảo toàn trong luồng sửa hỗ trợ. Tab Thành viên cho đổi vai trò, chuyển chủ hoặc gỡ thành viên không phải chủ. Gỡ thành viên xóa cả thành viên và chỉ mục chuyến trong một giao dịch; lời mời của chuyến giữ hiệu lực hiện tại. Tab Lưu trú cho sửa ghi chú hoặc bỏ phương án shortlist chưa có tham chiếu. Các thao tác cần lý do, kiểm tra phiên bản và ghi audit phía máy chủ.
- Trong Chi tiêu, quản trị viên được sửa số tiền và nội dung của khoản chi thuộc chuyến với lý do, đúng nguyên tệ và phiên bản. Ngày, danh mục, tác giả, liên kết hoạt động và phạm vi khoản chi được giữ. Tổng theo từng tiền tệ được tải lại sau khi lưu.
- Trong Thông báo, quản trị viên tra UID, xem trước tiêu đề và nội dung, rồi nhập lại UID để gửi cho một tài khoản. Gửi cùng mã yêu cầu và nội dung được ghi một lần. Kết quả gửi xác nhận bản ghi có trong hộp thư ứng dụng; người nhận đánh dấu đã đọc qua luồng Android.
- Tối ưu lịch trình, duyệt/ẩn đánh giá, ẩn điểm đến, gửi thông báo theo nhóm, thao tác Storage và migration dữ liệu cũ là các hạng mục tiếp theo. Web hiển thị dữ liệu máy chủ hiện có. Theo dõi dữ liệu thiết bị và tích hợp live cần có nguồn, quyền và tiêu chí nghiệm thu riêng.

Không chạy script seed cũ hoặc đưa thông tin xác thực dịch vụ vào frontend. Khi lên staging, phục vụ frontend và /api cùng origin, cấp danh tính backend theo môi trường, cấp quyền admin ở phía máy chủ, kiểm tra chính sách Rules và chỉ bật truy cập từ xa sau nghiệm thu.
