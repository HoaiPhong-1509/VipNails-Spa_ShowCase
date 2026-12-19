# HƯỚNG DẪN SỬ DỤNG HỆ THỐNG VIP NAILS & SPA

> **Tài liệu hướng dẫn nghiệp vụ nội bộ**  
> **Dành cho:** Phòng Nhân sự (HR), Quản lý Salon, Lễ tân và Nhân viên vận hành  
> **Phiên bản hệ thống:** Showcase Portfolio Edition  
> **Ngôn ngữ:** Tiếng Việt  

---

## MỤC LỤC
1. [Giới thiệu tổng quan hệ thống](#1-giới-thiệu-tổng-quan-hệ-thống)
2. [Đăng nhập và phân quyền sử dụng](#2-đăng-nhập-và-phân-quyền-sử-dụng)
3. [Hướng dẫn đọc trang Tổng quan kinh doanh (Business Overview)](#3-hướng-dẫn-đọc-trang-tổng-quan-kinh-doanh-business-overview)
4. [Hướng dẫn xem và quản lý lịch hẹn (Appointments)](#4-hướng-dẫn-xem-và-quản-lý-lịch-hẹn-appointments)
5. [Hướng dẫn tra cứu và quản lý thông tin khách hàng (Customers)](#5-hướng-dẫn-tra-cứu-và-quản-lý-thông-tin-khách-hàng-customers)
6. [Hướng dẫn điểm danh (Check-in) và thiết bị tự phục vụ (Kiosk)](#6-hướng-dẫn-điểm-danh-check-in-và-thiết-bị-tự-phục-vụ-kiosk)
7. [Hướng dẫn tra cứu danh mục dịch vụ (Services)](#7-hướng-dẫn-tra-cứu-danh-mục-dịch-vụ-services)
8. [Bảng xử lý các tình huống thường gặp](#8-bảng-xử-lý-các-tình-huống-thường-gặp)
9. [Quy định an toàn và bảo mật thông tin dành cho nhân viên](#9-quy-định-an-toàn-và-bảo-mật-thông-tin-dành-cho-nhân-viên)
10. [Bảng thuật ngữ Anh — Việt](#10-bảng-thuật-ngữ-anh--việt)
11. [Câu hỏi thường gặp (FAQ)](#11-câu-hỏi-thường-gặp-faq)

---

## 1. Giới thiệu tổng quan hệ thống

### 1.1 Mục đích xây dựng hệ thống
Hệ thống phần mềm **VIP NAILS & SPA** được thiết kế nhằm số hóa và tối ưu hóa toàn diện quy trình vận hành của salon làm móng chuyên nghiệp:
- **Kiểm soát sức chứa salon theo thời gian thực:** Đảm bảo số lượng khách đặt hẹn trong từng khung giờ không vượt quá năng lực phục vụ tối đa của salon (`totalCapacity`), ngăn ngừa tình trạng quá tải hoặc trùng lịch làm móng.
- **Tiếp đón khách hàng tự động tại quầy:** Hỗ trợ thiết bị máy tính bảng tự phục vụ (Kiosk) đặt tại cửa ra vào để khách hàng tự điểm danh khi đã đến nơi, hoặc lấy số thứ tự cho khách đến trực tiếp (Walk-in).
- **Quản lý dữ liệu khách hàng tập trung:** Tự động lưu giữ lịch sử làm dịch vụ, số lần ghé thăm và các chương trình ưu đãi tích điểm cho từng khách hàng.
- **Bảo mật và phân quyền rõ ràng:** Đảm bảo mỗi nhân viên chỉ truy cập đúng chức năng phù hợp với vị trí công việc của mình.

### 1.2 Phân biệt hai phân hệ chính
Hệ thống được chia thành 2 phân hệ hoàn toàn tách biệt:

| Phân hệ | Đối tượng sử dụng | Địa chỉ truy cập | Chức năng chính |
|---|---|---|---|
| **Cổng Đặt Lịch Công Khai (Public Booking & Kiosk)** | Khách hàng của tiệm | `/book` (Đặt lịch online)<br>`/checkin` (Kiosk tại tiệm) | Khách tự chọn dịch vụ cho nhóm, chọn ngày giờ, điền thông tin và xác nhận cuộc hẹn; hoặc tự điểm danh khi đến tiệm. |
| **Cổng Quản Trị Salon (Admin Portal)** | Quản lý, Lễ tân, Nhân viên được cấp quyền | `/admin/login`<br>`/admin` (Trang tổng quan) | Theo dõi lịch hẹn, quản lý lượt check-in trong ngày, tra cứu hồ sơ khách hàng, cập nhật dịch vụ và cấu hình salon. |

---

## 2. Đăng nhập và phân quyền sử dụng

### 2.1 Cách thức đăng nhập vào hệ thống
Nhân viên sử dụng trình duyệt web (Google Chrome, Microsoft Edge, Safari) truy cập vào địa chỉ:
`https://[tên-miền-của-salon]/admin/login`

Giao diện đăng nhập hỗ trợ 2 phương thức:
1. **Đăng nhập bằng tài khoản Google (Phương thức chính):**
   - Nhấn nút **"Sign in with Google"**.
   - Chọn tài khoản email Google công việc đã được người quản lý thêm vào danh sách quản trị viên của salon (`AdminUser`).
   - Hệ thống tự động xác thực và chuyển hướng vào trang làm việc tương ứng.
2. **Đăng nhập khẩn cấp bằng mật khẩu (Emergency Password Access):**
   - Sử dụng khi dịch vụ Google tạm thời gián đoạn hoặc theo hướng dẫn của người phụ trách kỹ thuật.
   - Nhấn liên kết *Go to Emergency Password Access* dưới thông báo lỗi, nhập Email và Mật khẩu được cấp.

> [!IMPORTANT]
> **Chính sách tự động khóa tài khoản (Account Lockout):**  
> Để bảo vệ hệ thống trước hành vi dò quét mật khẩu, nếu nhập sai mật khẩu **5 lần liên tiếp**, tài khoản sẽ tự động bị khóa đăng nhập trong vòng **15 phút** (`lockedUntil`). Sau 15 phút, hệ thống sẽ tự động mở lại để nhân viên thử lại. Trong trường hợp cần mở khóa gấp, nhân viên vui lòng liên hệ Quản lý salon có thẩm quyền.

### 2.2 Thời hạn phiên làm việc (Session Duration)
- Phiên đăng nhập được quản lý bằng cookie an toàn (`HttpOnly`, `SameSite=Lax`).
- Thời hạn phiên làm việc tiêu chuẩn là **7 ngày** (`DEFAULT_ADMIN_SESSION_TTL_DAYS = 7`). Khi hết hạn, nhân viên cần thực hiện đăng nhập lại để tiếp tục công việc.

### 2.3 Phân định các vai trò người dùng (Roles) & Ma trận quyền hạn thực tế
Hệ thống phân cấp 3 vai trò tài khoản dựa trên các chốt chặn kiểm soát quyền (`RolesGuard` và `AdminAuthGuard`) trong mã nguồn:

```mermaid
flowchart TD
    SA["SUPER_ADMIN (Tổng Quản Trị)"] --> AD["ADMIN (Quản Trị Viên Salon)"]
    AD --> MG["MANAGER (Quản Lý Ca / Lễ Tân)"]
```

#### Ma trận phân quyền chi tiết theo Backend Controller:

| Nhóm chức năng nghiệp vụ | `SUPER_ADMIN` | `ADMIN` | `MANAGER` | Căn cứ mã nguồn kiểm soát |
|---|:---:|:---:|:---:|---|
| **Quản lý lịch hẹn (Appointments)** | Cho phép | Cho phép | Cho phép | `AppointmentsController`: `@UseGuards(AdminAuthGuard)` |
| **Hồ sơ khách hàng (Customers)** | Cho phép | Cho phép | Cho phép | `CustomersController`: `@UseGuards(AdminAuthGuard)` |
| **Điểm danh tại quầy (Check-in)** | Cho phép | Cho phép | Cho phép | `CheckInsController`: `@UseGuards(AdminAuthGuard)` |
| **Danh mục dịch vụ (Services)** | Cho phép | Cho phép | Cho phép | `ServicesController`: `@UseGuards(AdminAuthGuard)` |
| **Cài đặt salon (Business Settings)** | Cho phép | Cho phép | **Bị chặn (403)** | `BusinessSettingsController`: `@Roles(Role.SUPER_ADMIN, Role.ADMIN)` |
| **Quản trị thiết bị Kiosk (Setup / Revoke)** | Cho phép | Cho phép | **Bị chặn (403)** | `AdminKioskController`: `@Roles(Role.SUPER_ADMIN, Role.ADMIN)` |
| **Quản lý tài khoản Admin (`/admin/admin-users`)** | Quyền hạn cấp cao | Bị ẩn / Bị chặn (403) | Bị ẩn / Bị chặn (403) | Backend: `@Roles(Role.SUPER_ADMIN)` / UI: `allowedRoles: ["SUPER_ADMIN"]` |
| **Giám sát hệ thống (`/admin/monitoring`)** | Quyền hạn cấp cao | Bị ẩn / Bị chặn (403) | Bị ẩn / Bị chặn (403) | Backend: `@Roles(Role.SUPER_ADMIN)` / UI: `allowedRoles: ["SUPER_ADMIN"]` |
| **Trung tâm thông báo (`/admin/notifications`)** | Cho phép | Cho phép | Cho phép | Backend: `NotificationsController` / UI: chuông thông báo + Web Push |

- **`SUPER_ADMIN` (Tổng Quản Trị):** Dành cho chủ sở hữu hoặc quản trị viên cấp cao nhất. Có toàn quyền quản lý cấu hình salon, cấp mã kích hoạt thiết bị Kiosk, điều hành danh mục dịch vụ, quản trị tài khoản quản trị viên, giám sát hạ tầng máy chủ và toàn bộ dữ liệu lịch hẹn/khách hàng.
- **`ADMIN` (Quản Trị Viên Salon):** Dành cho Quản lý salon. Được phép thay đổi giờ mở cửa, sức chứa tối đa, cấp mã kích hoạt máy Kiosk, cập nhật bảng giá dịch vụ và xử lý toàn bộ dữ liệu lịch hẹn/khách hàng.
- **`MANAGER` (Quản Lý Ca / Lễ Tân):** Dành cho nhân viên lễ tân và điều phối ca làm việc. Thực hiện các nghiệp vụ tiếp đón hàng ngày (lịch hẹn, check-in, khách hàng, dịch vụ), nhưng bị chặn hoàn toàn khỏi việc thay đổi cấu hình tiệm hoặc cấp mã Kiosk.

---

## 3. Hướng dẫn đọc trang Tổng quan kinh doanh (Business Overview)

Sau khi đăng nhập cổng quản trị (`/admin`), nhân viên và quản lý sẽ thấy màn hình **Business Overview** hiển thị các chỉ số hoạt động theo khung thời gian **`7 days`**, **`30 days`** (mặc định) hoặc **`90 days`**. Ở thanh trên cùng của khu vực Admin cũng có nút chuyển đổi giao diện Sáng / Tối (**Light / Dark mode**) giúp dễ quan sát khi làm việc lâu.

### 3.1 Cách hệ thống xác định khung ngày báo cáo
- Hệ thống lấy **múi giờ salon** được cấu hình trong `Business Settings` (`BusinessSettings.timezone`, mặc định `America/New_York`).
- Khoảng thời gian báo cáo luôn được tính theo **ngày hẹn (`startAt`)** từ `00:00:00` của `(số ngày - 1)` ngày trước đến **`23:59:59.999` của ngày HÔM NAY theo múi giờ salon** (hiển thị ngay dưới tiêu đề *Business Overview*).
- Phần trăm tăng/giảm (`+X%` / `-X%`) được so sánh với **kỳ trước liền kề có cùng độ dài** (`vs previous 7 / 30 / 90 days`).

### 3.2 Quy tắc tính cho từng thẻ KPI và biểu đồ

| Thành phần trên Business Overview | Trạng thái lịch hẹn được tính | Ghi chú |
|---|---|---|
| **Appointments** | **Tất cả trạng thái** (`PENDING`, `CONFIRMED`, `CHECKED_IN`, `COMPLETED`, `CANCELLED`, `NO_SHOW`) | Đếm tổng số cuộc hẹn có `startAt` nằm trong khung ngày báo cáo. |
| **Revenue** | **Mọi trạng thái TRỪ `CANCELLED` và `NO_SHOW`** | Cộng tổng `totalPrice` của khách trong lịch hẹn. **Không** bắt buộc lịch phải ở trạng thái `COMPLETED`. |
| **Completed** | **Chỉ** `COMPLETED` | Đếm số lịch hẹn đã hoàn thành trong khung ngày báo cáo. |
| **Completion rate** | `Completed / Appointments × 100%` | Làm tròn 1 chữ số thập phân. |
| **Daily revenue** (biểu đồ đường) | **Mọi trạng thái TRỪ `CANCELLED` và `NO_SHOW`** | Gom doanh thu theo từng ngày dương lịch của salon và vẽ đường so sánh kỳ trước. |
| **Service categories** (biểu đồ tròn) | **Mọi trạng thái TRỪ `CANCELLED` và `NO_SHOW`** | Phân bổ số lượng dịch vụ đã đặt theo danh mục (`category`). |
| **Recent appointments** (bảng dưới cùng) | **Tất cả trạng thái** | Hiển thị tối đa 10 lịch hẹn gần nhất nằm trong khung ngày báo cáo; bấm vào từng dòng để mở modal chi tiết. |

> [!IMPORTANT]
> **Vì sao lịch hẹn mới tạo (hoặc đã bấm `Completed`) có thể chưa hiện trên Business Overview?**  
> Đây là **thiết kế ghi nhận báo cáo theo ngày phục vụ (`startAt`)**, không phải lỗi hệ thống:
> 1. Nếu lịch hẹn được đặt cho **ngày mai hoặc ngày trong tương lai** (so với ngày hôm nay theo múi giờ salon), bản ghi đó sẽ **hiện ngay tại `/admin/appointments`** nhưng **chưa được tính vào Business Overview** kể cả khi bạn bấm chuyển sang `COMPLETED` sớm. Khi bước sang đúng ngày `startAt`, chỉ số trên Overview sẽ tự động ghi nhận.
> 2. Nếu bạn thử nghiệm ở Việt Nam (`UTC+7`) trong khi múi giờ salon là `America/New_York` (`UTC-5`), buổi sáng ở Việt Nam có thể vẫn là ngày hôm trước tại salon — lịch đặt theo ngày VN có thể rơi vào "ngày mai" của salon.
> 3. Nếu mở sẵn tab Business Overview ở cửa sổ khác trong lúc tạo lịch bằng modal Admin (`createAdminAppointment`), hãy bấm nút **Refresh** ở góc trên bên phải trang Business Overview để cập nhật lại dữ liệu mới nhất (sự kiện tự động làm mới realtime hiện kích hoạt trực tiếp cho luồng khách đặt online và check-in tại quầy).

---

## 4. Hướng dẫn xem và quản lý lịch hẹn (Appointments)

### 4.1 Truy cập và tìm kiếm lịch hẹn
Lễ tân và Quản lý truy cập mục **Workspace → Appointments** trên thanh điều hướng bên trái.

Các công cụ hỗ trợ trên giao diện:
- **Thanh tìm kiếm:** Nhập tên khách hàng hoặc số điện thoại để lọc nhanh cuộc hẹn.
- **Bộ lọc ngày:** Xem lịch hẹn của hôm nay, ngày mai hoặc chọn một khoảng ngày cụ thể trên lịch.
- **Bộ lọc trạng thái:** Lọc theo các trạng thái (Chờ xác nhận, Đã xác nhận, Đã hoàn thành, v.v.).

### 4.2 Các thông tin hiển thị trên mỗi lịch hẹn
Khi bấm vào xem chi tiết một cuộc hẹn, nhân viên sẽ thấy:
1. **Thông tin khách hàng:** Họ và tên, số điện thoại liên lạc.
2. **Quy mô nhóm (`Party Size`):** Số lượng khách đi cùng trong cuộc hẹn (ví dụ: nhóm 1 người, 2 người hoặc 3 người).
3. **Thời gian phục vụ:** Giờ bắt đầu (`Start Time`) và giờ dự kiến kết thúc (`End Time`).
4. **Chi tiết dịch vụ từng khách:** Tên dịch vụ cụ thể đã chọn, thời lượng thực hiện (phút) và đơn giá tương ứng.
5. **Ghi chú của khách (`Notes`):** Yêu cầu đặc biệt của khách hàng (ví dụ: làm móng dịp đặc biệt, yêu cầu thợ quen).
6. **Nguồn đặt hẹn:** `ONLINE` (Khách tự đặt qua trang web) hoặc `WALK_IN` (Khách đến trực tiếp salon).

### 4.3 Quy tắc chuyển đổi trạng thái lịch hẹn (State Transitions)
Hệ thống thiết lập máy trạng thái nghiêm ngặt để đảm bảo tính toàn vẹn dữ liệu:

```mermaid
flowchart TD
    P["PENDING (Chờ xử lý)"] -->|Xác nhận| C["CONFIRMED (Đã xác nhận)"]
    P -->|Hủy lịch| CN["CANCELLED (Đã hủy)"]
    
    C -->|Khách đến tiệm| CI["CHECKED_IN (Đã điểm danh)"]
    C -->|Hoàn thành dịch vụ| CP["COMPLETED (Đã hoàn thành)"]
    C -->|Hủy lịch hẹn| CN
    C -->|Khách không đến| NS["NO_SHOW (Vắng mặt)"]
    
    CI -->|Hoàn thành dịch vụ| CP
    CI -->|Khách bỏ về| NS
    
    subgraph TerminalStates["Trạng thái kết thúc (Không thể đổi sang trạng thái khác)"]
        CP
        CN
        NS
    end
```

**Bảng quy tắc chuyển đổi cụ thể được hệ thống cho phép:**
- **Từ `PENDING`:** Chỉ có thể chuyển sang `CONFIRMED` hoặc `CANCELLED`.
- **Từ `CONFIRMED`:** Có thể chuyển sang `CHECKED_IN`, `COMPLETED`, `CANCELLED`, hoặc `NO_SHOW`.
- **Từ `CHECKED_IN`:** Chỉ có thể chuyển sang `COMPLETED` hoặc `NO_SHOW`.
- **`COMPLETED`, `CANCELLED`, `NO_SHOW`:** Là các trạng thái kết thúc (terminal states). Hệ thống **không cho phép chuyển đổi sang bất kỳ trạng thái nào khác** một khi cuộc hẹn đã kết thúc nhằm bảo toàn số liệu kế toán và nhật ký kiểm toán.

> [!NOTE]
> **Không có chức năng xóa vĩnh viễn:** Hệ thống không cung cấp nút xóa cuộc hẹn khỏi cơ sở dữ liệu. Mọi cuộc hẹn không thể phục vụ đều phải được chuyển sang `CANCELLED` hoặc `NO_SHOW` để lưu vết lịch sử phục vụ.

---

## 5. Hướng dẫn tra cứu và quản lý thông tin khách hàng (Customers)

### 5.1 Danh sách khách hàng (`/admin/customers`)
Mục **Customers → Customer List** hiển thị danh bạ toàn bộ khách hàng từng sử dụng dịch vụ của salon:
- **Tìm kiếm:** Gõ tên hoặc số điện thoại (hệ thống tự động lọc không phân biệt chữ hoa hay chữ thường).
- **Phân loại khách hàng tự động:**
  - **Khách quay lại (`Returning`):** Là khách có **ít nhất hai lượt check-in (`CHECKED_IN`) hoặc hoàn thành lịch hẹn (`COMPLETED`)** được hệ thống ghi nhận.
  - **Khách mới (`New`):** Là khách có **dưới hai lượt check-in hoặc hoàn thành** được hệ thống ghi nhận.
  *(Lưu ý: Tiêu chí này là chỉ số thống kê kỹ thuật dựa trên tần suất ghé thăm, không thay thế cho chính sách thành viên hoặc chương trình tri ân do chủ salon ban hành).*
- **Tổng quan nhanh:** Số lần đã đến, ngày ghé thăm gần nhất và cuộc hẹn tiếp theo (nếu có).

### 5.2 Xem chi tiết hồ sơ khách hàng (`/admin/customers/[id]`)
Khi bấm vào tên khách hàng, giao diện hiển thị 3 phần rõ rệt:
1. **Thống kê hoạt động:**
   - Tổng số cuộc hẹn đã đặt.
   - Tổng số lần dịch vụ đã hoàn thành (`Total Completed Visits`).
   - **Tổng giá trị dịch vụ ghi nhận (`Total Spend`):** Tổng giá trị dịch vụ ghi nhận trong các lịch hẹn thuộc những trạng thái được hệ thống thống kê (`CHECKED_IN` và `COMPLETED`).  
     *(Lưu ý: Con số này được tính toán dựa trên ảnh chụp giá tiền dịch vụ tại thời điểm tạo lịch hẹn. Giá trị này mang tính tham khảo thống kê, không phải hóa đơn tài chính, không đại diện cho doanh thu thực tế đã thu hoặc số dư thanh toán của khách).*
   - Ngày đầu tiên đến tiệm và ngày ghé thăm gần nhất.
2. **Lịch sử cuộc hẹn (`Booking History`):**
   - Danh sách chi tiết từng lần hẹn trước đây kèm dịch vụ khách từng làm, số lượng khách đi cùng và tổng giá tiền.
3. **Lịch sử nhận quà / ưu đãi (`Reward Claims`):**
   - Ghi nhận các phần quà tri ân hoặc mã ưu đãi khách hàng đã mở khóa khi điểm danh tại Kiosk.

### 5.3 Chỉnh sửa thông tin khách hàng
Nhân viên được phép cập nhật thông tin khi khách có yêu cầu đổi số điện thoại hoặc cập nhật lại tên:
- Bấm vào biểu tượng cây bút **"Chỉnh sửa"** cạnh tên khách hàng.
- Cập nhật Họ, Tên và Số điện thoại mới.
- **Kiểm tra an toàn số điện thoại:** Hệ thống yêu cầu số điện thoại hợp lệ (tối thiểu 10 chữ số, chuẩn hóa theo định dạng E.164). Nếu số điện thoại mới trùng với một khách hàng khác đã có trong hệ thống, phần mềm sẽ hiển thị cảnh báo từ chối (`Duplicate phone conflict`) để ngăn ngừa tình trạng gộp nhầm hồ sơ hai khách hàng khác nhau.

---

## 6. Hướng dẫn điểm danh (Check-in) và thiết bị tự phục vụ (Kiosk)

### 6.1 Khách hàng tự check-in tại máy Kiosk đặt tại cửa (`/checkin`)
Thiết bị máy tính bảng Kiosk được đặt cố định tại quầy để khách hàng tự thao tác nhanh:
1. **Bước 1 — Màn hình chào mừng:** Khách chạm vào màn hình để bắt đầu.
2. **Bước 2 — Nhập số điện thoại:** Khách bấm số điện thoại cá nhân trên bàn phím số cảm ứng.
3. **Bước 3 — Hệ thống xử lý tự động:**
   - **Trường hợp khách ĐÃ ĐẶT HẸN ONLINE:**  
     Hệ thống tìm cuộc hẹn của khách trong ngày làm việc hiện tại.  
     *Lưu ý quan trọng:* Cuộc hẹn online phải ở trạng thái **`CONFIRMED`** thì Kiosk mới tự động chuyển sang **`CHECKED_IN`**. Nếu cuộc hẹn còn ở `PENDING`, màn hình sẽ nhắc khách liên hệ lễ tân để xác nhận.
   - **Trường hợp khách ĐẾN TRỰC TIẾP (Walk-in):**  
     Nếu khách chưa có lịch hẹn hôm nay, màn hình Kiosk chuyển sang bước cho khách nhập tên và chọn nhóm dịch vụ cần làm để lấy số thứ tự xếp hàng.
4. **Bước 4 — Màn hình kết quả & Ưu đãi tri ân:** Màn hình thông báo check-in thành công, hiển thị số lần khách đã đến tiệm và mã quà tặng (nếu salon đang có chương trình khuyến mãi mở khóa quà tri ân).

> [!TIP]
> **Chống điểm danh trùng lặp trong ngày (Business Date Rule):**  
> Cơ sở dữ liệu salon áp dụng ràng buộc duy nhất theo ngày kinh doanh địa phương (`customerId + checkInBusinessDate`). Nếu cùng một khách hàng bấm số điện thoại lần thứ hai trong cùng một ngày, Kiosk sẽ hiển thị thông báo khách đã được ghi nhận trước đó và không tạo thêm lượt trùng.

### 6.2 Lễ tân theo dõi lượt Check-in tại quầy (`/admin/check-in`)
Trên máy tính làm việc của lễ tân, màn hình **Check-in Dashboard** cập nhật liên tục:
- **4 Thẻ thống kê hôm nay:**
  - Tổng số lượt khách đã check-in (`Total Check-Ins`).
  - Số khách đến trực tiếp (`Walk-in`).
  - Số khách đã đặt trước qua mạng (`Online`).
  - Tổng số lượng khách thực tế (`Total Guests`).
- **Danh sách xếp hàng:** Hiển thị thời gian khách bấm máy, dịch vụ yêu cầu và số lượng người đi cùng để lễ tân sắp xếp bàn và gọi thợ phù hợp.

### 6.3 Cấp mã thiết lập cho máy Kiosk (Dành cho Quản lý / Admin)
Khi salon trang bị thêm máy tính bảng mới hoặc máy Kiosk bị khởi động lại mất kết nối:
1. Người quản lý (vai trò `ADMIN` hoặc `SUPER_ADMIN`) đăng nhập cổng quản trị, truy cập mục **Operations → Kiosk**.
2. Nhấn nút **"Generate Setup Code"** trên màn hình để nhận mã kích hoạt gồm **6 chữ số**.
3. **Quy định sử dụng mã:**
   - **Thời hạn hiệu lực:** Mã chỉ có giá trị trong vòng **15 phút** kể từ thời điểm bấm tạo trên giao diện.
   - **Sử dụng một lần duy nhất:** Mỗi mã chỉ dùng để liên kết cho một máy tính bảng duy nhất. Ngay khi thiết bị kích hoạt thành công, mã sẽ tự động vô hiệu, không thể tái sử dụng cho máy khác.
   - **Bảo mật:** Không gửi mã qua tin nhắn không bảo đảm. Nếu quá 15 phút chưa kịp nhập, người quản lý cần bấm tạo mã mới trực tiếp trên giao diện.
4. Mở trình duyệt trên máy tính bảng Kiosk, nhập mã kích hoạt 6 chữ số để thiết bị tự động liên kết vào hệ thống tiệm.

---

## 7. Hướng dẫn tra cứu danh mục dịch vụ (Services)

Nhân viên truy cập mục **Business → Services** để tra cứu thông tin phục vụ khách hàng:
- **Danh mục dịch vụ (`Category`):** Các nhóm dịch vụ chính (ví dụ: *Manicure, Pedicure, Dipping Powder, Acrylic Nails, Gel Extensions, Waxing*).
- **Tên dịch vụ & Phiên bản:** Mỗi dịch vụ ghi rõ tên, mô tả ngắn gọn và biến thể nếu có (ví dụ: *Regular Pedicure, Deluxe Spa Pedicure, Volcano Spa Pedicure*).
- **Thời lượng dự kiến (`Duration`):** Thời gian tính bằng phút (ví dụ: 30 phút, 45 phút, 60 phút) — đây là thông số hệ thống dùng để tính toán khung giờ nhận khách tự động.
- **Loại giá (`Price Type` theo định nghĩa hệ thống):**
  - `FIXED`: Giá cố định rõ ràng.
  - `STARTING_AT`: Giá khởi điểm (tùy thuộc vào độ dài móng hoặc trang trí thêm).
  - `VARIES`: Giá linh hoạt (xác định sau khi nhân viên tư vấn trực tiếp theo yêu cầu cụ thể của khách).

> [!NOTE]
> Bảng giá hiển thị trên phiên bản Showcase là dữ liệu mô phỏng minh họa quy trình phần mềm, không đại diện cho giá niêm yết thương mại chính thức ngoài đời thực của salon.

---

## 8. Bảng xử lý các tình huống thường gặp

Dưới đây là cẩm nang xử lý nhanh các tình huống thực tế tại salon dành cho nhân sự và lễ tân:

| Tình huống phát sinh | Nguyên nhân có thể | Cách xử lý chuẩn dành cho nhân viên |
|---|---|---|
| **Không đăng nhập được bằng nút Google** | Email chưa được thêm vào danh sách quản trị viên hoặc trình duyệt chặn cookie. | 1. Kiểm tra xem có đang đăng nhập đúng tài khoản Google công việc được salon cấp không.<br>2. Thử mở trình duyệt ở chế độ ẩn danh (Incognito).<br>3. Báo Quản lý salon kiểm tra xem tài khoản đã được cấp quyền trong hệ thống chưa. |
| **Màn hình thông báo tài khoản bị khóa tạm thời** | Nhập sai mật khẩu liên tiếp 5 lần. | Đợi đủ 15 phút để hệ thống tự mở khóa, hoặc nhờ Quản lý salon hỗ trợ mở khóa. |
| **Không thấy mục Cài đặt Salon hoặc Quản lý Kiosk** | Tài khoản của bạn thuộc vai trò `MANAGER`. | Đây là thiết kế bảo mật chuẩn của hệ thống. Các mục này chỉ dành cho cấp Quản lý salon (`ADMIN` hoặc `SUPER_ADMIN`). Liên hệ cấp trên nếu cần điều chỉnh giờ mở cửa. |
| **Khách tự bấm Kiosk nhưng máy không tự nhận lịch hẹn** | Lịch hẹn trực tuyến của khách vẫn đang ở trạng thái `PENDING` (chưa được xác nhận). | Lễ tân mở mục Appointments, kiểm tra và chuyển trạng thái cuộc hẹn của khách sang `CONFIRMED`. Sau đó hướng dẫn khách thao tác lại trên Kiosk hoặc lễ tân đổi sang `CHECKED_IN` thủ công. |
| **Khách tự bấm số tại Kiosk nhưng máy báo "Already checked in"** | Khách đã bấm số điện thoại check-in trước đó trong cùng ngày. | Giải thích nhã nhặn với khách rằng hệ thống đã ghi nhận tên khách vào hàng đợi hôm nay rồi, mời khách ngồi ghế chờ lễ tân sắp xếp thợ. |
| **Khách gọi điện muốn hủy lịch hẹn** | Khách bận việc đột xuất. | Mở chi tiết cuộc hẹn của khách, chuyển trạng thái từ `CONFIRMED` sang `CANCELLED`. Ghi chú lý do vào ô Notes nếu cần. Không tìm cách xóa cuộc hẹn. |
| **Máy tính bảng Kiosk hiện màn hình "Thiết bị chưa được kích hoạt"** | Phiên kết nối của Kiosk bị hết hạn hoặc thiết bị bị thu hồi trên máy chủ. | Báo Quản lý salon vào mục `/admin/kiosk` bấm *Generate Setup Code* (mã 6 chữ số có hiệu lực 15 phút) và nhập lại mã trên máy tính bảng. |
| **Tạo lịch hẹn mới (đã thấy ở `/admin/appointments`) nhưng Business Overview không tăng số** | Lịch hẹn có `startAt` nằm ở **ngày tương lai** theo múi giờ salon (`BusinessSettings.timezone`), hoặc tab Overview mở sẵn chưa bấm Refresh. | Kiểm tra dòng khoảng ngày hiển thị dưới tiêu đề *Business Overview*. Nếu muốn test thấy số liệu nhảy ngay, tạo lịch hẹn vào **đúng ngày hôm nay theo múi giờ salon** rồi bấm nút **Refresh** trên trang Overview. |

---

## 9. Quy định an toàn và bảo mật thông tin dành cho nhân viên

Toàn bộ nhân viên khi tiếp cận và thao tác trên phần mềm VIP NAILS & SPA cần tuân thủ các nguyên tắc bảo mật sau:

1. **Bảo vệ quyền riêng tư của khách hàng:**
   - Số điện thoại, họ tên, lịch sử làm đẹp và mức chi tiêu của khách hàng là dữ liệu riêng tư.
   - Tránh đọc to số điện thoại khách hàng tại quầy trước mặt những người không liên quan.
   - Nghiêm cấm dùng thiết bị cá nhân chụp lại màn hình danh sách khách hàng để chia sẻ ra ngoài.
2. **Không dùng chung tài khoản đăng nhập:**
   - Mỗi nhân viên phải sử dụng đúng tài khoản email được cấp riêng.
   - Mọi thao tác cập nhật trạng thái lịch hẹn, chỉnh sửa thông tin khách đều được hệ thống ghi nhận kèm theo danh tính tài khoản thực hiện.
3. **Đăng xuất khi rời khỏi vị trí làm việc:**
   - Khi hết ca làm việc hoặc rời khỏi quầy lễ tân trong thời gian dài, nhân viên nên bấm nút **Đăng xuất (Logout)** hoặc khóa màn hình máy tính (`Windows + L`).
4. **Không tự ý cài đặt phần mềm lạ trên máy quầy:**
   - Máy tính tại quầy lễ tân chỉ sử dụng cho mục đích vận hành salon, tránh truy cập các trang web không an toàn.
5. **Tuân thủ quy trình xử lý dữ liệu sai sót:**
   - Khi phát hiện thông tin khách hàng bị nhập sai hoặc trùng lặp, thông báo cho Quản lý salon để kiểm tra đối soát, không tự ý tạo thêm tài khoản khách ảo.
6. **Báo cáo sự cố an ninh kịp thời:**
   - Nếu phát hiện nghi vấn lộ mật khẩu, xuất hiện tài khoản lạ trong hệ thống hoặc máy Kiosk có dấu hiệu bất thường, nhân viên có trách nhiệm thông báo sớm nhất có thể cho Quản lý salon để được hỗ trợ xử lý kịp thời.

---

## 10. Bảng thuật ngữ Anh — Việt

Để hỗ trợ nhân sự và nhân viên mới tiếp cận giao diện tiếng Anh một cách dễ dàng nhất, dưới đây là bảng đối chiếu thuật ngữ:

| Thuật ngữ tiếng Anh trên giao diện | Nghĩa tiếng Việt chuẩn | Giải thích ứng dụng thực tế tại salon |
|---|---|---|
| **Dashboard / Business Overview** | Bảng tổng quan kinh doanh | Màn hình thống kê doanh thu, số lượng lịch hẹn và tỷ lệ hoàn thành theo cửa sổ 7 / 30 / 90 ngày tính đến hôm nay (theo múi giờ salon). |
| **Dark Mode** | Chế độ giao diện tối | Chế độ màu nền tối riêng cho khu vực Admin, bật/tắt qua nút `ThemeSwitch` ở thanh trên cùng. |
| **Buffer Minutes** | Thời gian đệm giữa dịch vụ | Số phút cộng thêm ngoài thời lượng thực hiện dịch vụ (`serviceDuration`) để salon chuẩn bị ghế/dụng cụ. |
| **Appointments** | Quản lý lịch hẹn | Nơi xem danh sách các cuộc hẹn khách đã đặt trước hoặc cuộc hẹn sắp tới. |
| **Check-in** | Điểm danh / Xác nhận đến | Ghi nhận thời điểm khách hàng đã có mặt thực tế tại salon. |
| **Walk-in** | Khách vãng lai | Khách đến trực tiếp salon làm dịch vụ mà không đặt lịch hẹn trước qua mạng. |
| **Customer Directory** | Danh bạ khách hàng | Cơ sở dữ liệu lưu trữ thông tin, số điện thoại và lịch sử khách ghé tiệm. |
| **Party Size** | Số lượng khách trong nhóm | Số lượng người cùng đi trong một cuộc hẹn (ví dụ: mẹ và con gái cùng làm móng). |
| **Service Category** | Nhóm / Danh mục dịch vụ | Phân loại lớn các dịch vụ (ví dụ: Chăm sóc tay, Chăm sóc chân, Đắp bột). |
| **Duration (mins)** | Thời lượng (phút) | Khoảng thời gian dự kiến để hoàn thành dịch vụ móng tương ứng. |
| **Business Hours** | Giờ mở cửa salon | Khung thời gian tiệm mở cửa đón khách từ thứ Hai đến Chủ Nhật. |
| **Total Capacity** | Sức chứa tối đa | Số lượng khách tối đa salon có thể tiếp nhận phục vụ trong cùng một khung giờ. |
| **Kiosk** | Thiết bị tự phục vụ | Máy tính bảng đặt tại cửa để khách hàng tự nhập số điện thoại điểm danh. |
| **Session** | Phiên làm việc | Khoảng thời gian từ lúc nhân viên đăng nhập đến khi đăng xuất hoặc hết hạn. |

---

## 11. Câu hỏi thường gặp (FAQ)

### Q1: Khách hàng đi theo nhóm 3 người có thể đặt chung một cuộc hẹn không?
**Trả lời:** Có. Trang đặt lịch trực tuyến của salon hỗ trợ chức năng **Multi-guest Booking**. Khách có thể chọn `Party Size = 3`, sau đó chọn từng dịch vụ riêng biệt cho từng người (Khách 1, Khách 2, Khách 3). Hệ thống sẽ tự động tính toán tổng thời gian và kiểm tra xem salon còn đủ chỗ cho 3 khách cùng lúc hay không trước khi cho phép đặt.

### Q2: Tại sao một khung giờ hiển thị trên lịch lại không bấm chọn được?
**Trả lời:** Khung giờ đó đã đạt đến mức giới hạn sức chứa tối đa của tiệm (`Total Capacity`), hoặc salon đã đến giờ đóng cửa, hoặc khung giờ đó vi phạm quy định đặt hẹn trước tối thiểu (ví dụ: tiệm quy định phải đặt trước ít nhất 120 phút).

### Q3: Việc thanh toán và hủy lịch có liên quan đến tiền bạc trên phần mềm không?
**Trả lời:** Phiên bản Showcase không tích hợp cổng thanh toán trực tuyến và không lưu thông tin thẻ ngân hàng. Quy trình thu tiền thực tế cần thực hiện theo hướng dẫn riêng của salon. Do đó, việc hủy lịch trên phần mềm chỉ đơn giản là giải phóng khung giờ trống cho khách hàng khác.

### Q4: Tôi có thể sử dụng điện thoại cá nhân để đăng nhập vào trang quản trị `/admin` không?
**Trả lời:** Giao diện quản trị của hệ thống hoàn toàn tương thích với trình duyệt điện thoại di động (có menu thu gọn và bố cục thích ứng). Tuy nhiên, nhân viên chỉ nên đăng nhập trên thiết bị cá nhân khi được Quản lý salon cho phép và cần luôn bấm Đăng xuất sau khi hoàn tất công việc.

### Q5: Khi khách đổi số điện thoại mới thì lịch sử làm đẹp cũ có bị mất không?
**Trả lời:** Không bị mất. Lễ tân chỉ cần mở hồ sơ khách hàng tại `/admin/customers/[id]`, bấm nút chỉnh sửa và cập nhật số điện thoại mới. Toàn bộ lịch sử các lần đến trước đây vẫn được giữ nguyên vẹn gắn liền với mã định danh của khách hàng đó.

### Q6: Tôi vừa tạo một lịch hẹn mới (thậm chí đã bấm `Completed`) và thấy lịch ở `/admin/appointments`, nhưng các thẻ trên Business Overview không thay đổi?
**Trả lời:** Business Overview chỉ tổng hợp các lịch hẹn có ngày bắt đầu (`startAt`) nằm trong cửa sổ **`7 / 30 / 90 ngày` kết thúc vào `23:59:59` hôm nay theo múi giờ salon** (`BusinessSettings.timezone`). Mọi lịch hẹn đặt cho ngày mai hoặc các ngày sau đó sẽ **chưa được cộng vào Overview** (dù đã bấm `Completed` sớm) cho đến đúng ngày phục vụ. Ngoài ra, nếu bạn mở sẵn tab Overview khi tạo lịch từ modal Admin, hãy bấm nút **Refresh** trên trang Overview để tải lại dữ liệu mới nhất.

---

> [!NOTE]
> Tài liệu này được biên soạn phục vụ công tác đào tạo nhân sự nội bộ cho dự án **VIP NAILS & SPA**. Các chính sách thương mại và quy định vận hành cụ thể sẽ do Chủ salon quyết định và ban hành theo từng thời kỳ.
