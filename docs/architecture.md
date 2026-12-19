# VIP NAILS & SPA — Kiến trúc hệ thống & Mẫu thiết kế

> **Tài liệu tham khảo kỹ thuật (Bản Tiếng Việt dành cho HR / Tech Lead)**  
> Phân tích chi tiết kiến trúc thành phần, vòng đời request, mô hình cơ sở dữ liệu và các quyết định đánh đổi thiết kế.

---

## 1. Triết lý kiến trúc & Nguyên tắc cốt lõi

VIP NAILS & SPA được thiết kế theo mô hình **monorepo monolith tách biệt (decoupled monolith)**. Hệ thống ưu tiên sự đơn giản, khả năng vận hành ổn định dễ dự đoán và đảm bảo toàn vẹn ACID thay vì đưa thêm độ phức tạp của kiến trúc phân tán.

### Các quyết định kiến trúc trọng tâm:
1. **Nguồn sự thật duy nhất (Single Source of Truth):** Backend NestJS là nơi duy nhất quyết định nghiệp vụ, tính toán sức chứa, giá dịch vụ và khung giờ trống. Frontend không bao giờ tự suy đoán hay áp đặt tình trạng còn chỗ.
2. **Khóa bi quan thay vì lạc quan (Pessimistic Concurrency):** Khi nhiều khách đặt lịch đồng thời vào giờ cao điểm, hệ thống sử dụng khóa dòng cơ sở dữ liệu (`SELECT ... FOR UPDATE`) để tuần tự hóa kiểm tra sức chứa, đảm bảo tuyệt đối không xảy ra trùng lịch (double-booking).
3. **Ranh giới tách biệt giữa Frontend và Backend:** Frontend (Next.js) và Backend (NestJS) chạy ở hai runtime độc lập, giao tiếp hoàn toàn qua HTTP REST API, không chia sẻ bộ nhớ hay tiến trình.
4. **Ưu tiên toàn vẹn dữ liệu ở tầng DB:** Các ràng buộc nghiệp vụ quan trọng (như giới hạn check-in mỗi khách một lần/ngày) được khóa chặt trực tiếp bằng composite unique constraint trong PostgreSQL.

---

## 2. Kiến trúc thành phần & Ranh giới miền nghiệp vụ

Ứng dụng được chia thành các module nghiệp vụ gắn kết:

```mermaid
flowchart TD
    subgraph Frontend["Tầng Frontend (Next.js 16)"]
        PublicRouter["App Router (Public)"]
        AdminRouter["App Router (Admin)"]
        KioskRouter["App Router (Kiosk PWA)"]
        ApiClient["API Client (lib/api-client.ts)"]
        
        PublicRouter --> ApiClient
        AdminRouter --> ApiClient
        KioskRouter --> ApiClient
    end

    subgraph BackendCore["NestJS 11 Core API"]
        GlobalGuards["Bảo mật toàn cục (CsrfGuard, Throttler)"]
        GlobalGuards --> AuthModule["AuthModule (Argon2id, Google SSO, Sessions)"]
        
        AuthModule --> ApptModule["AppointmentsModule (Booking, Locking, Overview)"]
        AuthModule --> KioskModule["KioskModule (Tablet Check-In, Business Date)"]
        AuthModule --> CustModule["CustomersModule (Lịch sử, CRM)"]
        AuthModule --> SettingsModule["BusinessSettingsModule (Giờ mở cửa, Sức chứa)"]
        AuthModule --> PolicyModule["PoliciesModule (Kiểm toán SHA-256)"]
        
        ApptModule --> EventsModule["EventsModule (Realtime Kiosk)"]
        KioskModule --> EventsModule
    end

    subgraph DataAccess["Tầng Lưu trữ"]
        PrismaService["PrismaService (Global @prisma/client)"]
        PostgresDB[("PostgreSQL 16 Relational Engine")]
        
        ApptModule --> PrismaService
        KioskModule --> PrismaService
        CustModule --> PrismaService
        SettingsModule --> PrismaService
        PolicyModule --> PrismaService
        
        PrismaService --> PostgresDB
    end
```

### Các module hỗ trợ khác

Bên cạnh luồng đặt lịch trọng yếu ở trên, cùng một ứng dụng NestJS còn vận hành các module sau:

