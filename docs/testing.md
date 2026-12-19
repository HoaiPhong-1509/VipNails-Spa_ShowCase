# VIP NAILS & SPA — Chiến lược & Kiến trúc Kiểm thử Tự động

> **Tài liệu tham khảo kỹ thuật (Bản Tiếng Việt dành cho HR / Tech Lead)**  
> Tổng hợp cấu trúc các bộ kiểm thử tự động, kiểm thử chịu tải đồng thời (concurrency), cơ chế cô lập DB kiểm thử fail-closed và hướng dẫn chạy test.

---

## 1. Triết lý & Kiến trúc Kiểm thử

Với một hệ thống đặt lịch có khả năng nhận nhiều request đồng thời, kiểm thử không chỉ dừng ở unit test đơn lẻ mà chia làm 2 tầng rõ ràng:
1. **Unit Test cô lập:** Kiểm chứng thuật toán xử lý ngày/múi giờ, chuẩn hóa số điện thoại NANP, nghiệp vụ service, guard xác thực, DTO validation và các bất biến giao diện/SEO mà không cần hạ tầng ngoài.
2. **End-to-End (E2E) & Concurrency Test:** Kiểm chứng toàn bộ module graph NestJS, Prisma transaction, khóa dòng (`SELECT ... FOR UPDATE`), unique idempotency key và cookie/CSRF trên container PostgreSQL test riêng biệt.

```mermaid
flowchart TD
    subgraph TestSuites["Các bộ kiểm thử tự động"]
        UnitBackend["Backend Unit & Integration Tests\n(64 file spec Jest)"]
        UnitFrontend["Frontend Unit & Contract Tests\n(21 file *.test.mjs)"]
        E2EBackend["Backend E2E Suites\n(7 file e2e-spec)"]
    end

    subgraph GuardsAndLaunchers["Vành đai thực thi Fail-Closed"]
        JestLauncher["backend/run-e2e.js\n(Preflight Guard)"]
        DBGuard["test-database-guard.ts\n(Hook beforeAll)"]
        PushLauncher["backend/run-db-push.js\n(Schema Push Launcher)"]
    end

    subgraph IsolatedEnvironment["Hạ tầng Test cô lập"]
        LocalDB[("PostgreSQL 16 (127.0.0.1:5432)\nDatabase: vipnails_test")]
    end

    E2EBackend --> JestLauncher
    JestLauncher -->|Đạt preflight| DBGuard
    DBGuard --> LocalDB
    PushLauncher --> LocalDB
```

---

## 2. Danh mục các bộ kiểm thử

