# VIP NAILS & SPA — Hệ Thống Quản Lý & Đặt Lịch Salon Chuyên Nghiệp

> **Kho Lưu Trữ Trưng Bày Năng Lực Kỹ Thuật (Portfolio Showcase Repository)**  
> Trích xuất các mô-đun mã nguồn, kiến trúc và kiểm thử tiêu biểu từ dự án thực tế, thể hiện kỹ năng kỹ thuật full-stack TypeScript cho hệ thống vận hành salon lưu lượng cao.  
> **Tham chiếu thực tế sản phẩm:** [vipnailsshelby.com](https://vipnailsshelby.com/)

---

## 1. Giới thiệu tổng quan & Mục đích dự án

**VIP NAILS & SPA** là nền tảng quản trị vận hành và đặt lịch hẹn chuyên nghiệp được thiết kế theo mô hình kiến trúc decoupled monolith (monorepo). Hệ thống hợp nhất quy trình đặt lịch nhóm trực tuyến của khách hàng, máy tính bảng tự phục vụ (Kiosk) tiếp đón tại cửa tiệm, hệ thống hàng đợi check-in theo thời gian thực tại quầy lễ tân và hệ thống kiểm toán tính toàn vẹn dữ liệu.

### Mục tiêu kỹ thuật cốt lõi:
- **Cam kết không trùng lịch (Zero Double-Booking Guarantee):** Ngăn chặn triệt để xung đột lịch hẹn trong khung giờ cao điểm thông qua cơ chế khóa dòng bi quan (pessimistic row-level locking) và giao dịch kiểm tra sức chứa thời gian thực.
- **Tính lũy đẳng tuyệt đối (Strict Idempotency):** Bảo vệ hệ thống khỏi hiện tượng click đúp, gửi lại yêu cầu mạng và dữ liệu trùng lặp bằng mã định danh (idempotency key) và mã băm xác thực nội dung (payload hash).
- **Bảo mật truy cập cấp doanh nghiệp:** Xác thực phiên làm việc an toàn với thuật toán băm mật khẩu Argon2id, đăng nhập một lần (SSO) qua Google OAuth 2.0 có kiểm tra mã trạng thái, cấp mã thiết lập Kiosk bằng bộ sinh số ngẫu nhiên an toàn mật mã (CSPRNG `crypto.randomInt`) có hiệu lực 15 phút dùng một lần và băm lưu trữ bằng Argon2id, cùng xác thực nguồn gốc bảo vệ chống tấn công CSRF.
- **Bảo vệ môi trường kiểm thử (Fail-Closed Database Guard):** Cơ chế chốt chặn đa tầng ngăn ngừa tuyệt đối việc các tập lệnh kiểm thử kết nối nhầm vào cơ sở dữ liệu môi trường thực tế.

---

## 2. Các nhóm người sử dụng chính

Hệ thống được thiết kế phục vụ 3 nhóm người dùng với luồng nghiệp vụ riêng biệt:

1. **Khách hàng của salon (Customers):**
   - Đặt lịch hẹn làm móng trực tuyến 4 bước tiện lợi tại `/book` (chọn dịch vụ cho từng người trong nhóm, chọn ngày giờ, điền thông tin và xác nhận).
   - Tự điểm danh nhanh tại quầy thông qua máy tính bảng Kiosk `/checkin` bằng số điện thoại.
2. **Lễ tân và Quản lý salon (Staff & Managers):**
   - Theo dõi danh sách khách hàng điểm danh trong ngày tại `/admin/check-in`.
   - Xem, lọc và cập nhật trạng thái lịch hẹn (`PENDING`, `CONFIRMED`, `CHECKED_IN`, `COMPLETED`, `CANCELLED`, `NO_SHOW`).
   - Tra cứu hồ sơ khách quen (tiêu chuẩn $\ge 2$ lượt check-in hoặc hoàn tất), lịch sử dịch vụ và tổng giá trị dịch vụ ghi nhận trên lịch hẹn tại `/admin/customers`.
3. **Quản trị viên cấp cao (Admins & Super Admins):**
   - Quản trị cấu hình salon: Giờ mở cửa, thời gian đệm giữa các ca, sức chứa tối đa của tiệm.
   - Cấp mã thiết lập bảo mật kết nối cho thiết bị Kiosk mới.
   - Quản lý danh mục dịch vụ, thời lượng và bảng giá.

---

## 3. Tài liệu hướng dẫn dành cho Nhân sự & Vận hành (HR Guide)

Dành cho cán bộ nhân sự (HR), quản lý salon, lễ tân và nhân viên mới tiếp cận phần mềm mà không cần kiến thức lập trình:

👉 **[Xem Hướng Dẫn Sử Dụng Chi Tiết Cho Nhân Sự (docs/huong-dan-su-dung-cho-nhan-su.md)](docs/huong-dan-su-dung-cho-nhan-su.md)**

Nội dung tài liệu bao gồm:
- Quy trình đăng nhập Google và cơ chế mở khóa tài khoản.
- Phân biệt chi tiết quyền hạn giữa `SUPER_ADMIN`, `ADMIN` và `MANAGER`.
- Hướng dẫn xem lịch hẹn, tiếp nhận khách đến và cập nhật trạng thái.
- Hướng dẫn tra cứu hồ sơ khách hàng và chỉnh sửa số điện thoại an toàn.
- Hướng dẫn vận hành máy tính bảng điểm danh Kiosk tại quầy.
- Bảng hướng dẫn xử lý các sự cố thường gặp tại salon.
- 6 quy định bảo mật bắt buộc đối với nhân viên khi xử lý dữ liệu khách hàng.
- Bảng đối chiếu thuật ngữ Anh — Việt trên giao diện quản trị.

---

## 4. Kiến trúc kỹ thuật hệ thống (High-Level System Architecture)

Hệ thống triển khai theo mô hình decoupled monolith, trong đó Next.js 16 (Frontend) và NestJS 11 (Backend) hoạt động như hai ứng dụng độc lập với hợp đồng giao tiếp chuẩn hóa:

```mermaid
flowchart TD
    Client["Trình duyệt Web / Máy tính bảng Kiosk"] -->|HTTPS / Port 443| Nginx["Nginx Reverse Proxy"]
    
    subgraph FrontendApp["Frontend Application (Next.js 16)"]
        Nginx -->|/ (Page Routes)| NextApp["Next.js App Router (React 19)"]
        NextApp --> PublicPages["Đặt lịch trực tuyến (/book)"]
        NextApp --> KioskPWA["Máy Kiosk tự phục vụ (/checkin)"]
        NextApp --> AdminPortal["Cổng quản trị salon (/admin)"]
    end

    subgraph BackendApp["Backend Application (NestJS 11)"]
        Nginx -->|/api/*| NestCore["NestJS Core API Engine"]
        NextApp -->|SSR / Client API Calls| NestCore
        NestCore --> CsrfGuard["CSRF & Origin Guard"]
        CsrfGuard --> AuthGuard["Session & Roles Guard"]
        AuthGuard --> AppModules["Domain Modules (Appointments, Kiosk, Customers, Settings)"]
    end

    subgraph DatabaseLayer["Cơ sở dữ liệu (PostgreSQL 16)"]
        AppModules -->|Prisma ORM 6| Postgres[("PostgreSQL Database (Localhost / 5432)")]
        Postgres --> RowLock["Khóa dòng bi quan (SELECT ... FOR UPDATE)"]
        Postgres --> UniqueConstraint["Ràng buộc duy nhất (customerId + checkInBusinessDate)"]
    end
```

### Điểm nhấn kỹ thuật tiêu biểu:
1. **Khóa dòng bi quan chống xung đột đặt lịch (Pessimistic Row Locking):**
   ```typescript
   // backend/src/appointments/appointments.service.ts
   await tx.$executeRawUnsafe(
     'SELECT id FROM "BusinessSettings" WHERE "isSingleton" = true FOR UPDATE',
   );
   ```
   Giao dịch khóa dòng cấu hình đơn điểm trong suốt thời gian tổng hợp sức chứa, loại trừ hoàn toàn race condition khi hàng chục khách cùng bấm đặt lịch vào một khung giờ.
2. **Kiểm tra điểm danh theo ngày kinh doanh địa phương (Business Date Enforcement):**
   Ràng buộc duy nhất `@@unique([customerId, checkInBusinessDate])` trong PostgreSQL đảm bảo khách không bị tính trùng lặp lượt check-in trong cùng một ngày hoạt động salon (tính theo múi giờ địa phương của salon thay vì UTC).
3. **Tiêu thụ mã thiết lập Kiosk nguyên tử (Atomic Single-Use Consumption):**
   Cơ chế cập nhật có điều kiện (`updateMany` với `usedAt: null, expiresAt: { gt: now }` và xác thực `count === 1`) bên trong database transaction bảo đảm chính xác một thiết bị Kiosk duy nhất có thể liên kết thành công kể cả khi có nhiều yêu cầu gửi đồng thời.

---

## 5. Danh mục công nghệ & Phiên bản cố định (Pinned Dependencies)

Mọi thư viện then chốt đều được ghim phiên bản chính xác, loại bỏ hoàn toàn các dải phiên bản trôi nổi (`^` hoặc `~`):

| Thành phần | Phiên bản cố định | Cơ chế quản lý | Mục đích sử dụng |
|---|---|---|---|
| **Node.js** | `22.21.0` | `engines.node` | Môi trường thực thi chuẩn hóa (Frontend, Backend, CI/CD) |
| **npm** | `10.9.4` | `packageManager` | Trình quản lý gói chính thức kèm lockfile |
| **Next.js** | `16.3.4` | `dependencies` | Khung ứng dụng giao diện SSR & App Router |
| **React** | `19.2.8` | `dependencies` | Thư viện thành phần giao diện người dùng |
| **Tailwind CSS** | `4.3.3` | `devDependencies` | Bộ công cụ tiện ích định dạng giao diện |
| **NestJS** | `11.0.1` | `dependencies` | Khung dịch vụ backend module hóa cấp doanh nghiệp |
| **TypeScript** | `5.7.3` / `5.9.3` | `devDependencies` | Backend (`5.7.3`) và Frontend (`5.9.3`) |
| **Prisma ORM** | `6.19.3` | `dependencies` | Trình ánh xạ dữ liệu type-safe và schema database |
| **PostgreSQL** | `16-alpine` | Docker digest | `@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685` |
| **Argon2** | `0.45.1` | `dependencies` | Thuật toán băm mật khẩu bảo mật cao (Argon2id) |

---

## 6. Cấu trúc thư mục Showcase

```text
D:/VipNailsSpa_Showcase_Workspace/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma               # Schema Prisma chuẩn mực & hệ thống chỉ mục
│   │   └── seed.example.ts             # Dữ liệu khởi tạo mẫu an toàn (Argon2id)
│   ├── scripts/
│   │   └── preflight-db.js             # Bộ tiền kiểm cơ sở dữ liệu an toàn
│   ├── src/
│   │   ├── appointments/               # Xử lý đặt lịch nhóm & khóa bi quan
│   │   ├── auth/                       # Argon2id, Google OAuth, Sessions & RBAC
│   │   ├── business-settings/          # Cài đặt giờ mở cửa & sức chứa tiệm
│   │   ├── customers/                  # Danh bạ khách hàng & lịch sử làm đẹp
│   │   ├── events/                     # Điều phối sự kiện kiosk thời gian thực
│   │   ├── kiosk/                      # Máy tính bảng check-in & tính ngày kinh doanh
│   │   ├── policies/                   # Kiểm tra toàn vẹn băm chính sách pháp lý
│   │   ├── prisma/                     # Dịch vụ kết nối cơ sở dữ liệu Prisma
│   │   ├── public/                     # API cổng thông tin công khai & kiểm tra lịch trống
│   │   └── services/                   # Quản lý danh mục & bảng giá dịch vụ
│   ├── test/
│   │   ├── helpers/                    # Trợ thủ an toàn TestDatabaseGuard
│   │   ├── booking-domain.e2e-spec.ts  # Bộ kiểm thử E2E đặt lịch
│   │   ├── concurrency.e2e-spec.ts     # Bộ kiểm thử E2E khóa bi quan & lũy đẳng
│   │   ├── roles-guard.e2e-spec.ts     # Bộ kiểm thử E2E phân quyền người dùng
│   │   ├── throttler.e2e-spec.ts       # Bộ kiểm thử E2E giới hạn tần suất yêu cầu
│   │   └── jest-e2e.json               # Cấu hình Jest E2E
│   ├── run-db-push.js                  # Tập lệnh đồng bộ schema Prisma an toàn
│   └── run-e2e.js                      # Tập lệnh thực thi E2E với cổng bảo vệ
├── frontend/
│   ├── app/
│   │   ├── (public)/book/page.tsx      # Giao diện đặt lịch 4 bước cho khách
│   │   ├── checkin/page.tsx            # Giao diện máy tính bảng Kiosk tại salon
│   │   └── admin/                      # Cổng quản trị (Login, Check-in, Khách hàng)
│   ├── components/                     # Các thành phần giao diện tái sử dụng
│   └── lib/api-client.ts               # Bộ đóng gói gọi API an toàn kiểu dữ liệu
├── infrastructure/
│   └── docker-compose.example.yml      # Cấu hình Docker PostgreSQL 16 cô lập
├── docs/
│   ├── huong-dan-su-dung-cho-nhan-su.md # Tài liệu hướng dẫn sử dụng tiếng Việt cho HR
│   ├── architecture.md                 # Tài liệu thiết kế kiến trúc kỹ thuật sâu
│   ├── security.md                     # Mô hình bảo mật, phân quyền & chống tấn công
│   ├── testing.md                      # Chiến lược kiểm thử & cơ chế TestDatabaseGuard
│   └── migration-examples/             # Bản sao SQL migration mẫu của hệ thống
└── .env.example                        # Mẫu biến môi trường an toàn của Showcase
```

---

## 7. Hướng dẫn chạy thử nghiệm cục bộ (Developer Quickstart)

### Điều kiện tiên quyết
- Node.js `22.21.0` và npm `10.9.4`
- Docker Desktop hoặc Docker Engine cục bộ

---

### Khởi chạy nhanh ứng dụng (Xem giao diện trong 2 phút)

#### Bước 1: Khởi động cơ sở dữ liệu PostgreSQL 16 cô lập
```bash
docker compose -f infrastructure/docker-compose.example.yml up -d
```

#### Bước 2: Thiết lập file môi trường mẫu
- **Trên Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  Copy-Item .env.example backend\.env
  ```
- **Trên macOS / Linux (Bash):**
  ```bash
  cp .env.example .env && cp .env.example backend/.env
  ```

#### Bước 3: Đồng bộ cấu trúc bảng & Nạp dữ liệu mẫu
```bash
cd backend
npm run db:push
```

Nạp dữ liệu mẫu gồm giờ hoạt động, danh mục dịch vụ và tài khoản quản trị thử nghiệm:
- **Trên Windows (PowerShell):**
  ```powershell
  $env:DEMO_ADMIN_PASSWORD="Password123!"
  npx ts-node prisma/seed.example.ts
  ```
- **Trên macOS / Linux (Bash):**
  ```bash
  DEMO_ADMIN_PASSWORD="Password123!" npx ts-node prisma/seed.example.ts
  ```
*(Hệ thống sẽ tạo sẵn bảng giá dịch vụ mẫu và tài khoản quản trị: Email `admin@example.com` / Mật khẩu `Password123!`)*

#### Bước 4: Khởi chạy máy chủ Backend & Frontend
Mở 2 cửa sổ terminal riêng biệt:
- **Terminal 1 — Backend API (Cổng 3001):**
  ```bash
  cd backend
  npm run start:dev
  ```
- **Terminal 2 — Frontend Web (Cổng 3000):**
  ```bash
  cd frontend
  npm run dev
  ```

#### Bước 5: Trải nghiệm trên trình duyệt
Truy cập các địa chỉ sau:
- 💅 **Cổng đặt lịch khách hàng:** [http://localhost:3000/book](http://localhost:3000/book) — Thử đặt lịch nhóm, chọn dịch vụ và chọn ngày giờ.
- 📱 **Máy tính bảng Kiosk điểm danh:** [http://localhost:3000/checkin](http://localhost:3000/checkin) — Nhập số điện thoại để điểm danh hoặc lấy số vãng lai.
- 🔐 **Cổng quản trị salon:** [http://localhost:3000/admin/login](http://localhost:3000/admin/login) — Bấm vào dòng liên kết ***"Go to Emergency Password Access"*** bên dưới nút Google, đăng nhập bằng Email: `admin@example.com` / Mật khẩu: `Password123!`.
- 📖 **Tài liệu API Swagger tương tác:** [http://localhost:3001/api/docs](http://localhost:3001/api/docs).

---

### Chạy các bộ kiểm thử tự động (Testing — Tùy chọn)

Nếu bạn muốn thẩm định chất lượng mã nguồn và tính toàn vẹn:
```bash
# 1. Chạy kiểm thử đơn vị Backend (Argon2, Kiosk CSPRNG, Single-Use, Logic nghiệp vụ)
cd backend
npm test

# 2. Chạy kiểm thử tích hợp E2E (Khóa đồng thời, kiểm tra sức chứa, phân quyền RBAC)
# Yêu cầu container PostgreSQL đang chạy
npm run test:e2e

# 3. Chạy kiểm thử Frontend
cd ../frontend
npm test
```

---

## 8. Tài liệu kỹ thuật chuyên sâu (Technical References)

Các tài liệu kỹ thuật chuyên sâu (bằng tiếng Anh kỹ thuật) phục vụ việc thẩm định kiến trúc và bảo mật:
- [docs/huong-dan-su-dung-cho-nhan-su.md](docs/huong-dan-su-dung-cho-nhan-su.md): Tài liệu hướng dẫn sử dụng tiếng Việt dành cho HR và quản lý salon.
- [docs/architecture.md](docs/architecture.md): Phân tích chi tiết kiến trúc monorepo, sơ đồ luồng dữ liệu và thiết kế xử lý đồng thời.
- [docs/security.md](docs/security.md): Mô hình mối đe dọa, vòng đời phiên làm việc, chống CSRF và bảo vệ tài khoản.
- [docs/testing.md](docs/testing.md): Cơ chế cổng bảo vệ cơ sở dữ liệu `TestDatabaseGuard` và kiểm thử tải đồng thời.
- [docs/migration-examples/](docs/migration-examples/): Các tập lệnh DDL PostgreSQL mẫu minh họa khóa bảng và ràng buộc chỉ mục.

---

## 9. Lưu ý về phiên bản Showcase & Giới hạn dự án

- **Bản tuyển chọn từ dự án thực tế (Curated Portfolio Showcase):** Đây là phiên bản Showcase được trích xuất và tinh chỉnh từ dự án thực tế VIP NAILS & SPA (kho lưu trữ Private), không phải bản sao toàn bộ source code sản xuất. Dự án phục vụ mục đích thẩm định năng lực kỹ thuật full-stack TypeScript, kiến trúc xử lý đồng thời và kiểm thử an toàn.
- **Mục đích trưng bày & Kiểm thử:** Mã nguồn được tổ chức phục vụ mục đích kiểm thử cục bộ và tham khảo kiến trúc. Một số công cụ bổ trợ (như chốt chặn `TestDatabaseGuard` và runner kiểm thử an toàn) đã được tích hợp để bảo vệ tuyệt đối môi trường chạy thử.
- **Các phân hệ nội bộ được lược bỏ:** Để tối ưu hóa tài nguyên và loại trừ các ràng buộc vào hạ tầng vận hành máy chủ thật, một số phân hệ nội bộ (quản trị tài khoản admin `admin-users`, giám sát máy chủ `monitoring`, lưu trữ media `media`, kịch bản sao lưu tự động và pipeline CI/CD production) không được đưa vào bản phân phối Showcase này.
- **Không dùng cho triển khai Production:** Bản Showcase được cấu hình để chạy thử nghiệm độc lập trên máy lập trình viên hoặc môi trường đánh giá cục bộ; không sử dụng trực tiếp bản Showcase như một hệ thống triển khai production hoàn chỉnh ngoài đời thực.
- **Giới hạn Rate Limiting trên Kiosk Enrollment:** Trong snapshot kỹ thuật hiện tại, endpoint `/api/kiosk/enroll` được bảo vệ bằng thuật toán băm mật khẩu Argon2id và cơ chế cập nhật đơn lần nguyên tử (`updateMany` có điều kiện), nhưng chưa được cấu hình rate limiting riêng.
- **Dữ liệu mẫu và chính sách vận hành:** Toàn bộ bảng giá, thông tin khách hàng và điều khoản pháp lý trong môi trường này là dữ liệu giả lập (synthetic fixtures). Mọi chính sách vận hành salon ngoài đời thực (chính sách hủy hẹn, phí trễ ca, quy trình thanh toán thực tế) do Chủ salon trực tiếp quyết định và ban hành, không suy diễn từ mã nguồn demo.
- **Không tích hợp cổng thanh toán trực tuyến:** Hệ thống Showcase tập trung giải quyết bài toán đặt lịch hẹn, điều phối hàng đợi và tự điểm danh Kiosk; không tích hợp cổng thanh toán thẻ trực tuyến. Chỉ số "Tổng chi tiêu" (`totalSpend`) trên hồ sơ khách hàng là tổng giá trị dịch vụ ghi nhận từ các lịch hẹn đã điểm danh hoặc hoàn thành (`CHECKED_IN` / `COMPLETED`), không phải dòng tiền thực thu hay chứng từ kế toán.
- **Quyền sở hữu trí tuệ:** Bản quyền mã nguồn thuộc về chủ sở hữu dự án. Kho lưu trữ không đi kèm giấy phép mã nguồn mở (UNLICENSED).