| Module | Trách nhiệm chính |
| --- | --- |
| `admin-users` | Quản lý vòng đời tài khoản chỉ dành cho `SUPER_ADMIN`, bảo vệ tài khoản root, phát sự kiện thay đổi vai trò/bảo mật |
| `media` | Upload ảnh có kiểm duyệt, kiểm tra dung lượng đĩa trống, tự động smart-crop ảnh Hero tỉ lệ `16:5` bằng `sharp` (`fit: 'cover'`, `position: 'attention'`), advisory lock khi kích hoạt Hero/About và xoay vòng 3 ảnh nổi bật trang chủ |
| `monitoring` | Health check, trạng thái sao lưu, thông số worker và kiểm soát chính sách lưu trữ (retention) |
| `notifications` | Transactional outbox, phân phối thông báo theo quyền/ưu tiên, SSE + Web Push + leo thang SMTP |
| `operational-events` | Quản lý kết nối SSE và luồng sự kiện vận hành realtime cho Admin |
| `public` | Các endpoint chỉ đọc cho trang giới thiệu công khai và bảng giá dịch vụ |
| `policies` | Lưu trữ văn bản pháp lý theo phiên bản, kiểm tra toàn vẹn SHA-256 và bằng chứng đồng ý |

### Pipeline gửi thông báo

Các service nghiệp vụ ghi sự kiện vào bảng outbox **trong cùng database transaction** với thay đổi dữ liệu chính. Sau đó một worker có cơ chế thuê khóa (lease) sẽ phân phối thông báo tới đúng người nhận theo cấu hình đăng ký:

```mermaid
flowchart LR
    Domain["Domain service<br/>(lịch hẹn, bảo mật, cảnh báo hệ thống)"]
    Outbox[("NotificationOutbox")]
    Worker["Outbox worker<br/>(lease + retry)"]
    Prefs["Cấu hình người nhận<br/>& phân tuyến danh mục"]
    SSE["Luồng SSE<br/>(trong ứng dụng)"]
    Push["Web Push worker<br/>(VAPID)"]
    Mail["SMTP cảnh báo<br/>(tuỳ chọn)"]
    Retention["Dọn dẹp định kỳ<br/>(retention)"]

    Domain -->|cùng tx| Outbox
    Outbox --> Worker
    Worker --> Prefs
    Prefs --> SSE
    Prefs --> Push
    Prefs --> Mail
    Outbox --> Retention
```

Cơ chế này đảm bảo việc tải lại trình duyệt hay lỗi mạng tạm thời không làm mất thông báo, đồng thời giữ transaction đặt lịch gọn và nhanh.

---

## 3. Luồng đặt lịch đa khách đồng thời cao (Multi-Guest Booking)

Khi khách hàng gửi yêu cầu đặt lịch, request đi qua nhiều lớp kiểm tra hợp lệ và khóa dòng bi quan:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Khách hàng (Trình duyệt)
    participant API as AppointmentsController
    participant Svc as AppointmentsService
    participant DB as PostgreSQL (Prisma tx)

    Client->>API: POST /api/public/appointments (payload + idempotencyKey)
    API->>Svc: createAppointment(dto, idempotencyKey)
    
    rect rgb(240, 248, 255)
        Note over Svc,DB: Transaction tương tác nguyên tử ($transaction)
        Svc->>DB: SELECT id FROM "BusinessSettings" WHERE "isSingleton" = true FOR UPDATE
        Note over DB: Tuần tự hóa các request đặt lịch đồng thời
        
        Svc->>DB: Kiểm tra lịch hẹn đã tồn tại theo idempotencyKey
        alt Key đã tồn tại và hash payload trùng khớp
            Svc-->>Client: Trả về lịch hẹn cũ (Idempotent 200 OK)
        else Key đã tồn tại nhưng hash payload KHÁC
            Svc-->>Client: Trả lỗi 409 Conflict (Idempotency conflict)
        end
        
        Svc->>DB: Cộng tổng SUM(partySize) các lịch chồng lấp trong [startAt, endAt)
        alt Tổng khách chồng lấp + dto.partySize > settings.totalCapacity
            Svc-->>Client: Trả lỗi 409 Conflict (Hết sức chứa salon)
        end

        Svc->>DB: Upsert hồ sơ Customer (theo SĐT đã chuẩn hóa)
        Svc->>DB: Tạo Appointment (trạng thái PENDING, thời gian lưu UTC)
        Svc->>DB: Tạo AppointmentService (ảnh chụp bất biến giá & thời lượng)
        Svc->>DB: Ghi nhận PolicyAgreement (bằng chứng đồng ý điều khoản)
        Note over DB: Commit transaction & giải phóng khóa dòng
    end

    Svc-->>Client: 201 Created (Chi tiết lịch hẹn & tóm tắt từng khách)
