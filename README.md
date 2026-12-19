# VIP Nails & Spa — Nền tảng đặt lịch & vận hành salon

Bản showcase của hệ thống salon thực tế (phục vụ đánh giá portfolio & tuyển dụng).

- **Bản demo trực tuyến (Vercel):** https://vip-nails-spa-show-case-ywi6.vercel.app/
- **Kiến trúc triển khai demo:** Frontend trên **Vercel** · Backend trên **Render** · PostgreSQL trên **Neon**

Monorepo gồm backend **NestJS + Prisma/PostgreSQL** và frontend **Next.js App Router**,
bao phủ trọn quy trình: website → đặt lịch → check-in tại quầy → quản lý hàng đợi →
dashboard vận hành & thông báo realtime.

## Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, UIArc |
| Backend | NestJS 11, Prisma 6, PostgreSQL 16, Sharp |
| Thông báo | SSE, Web Push (VAPID), Nodemailer (tuỳ chọn) |
| Kiểm thử | Jest, Supertest, Node test runner, Playwright |

## Tính năng chính

- **Website & đặt lịch:** trang chủ, dịch vụ, gallery, đánh giá, liên hệ, pháp lý;
  widget liên hệ nổi (Messenger & điện thoại); đặt lịch nhiều bước, chọn ngày/giờ, xác nhận idempotent.
- **Giao diện UIArc & Admin Dark Mode:** hệ thống component đồng bộ theo **UIArc**, hỗ trợ chuyển đổi
  giao diện Sáng/Tối (`ThemeSwitch`) riêng cho khu vực Admin.
- **Business Overview (`7d / 30d / 90d`):** 4 thẻ KPI (`Revenue`, `Appointments`, `Completed`, `Completion rate`)
  so sánh với kỳ trước, biểu đồ doanh thu theo ngày (`Daily revenue`), biểu đồ tròn danh mục dịch vụ
  (`Service categories`), và tách chi tiết thời lượng dịch vụ / thời gian buffer.
- **Booking an toàn:** khóa dòng + transaction, chống trùng lịch và double-submit.
- **Kiosk check-in:** nhập số điện thoại, cấp số thứ tự, đồng bộ realtime cho lễ tân.
- **Admin & Media:** lịch hẹn (kèm modal chi tiết), khách hàng, dịch vụ/bảng giá, giờ mở cửa,
  thiết bị Kiosk, thư viện media (tự động smart-crop ảnh Hero tỉ lệ `16:5` bằng `sharp` kèm trình cắt ảnh),
  tài khoản admin, giám sát hệ thống.
- **Thông báo:** hộp thư, chuông unread, Web Push, outbox worker, retry, retention.
- **Bảo mật:** Argon2id, session token hash, CSRF, phân quyền, rate limit, kiểm tra
  SHA-256 cho tài liệu pháp lý.

## Lưu ý khi trải nghiệm bản Demo (dành cho HR & Reviewer)

- **Cách tính số liệu trang Business Overview (`/admin`):**
  Trang này là **báo cáo theo kỳ lịch sử** (`7 / 30 / 90 ngày`), lọc theo ngày hẹn (`startAt`)
  từ `00:00:00` của `(số ngày - 1)` ngày trước đến **`23:59:59` của ngày HÔM NAY theo múi giờ salon**
  cấu hình trong **Business Settings**.
  - Vì vậy, lịch hẹn mới đặt cho **ngày mai hoặc ngày trong tương lai** sẽ hiển thị ngay ở
    `/admin/appointments` nhưng **chưa được cộng vào Business Overview** (kể cả khi bấm `Completed` sớm)
    cho đến đúng ngày phục vụ. Để kiểm tra chỉ số tăng ngay khi trải nghiệm demo, hãy tạo lịch hẹn cho
    **hôm nay** theo múi giờ salon đang cấu hình.
  - **Trạng thái được tính:** `Appointments` đếm **mọi trạng thái** trong kỳ; `Revenue`, `Daily revenue`
    và `Service categories` cộng **mọi trạng thái trừ `CANCELLED` và `NO_SHOW`** (không bắt buộc `COMPLETED`);
    riêng `Completed` và `Completion rate` chỉ tính lịch ở trạng thái **`COMPLETED`**.
  - Nếu mở song song nhiều tab và tạo lịch hẹn mới từ giao diện Admin, hãy bấm nút **Refresh** trên trang
    Business Overview để tải lại số liệu mới nhất.