### A. Backend Unit & Integration Tests (`backend/src/**/*.spec.ts` — 64 suite)
| Nhóm / File test | Đối tượng kiểm thử | Kịch bản chính được xác minh |
|---|---|---|
| `utils/phone.util.spec.ts` | `normalizePhone()` | Chuẩn hóa SĐT 10/11 số, ký tự dấu gạch/ngoặc, số mẫu dự phòng NANP và xử lý giá trị lỗi. |
| `utils/date.util.spec.ts` | Tiện ích ngày & múi giờ | Chuyển đổi múi giờ, format business date, chuyển giờ mùa hè (DST) theo `America/New_York`. |
| `utils/test-database-guard.spec.ts` | `TestDatabaseGuard` | Chặn host từ xa, sai tên DB, ẩn mật khẩu trong log lỗi và kiểm tra cổng. |
| `auth/auth.service.spec.ts` | `AuthService` | Xác minh Argon2id, cấp session token, băm SHA-256 và khóa tài khoản lũy tiến khi nhập sai. |
| `auth/google-auth.service.spec.ts` | `GoogleAuthService` | Xác thực state token, TTL, ID token và ánh xạ Google Subject ID (`sub`) sang vai trò. |
| `common/guards/csrf.guard.spec.ts` | `CsrfGuard` | Bỏ qua phương thức an toàn (`GET`, `HEAD`), đối chiếu `Origin`/`Referer` với `APP_ORIGIN`. |
| `appointments/appointments.service.spec.ts` | `AppointmentsService` | Đặt lịch đơn/đa khách, giới hạn sức chứa, thống kê dashboard theo `7d / 30d / 90d`, enrich tên dịch vụ kèm category/variant và tách `serviceDuration` / `bufferMinutes`. |
| `kiosk/kiosk.service.spec.ts` | `KioskService` | Check-in walk-in, chống tạo ticket trùng trong cùng ngày kinh doanh, phát sự kiện realtime. |
| `admin-users/admin-users.service.spec.ts` | `AdminUsersService` | Bảo vệ tài khoản root, phân quyền đổi vai trò, thu hồi session khi vô hiệu hóa. |
| `notifications/**/*.spec.ts` | Miền Thông báo | Outbox lease/retry, fan-out người nhận, Web Push, cảnh báo SMTP, retention, SSE, enrich chi tiết lịch hẹn. |
| `media/media.service.spec.ts` | `MediaService` | Kiểm duyệt upload, smart-crop Hero `16:5` bằng `sharp`, advisory lock kích hoạt Hero/About, unhide về Gallery, xoay vòng 3 slot trang chủ. |
| `monitoring/monitoring.service.spec.ts` | `MonitoringService` | Tổng hợp health check, trạng thái sao lưu, thông số worker và tiếp nhận system event. |
| `policies/policies.spec.ts`, `consent-evidence.spec.ts` | Kho chính sách | Kiểm tra toàn vẹn SHA-256 tài liệu pháp lý và chuỗi bằng chứng đồng ý. |
| `operational-events/**/*.spec.ts` | Sự kiện realtime | Đăng ký kết nối SSE, tuần tự hóa sự kiện và phát sóng tới Admin. |

### B. Backend E2E Tests (`backend/test/*.e2e-spec.ts` — 7 suite)
| File test | Nhóm kiểm thử | Kịch bản chính |
|---|---|---|
| `concurrency.e2e-spec.ts` | Đồng thời & Idempotency | Bắn nhiều request đặt lịch song song qua `Promise.all` cùng khung giờ; xác nhận đúng số lượng trong sức chứa nhận `201`, phần dư nhận `409`; replay idempotency không tạo bản ghi trùng. |
| `booking-domain.e2e-spec.ts` | Nghiệp vụ đặt lịch | Đa khách, cộng dồn thời lượng, upsert khách hàng theo SĐT, ảnh chụp dịch vụ bất biến. |
| `roles-guard.e2e-spec.ts` | Phân quyền RBAC | `401` khi chưa đăng nhập, `200` cho `SUPER_ADMIN`/`ADMIN`, `403` cho `MANAGER` ở endpoint nhạy cảm. |
| `throttler.e2e-spec.ts` | Rate limiting | Gửi request đăng nhập liên tiếp vượt ngưỡng sẽ nhận `429 Too Many Requests`. |
| `admin-users.e2e-spec.ts` | Vòng đời admin | Tạo/sửa/xóa chỉ cho `SUPER_ADMIN`, bất biến bảo vệ tài khoản root. |
| `media-concurrency.e2e-spec.ts` | Lưu trữ media | Upload đồng thời, chống trùng tên file, dọn file khi lỗi. |
| `final-service-audit.e2e-spec.ts` | Kiểm toán liên module | Kiểm tra tính nhất quán giữa booking, check-in và cài đặt salon. |