```

---

## 4. Luồng đăng nhập Google OAuth 2.0 Single Sign-On (SSO)

Khu vực quản trị hỗ trợ đăng nhập Google OAuth 2.0 kèm xác thực `state` nhằm chống tấn công CSRF và phát lại (replay):

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Quản trị viên salon
    participant Browser as Trình duyệt
    participant AuthCtrl as AuthController
    participant GoogleSvc as GoogleAuthService
    participant Google as Google Identity Server
    participant DB as PostgreSQL (Prisma)

    Admin->>Browser: Nhấn "Sign in with Google"
    Browser->>AuthCtrl: GET /api/auth/google
    AuthCtrl->>GoogleSvc: generateAuthUrl()
    Note over GoogleSvc: Sinh state CSPRNG 32-byte & lưu cookie cuốn chiếu (TTL 10 phút)
    GoogleSvc-->>Browser: 302 Redirect tới accounts.google.com/o/oauth2/v2/auth

    Admin->>Google: Xác thực bằng tài khoản Google
    Google-->>Browser: 302 Redirect tới /api/auth/google/callback?code=...&state=...
    Browser->>AuthCtrl: GET /api/auth/google/callback?code=...&state=...
    
    AuthCtrl->>GoogleSvc: handleCallback(code, state)
    GoogleSvc->>GoogleSvc: Kiểm tra state, TTL (< 10 phút) & đánh dấu đã dùng một lần
    GoogleSvc->>Google: Đổi authorization code lấy token
    Google-->>GoogleSvc: Trả về ID token & access token
    GoogleSvc->>GoogleSvc: Xác minh chữ ký ID token & trích xuất subject ID (sub)
    GoogleSvc->>DB: Tìm AdminUser theo googleSubjectId hoặc email
    
    alt Không tìm thấy hoặc tài khoản bị vô hiệu hóa
        GoogleSvc-->>Browser: 302 Redirect tới /admin/login?error=unauthorized
    else Tài khoản hợp lệ (ACTIVE)
        GoogleSvc->>DB: Tạo bản ghi Session (entropy 32-byte, lưu SHA-256 tokenHash)
        GoogleSvc-->>Browser: 302 Redirect tới /admin/check-in kèm Set-Cookie: vip_admin_session
    end
```

---

## 5. Mô hình dữ liệu & Quan hệ thực thể

Prisma schema đảm bảo toàn vẹn tham chiếu và các ràng buộc nghiệp vụ ghép:

```mermaid
erDiagram
    BusinessSettings ||--o{ BusinessHour : "định nghĩa giờ mở cửa"
    ServiceCategory ||--o{ Service : "phân loại"
    Customer ||--o{ Appointment : "đặt lịch"
    Customer ||--o{ CheckIn : "điểm danh"
    Customer ||--o{ PolicyAgreement : "đồng ý điều khoản"
    Appointment ||--o{ AppointmentService : "lưu ảnh chụp dịch vụ"
    AdminUser ||--o{ Session : "xác thực"

    BusinessSettings {
        uuid id PK
        boolean isSingleton UK
        string businessName
        int totalCapacity
        string timezone
    }

    Customer {
        uuid id PK
        string phone UK
        string fullName
        string email
    }

    Appointment {
        uuid id PK
        uuid customerId FK
        datetime startAt
        datetime endAt
        int partySize
        string status
        string idempotencyKey UK
        string payloadHash
    }

    AppointmentService {
        uuid id PK
        uuid appointmentId FK
        string serviceName
        decimal servicePrice
        int serviceDurationMinutes
    }

    CheckIn {
        uuid id PK
        uuid customerId FK
        string checkInBusinessDate
        string status
        datetime checkInTime
    }

    AdminUser {
        uuid id PK
        string email UK
        string googleSubjectId UK
        string passwordHash
        string role
        boolean isActive
    }

    Session {
        uuid id PK
        uuid adminUserId FK
        string tokenHash UK
        datetime expiresAt
    }
```

### Các bất biến toàn vẹn dữ liệu chính:
- `@@unique([customerId, checkInBusinessDate])` trong `CheckIn`: đảm bảo ở tầng DB một khách hàng không thể check-in hai lần trong cùng một ngày kinh doanh của salon.
- Unique index `idempotencyKey` trong `Appointment`: đảm bảo duy nhất tuyệt đối cho token chống gửi trùng từ client.
- Unique index `isSingleton` trong `BusinessSettings`: đảm bảo chỉ có một bản ghi cấu hình duy nhất, cho phép khóa dòng `FOR UPDATE` tất định.