## Cấu trúc

```text
backend/     API NestJS, Prisma schema + migrations, seed demo, E2E
frontend/    Next.js (public, admin, kiosk), components, lib, service worker
docs/        Kiến trúc, bảo mật, kiểm thử, hướng dẫn vận hành
infrastructure/  Docker Compose cho PostgreSQL test
.env.example    Mẫu cấu hình demo an toàn
```

## Yêu cầu

- Node.js **22.21.0**, npm **10.9.4**
- PostgreSQL **16** (Docker hoặc cài sẵn)
- Tuỳ chọn: VAPID key cho Web Push, SMTP cho email cảnh báo

## Chạy nhanh

```bash
# 1. Khởi động database demo
docker compose --project-name vipnails-showcase -f infrastructure/docker-compose.example.yml up -d postgres

# 2. Tạo file môi trường
cp .env.example .env
cp backend/.env.example backend/.env

# 3. Backend
cd backend
npm ci
npx prisma generate
npm run db:push
DEMO_ADMIN_PASSWORD='Password123!' npm run seed
npm run start:dev        # http://localhost:3001 — Swagger: /api/docs

# 4. Frontend (terminal khác)
cd ../frontend
npm ci
npm run dev              # http://localhost:3000
```

PowerShell:

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
$env:DEMO_ADMIN_PASSWORD = 'Password123!'; npm run seed
```

### Tài khoản demo

| Mục | Giá trị |
|---|---|
| Đăng nhập admin | `http://localhost:3000/admin/login` |
| Email | `admin@example.com` |
| Mật khẩu | `DEMO_ADMIN_PASSWORD` (ví dụ trên: `Password123!`) |
| Kiosk | `http://localhost:3000/checkin` |

Tài khoản admin chỉ được tạo khi đặt `DEMO_ADMIN_PASSWORD`.

## Biến môi trường quan trọng

| Biến | Ý nghĩa | Mặc định demo |
|---|---|---|
| `DATABASE_URL` | Kết nối PostgreSQL | `postgresql://postgres:postgres@localhost:5432/vipnails_test` |
| `PORT` | Cổng backend | `3001` |
| `APP_ORIGIN` | Origin frontend (CSRF) | `http://localhost:3000` |
| `API_URL` | Frontend gọi backend | `http://localhost:3001` |
| `SALON_TIMEZONE` | Múi giờ salon | `America/New_York` |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Web Push | để trống → chỉ dùng in-app |
| `SMTP_HOST` | Email cảnh báo | để trống → tắt |
| `INTERNAL_SYSTEM_EVENT_TOKEN` | Token system event | thay bằng chuỗi ngẫu nhiên ≥ 16 ký tự |

Tạo VAPID key: `npx web-push generate-vapid-keys`

## Kiểm thử

```bash
# Backend
cd backend
npx tsc --noEmit && npm run build
npm test                 # unit tests
npm run test:e2e         # cần PostgreSQL vipnails_test đang chạy

# Frontend
cd frontend
npx tsc --noEmit && npm run build
npm test
npm run test:e2e
```

`run-db-push.js` và `run-e2e.js` chỉ chấp nhận host loopback và database tên chính xác
`vipnails_test`; không tự chạy migration và không nhận flag Prisma tuỳ ý.


## Tài liệu

- [`docs/architecture.md`](docs/architecture.md) — kiến trúc & luồng chính
- [`docs/security.md`](docs/security.md) — bảo mật, xác thực, CSRF
- [`docs/testing.md`](docs/testing.md) — chiến lược và danh mục kiểm thử
- [`docs/huong-dan-su-dung-cho-nhan-su.md`](docs/huong-dan-su-dung-cho-nhan-su.md) — hướng dẫn vận hành

---

Dùng cho mục đích portfolio/đánh giá. Tên thương hiệu và nhận diện hình ảnh thuộc về chủ sở hữu.

## Giao diện hệ thống

Appointment page ![Booking](docs/images/booking-ui.png) Check in page ![Kiosk](docs/images/kiosk-checkin.png) Notification admin page ![Admin](docs/images/notifications-admin.png) Dashboard page ![Admin](docs/images/dashboard-admin.png) Appointment admin page ![Admin](docs/images/appointments-admin.png) Home page ![Home](docs/images/Home.png)