### C. Frontend Unit & Contract Tests (`frontend/test/*.test.mjs` — 21 suite)
| Nhóm / File test | Nhóm kiểm thử | Nội dung được xác minh |
|---|---|---|
| `admin-navigation.test.mjs` | Điều hướng Admin | Kiểm tra menu desktop/mobile trỏ đúng route App Router hợp lệ và phân quyền vai trò. |
| `customers-page.test.mjs` | Quản lý khách hàng | Tìm kiếm, phân trang, bảng danh sách và route chi tiết khách hàng. |
| `notifications.test.mjs`, `notification-monitoring.test.mjs` | Giao diện Thông báo | Chuông unread, trung tâm thông báo, modal chi tiết, Web Push và monitoring. |
| `monitoring-page.test.mjs`, `operational-realtime.test.mjs` | Giám sát & realtime | Widget sức khỏe hệ thống, kết nối SSE, giới hạn toast và thứ tự lồng Provider. |
| `design-tokens.test.mjs`, `uiarc-integration.test.mjs` | Design system & UIArc | Nguồn sự thật duy nhất của design token, tương phản màu, cô lập vendor UIArc, chỉ import qua adapter, `ThemeSwitch` và dark mode cô lập riêng cho Admin. |
| `booking-contact-widget.test.mjs` | Widget liên hệ nổi | Chuẩn hóa `tel:`, fallback SĐT an toàn, link Messenger, hỗ trợ `prefers-reduced-motion`, chỉ gắn ở public layout. |
| `seo-canonical.test.mjs` | SEO & Canonical | Xác thực `SITE_ORIGIN`, canonical tương đối trên mọi route public, kiểm tra HTML/sitemap/robots sau khi build. |
| `terms-and-policies.test.mjs`, `privacy-page.test.mjs`, `consent-ui.test.mjs`, `kiosk-policy-modal.test.mjs`, `canonical-equivalence.test.mjs` | Pháp lý & Đồng ý | Phiên bản chính sách, checkbox đồng ý bắt buộc và đối chiếu toàn văn bản với archive backend. |
| `e2e-lifecycle.test.mjs`, `protected-route-auth.test.mjs`, `login-pages.test.mjs`, `login-errors.test.mjs` | Xác thực & Vòng đời | Bảo vệ route, luồng đăng nhập, xử lý thông báo lỗi. |
| `accessibility.test.mjs`, `salon-timezone.test.mjs` | Trợ năng & Múi giờ | Skip link, liên kết `label`/`input`, hiển thị đúng múi giờ salon. |

---

## 3. Hàng rào bảo vệ DB kiểm thử (Fail-Closed)

`backend/test/helpers/test-database-guard.ts` và `backend/run-e2e.js` đảm bảo mọi bộ test **không bao giờ** chạy nhầm vào DB staging hoặc production:
1. Chỉ chấp nhận giao thức `postgresql:` / `postgres:`.
2. Chỉ chấp nhận host loopback: `localhost`, `127.0.0.1`, `::1`, `[::1]`.
3. Tên database phải đúng chính xác `vipnails_test`.
4. `run-db-push.js` khóa cứng schema `backend/prisma/schema.prisma` và cấm mọi flag xóa dữ liệu (`--force-reset`, `--accept-data-loss`).

---

## 4. Hướng dẫn chạy kiểm thử

### Backend Unit Tests
```bash
cd backend
npx tsc --noEmit && npm run build
npm test
```

### Backend E2E Tests (cần container PostgreSQL test)
```bash
docker compose --project-name vipnails-showcase -f infrastructure/docker-compose.example.yml up -d postgres
cd backend
npm run test:e2e
```

### Frontend Build & Unit Tests
```bash
cd frontend
npx tsc --noEmit && npm run build
npm test
```

---

## 5. Trạng thái xác minh gần nhất

> [!NOTE]
> Kết quả kiểm tra thực tế trên bản Showcase (sau đợt đồng bộ UIArc, Admin Dark Mode, Business Overview `7d / 30d / 90d` và Media `16:5` smart-crop):
> - **Backend:** `tsc --noEmit` & `nest build` đạt; Jest unit test đạt **58/64 suites (902 tests passed, 6 integration suites / 39 tests skipped do không bật DB live, 0 failed)**.
> - **Frontend:** `tsc --noEmit` & production build chế độ Vercel (`VERCEL=1`, `37/37` routes) đạt; Node test runner đạt **192/192 tests passed (0 failed, 0 skipped)** bao gồm kiểm tra rendered canonical HTML, `sitemap.xml` và `robots.txt`.