---

## 6. Đánh đổi kiến trúc & Quyết định thiết kế

### A. Monolith tách biệt so với Microservices
- **Quyết định:** Xây dựng theo hướng monolith module hóa rõ ràng thay vì tách microservices.
- **Lý do:** Hệ thống phục vụ một đơn vị salon duy nhất với nhu cầu giao dịch nguyên tử chặt chẽ (sức chứa đặt lịch, hồ sơ khách hàng, hàng đợi kiosk). Tách microservices sẽ làm phát sinh giao dịch phân tán (Saga/2PC), độ trễ mạng và chi phí vận hành không cần thiết.

### B. Khóa dòng PostgreSQL so với Khóa phân tán Redis
- **Quyết định:** Dùng khóa dòng PostgreSQL (`SELECT ... FOR UPDATE`) trong interactive transaction của Prisma thay vì Redis (`Redlock`).
- **Lý do:** Nghiệp vụ đặt lịch cần tính nguyên tử xuyên suốt từ upsert khách hàng, kiểm tra sức chứa, tạo lịch hẹn đến lưu ảnh chụp dịch vụ. Tận dụng trực tiếp engine PostgreSQL giúp commit/rollback đồng bộ trong một nơi, không phát sinh điểm lỗi phụ thuộc từ dịch vụ Redis bên ngoài.

### C. Thẩm quyền múi giờ Server so với Client
- **Quyết định:** Server là nguồn sự thật tuyệt đối về giờ salon. Mọi mốc thời gian trong DB đều lưu theo UTC, còn ngày kinh doanh được tính động bằng `date-fns-tz` dựa trên `BusinessSettings.timezone` (mặc định `America/New_York`).
- **Lý do:** Ngăn lỗi lệch đồng hồ client, chuyển giờ mùa hè (DST) và khác biệt múi giờ giữa trình duyệt người dùng với địa điểm salon.

### D. Quy tắc cửa sổ báo cáo Business Overview (`7d / 30d / 90d`)
- **Quyết định:** Endpoint `GET /api/admin/appointments/dashboard-stats?range=7d|30d|90d` lọc các lịch hẹn có `startAt` nằm trong `[00:00:00 của (days - 1) ngày trước, 23:59:59.999 của ngày hôm nay]` theo **`BusinessSettings.timezone`**, và so sánh với kỳ trước liền kề cùng độ dài.
- **Phạm vi trạng thái:**
  - `Appointments` & `Recent appointments`: tính **mọi trạng thái** trong khung ngày.
  - `Revenue`, `Daily revenue`, `Service categories`: cộng **mọi trạng thái trừ `CANCELLED` và `NO_SHOW`** (không yêu cầu `COMPLETED`).
  - `Completed` & `Completion rate`: chỉ đếm lịch ở trạng thái **`COMPLETED`**.
- **Hệ quả chủ đích:** Lịch hẹn đặt cho **ngày mai hoặc ngày trong tương lai** (`startAt > cuối ngày hôm nay theo giờ salon`) vẫn xuất hiện ngay tại `/admin/appointments`, nhưng **chưa được cộng vào Business Overview** kể cả khi bấm `COMPLETED` sớm, nhằm đảm bảo doanh thu và KPI báo cáo phản ánh đúng **ngày phục vụ**. Ngoài ra, luồng `createAdminAppointment` hiện chỉ phát sự kiện realtime `check_in.completed` khi đánh dấu check-in ngay; nếu mở sẵn tab Business Overview ở tab khác khi tạo lịch qua modal Admin, người dùng bấm nút **Refresh** để tải lại số liệu.

### E. Xử lý ảnh Hero `16:5` thông minh trên backend
- **Quyết định:** Khi upload ảnh `HERO`, backend dùng `sharp` để tự động resize & smart-crop (`fit: 'cover'`, `position: 'attention'`, giới hạn chiều rộng tối đa `2560px`, không upscale ảnh nhỏ) về đúng tỉ lệ `16:5`, kết hợp trình cắt ảnh (`MediaImageCropper`) trên giao diện Admin.
- **Lý do:** Cho phép quản lý tải lên ảnh ở nhiều kích thước khác nhau mà không bị từ chối cứng hoặc vỡ khung banner trang chủ.
