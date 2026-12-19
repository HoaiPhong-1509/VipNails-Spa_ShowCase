# VIP NAILS & SPA — Kiến trúc Bảo mật & Kiểm soát Truy cập

> **Tài liệu tham khảo kỹ thuật (Bản Tiếng Việt dành cho HR / Tech Lead)**  
> Đặc tả toàn diện về xác thực, phân quyền, vòng đời phiên đăng nhập (session), phòng chống CSRF, cô lập cơ sở dữ liệu kiểm thử và kiểm tra toàn vẹn tài liệu.

---

## 1. Mô hình mối đe dọa & Ranh giới bảo mật

Hệ thống xử lý thông tin lịch hẹn, liên hệ khách hàng, hàng đợi check-in tại quầy và quyền quản trị salon. Các rủi ro cốt lõi và cơ chế phòng vệ gồm:

| Mối đe dọa | Cơ chế giảm thiểu | Thành phần triển khai |
|---|---|---|
| **Trùng lịch & race condition sức chứa** | Khóa dòng bi quan trên bản ghi cài đặt duy nhất trong transaction tuần tự hóa. | `AppointmentsService.createAppointment` |
| **Gửi trùng form / retry mạng** | Idempotency key dạng UUID từ client + băm SHA-256 payload chuẩn hóa. | `PoliciesService.computePayloadHash` |
| **Dò mật khẩu / brute force** | Giới hạn tốc độ (rate limit) trên endpoint đăng nhập + khóa tài khoản lũy tiến. | `@nestjs/throttler`, `AdminUser.lockedUntil` |
| **Chiếm đoạt session / replay token** | Session token ngẫu nhiên 32 byte; chỉ lưu mã băm SHA-256 trong cơ sở dữ liệu. | `AuthService.issueSession` |
| **Giả mạo request liên trang (CSRF)** | Cookie `HttpOnly`, `SameSite=Lax`; kiểm tra nghiêm ngặt `Origin` và `Referer` trên các request thay đổi dữ liệu. | `CsrfGuard` |
| **Replay OAuth / giả mạo state** | State token CSPRNG 32 byte trong cookie cuốn chiếu có TTL và tiêu thụ một lần (single-use). | `GoogleAuthService.generateAuthUrl` |
| **Ghi đè nhầm database thật khi chạy test** | Hàng rào bảo vệ đa lớp fail-closed chặn bộ test trỏ vào DB không phải DB test. | `TestDatabaseGuard`, `run-e2e.js`, `preflight-db.js` |
| **Chỉnh sửa trái phép tài liệu pháp lý** | Băm SHA-256 toàn bộ file lưu trữ pháp lý lúc khởi động và đối chiếu hằng số biên dịch. | `PoliciesService.verifyArchiveIntegrity` |

---

## 2. Xác thực & Mật mã phiên đăng nhập (Session)

Nền tảng tách biệt chặt chẽ khu vực quản trị và khách hàng (khách đặt lịch không cần tạo tài khoản hay lưu mật khẩu; khi đến tiệm chỉ xác nhận bằng số điện thoại tại Kiosk).

```mermaid
flowchart LR
    subgraph ClientSession["Trình duyệt Client"]
        Cookie["HttpOnly Cookie\n(vip_admin_session=32-byte-hex)"]
    end

    subgraph AuthPipeline["Luồng xác thực NestJS"]
        Guard["AdminAuthGuard"]
        HashEngine["crypto.createHash('sha256')"]
    end

    subgraph Database["PostgreSQL Database"]
        SessionTable[("Bảng Session\n(tokenHash=SHA256, expiresAt)")]
        AdminTable[("Bảng AdminUser\n(passwordHash=Argon2id, role)")]
    end

    Cookie -->|Request gửi lên| Guard
    Guard --> HashEngine
    HashEngine -->|Tra cứu tokenHash| SessionTable
    SessionTable -->|adminUserId| AdminTable
```

### A. Băm mật khẩu bằng Argon2id
Tài khoản quản trị cục bộ sử dụng **Argon2id**, thuật toán chiến thắng Password Hashing Competition (PHC), chống tốt tấn công brute-force offline bằng GPU/ASIC:
```typescript
// backend/src/auth/auth.service.ts
const isPasswordValid = await argon2.verify(adminUser.passwordHash, loginDto.password);
```

### B. Vòng đời & Lưu trữ Session Token
1. **Sinh token:** Khi admin đăng nhập thành công, server sinh 32 byte entropy ngẫu nhiên an toàn:
   ```typescript
   const sessionToken = crypto.randomBytes(32).toString('hex');
   ```
2. **Băm một chiều:** Token gốc chỉ được gửi về trình duyệt trong cookie `HttpOnly`, `SameSite=Lax`, `Secure` (môi trường production) có tên `vip_admin_session`.
3. **Lưu trữ DB:** Database **chỉ** lưu mã băm SHA-256 (`tokenHash`). Kể cả khi bản dump DB bị lộ, kẻ tấn công không thể khôi phục hoặc tái sử dụng session token gốc.
4. **Thời hạn (TTL):** Phiên đăng nhập hết hạn sau 7 ngày (có thể cấu hình) và được dọn dẹp tự động.

---

## 3. Bảo vệ State cho Google OAuth 2.0

Tính năng đăng nhập Google SSO phòng chống CSRF và tấn công phát lại bằng cơ chế theo dõi `state` có entropy cao:
1. **Sinh state:**
   ```typescript
   // backend/src/auth/google-auth.service.ts
   // Sinh state CSPRNG 32-byte và thêm vào danh sách cuốn chiếu (tối đa 5) trong cookie base64
   const state = crypto.randomBytes(32).toString('hex');
   stateList.push({ state, createdAt: now });
   const stateCookieValue = Buffer.from(JSON.stringify(stateList)).toString('base64');
   ```
2. **Xác minh callback:** Khi Google redirect về, `validateAndConsumeState()` kiểm tra `!this.consumedStates.has(incomingState)`, xác thực TTL (`< 10 phút`), so sánh hằng thời gian bằng `crypto.timingSafeEqual`, ghi nhận token đã tiêu thụ để chống replay, rồi xóa khỏi cookie.
3. **Bắt buộc email đã xác thực:** Server xác minh payload ID token từ Google và yêu cầu `email_verified: true` trước khi cấp phiên đăng nhập.

---

## 4. Phòng chống CSRF & Xác thực Origin

`CsrfGuard` được đăng ký làm guard toàn cục qua `APP_GUARD`:
- **Phương thức an toàn:** `GET`, `HEAD` và `OPTIONS` đi qua không cần kiểm tra Origin (đảm bảo các phương thức này không thay đổi trạng thái hệ thống).
- **Phương thức thay đổi trạng thái (`POST`, `PUT`, `PATCH`, `DELETE`):**
  1. Kiểm tra header `Origin`; nếu không có thì fallback sang `Referer`.
  2. Parse header bằng WHATWG `URL`.
  3. Đối chiếu `protocol://host[:port]` phải khớp chính xác với `process.env.APP_ORIGIN`.
  4. Nếu header bị giả mạo, sai lệch hoặc không parse được, request bị chặn ngay với mã `403 Forbidden`.

---

## 5. Phân quyền theo vai trò (RBAC)

Quyền truy cập quản trị được kiểm soát bằng decorator `@Roles()` và `RolesGuard`:
```typescript
export enum Role {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
}
```
- **`SUPER_ADMIN`:** Toàn quyền hệ thống gồm cài đặt salon, giờ mở cửa, sức chứa, quản lý tài khoản admin và giám sát hệ thống.
- **`ADMIN`:** Điều hành vận hành hàng ngày, quản lý danh bạ khách hàng, hàng đợi walk-in, chỉnh sửa lịch hẹn, cấu hình salon và Kiosk.
- **`MANAGER`:** Hỗ trợ theo dõi hàng đợi và nghiệp vụ lễ tân; bị chặn khi thay đổi cài đặt salon hoặc quản lý tài khoản admin / giám sát hệ thống.

---

## 6. An toàn cơ sở dữ liệu & Cô lập kiểm thử 3 lớp (Fail-Closed)

Để loại bỏ rủi ro chạy test hoặc script DDL làm hỏng dữ liệu thật, dự án áp dụng 3 lớp bảo vệ đóng chặt (fail-closed):

```mermaid
flowchart TD
    RunCmd["Lập trình viên chạy: npm run test:e2e"] --> Launcher["Lớp 1: backend/run-e2e.js Preflight"]
    
    subgraph PreflightChecks["Kiểm tra trước khi khởi chạy"]
        Launcher --> Check1["1. Giao thức: phải là postgresql: hoặc postgres:"]
        Check1 --> Check2["2. Host: chỉ cho phép localhost, 127.0.0.1, ::1"]
        Check2 --> Check3["3. Tên DB: phải đúng chính xác 'vipnails_test'"]
        Check3 --> Check4["4. Đồng bộ process.env.DATABASE_URL = rawUrl"]
    end

    Check4 -->|Đạt toàn bộ| JestSpawn["Khởi chạy tiến trình Jest"]
    Check1 -.->|Bất kỳ lỗi nào| Abort1["Thoát ngay exit(1) - KHÔNG chạy Jest"]
    Check2 -.->|Bất kỳ lỗi nào| Abort1
    Check3 -.->|Bất kỳ lỗi nào| Abort1

    subgraph JestExecution["Lớp 2: Khi chạy Jest"]
        JestSpawn --> TestHook["Hook beforeAll() trong *.e2e-spec.ts"]
        TestHook --> Guard2["TestDatabaseGuard.assertSafeTestDatabaseUrl()"]
        Guard2 -->|Hợp lệ| NestInit["Khởi tạo NestJS & kết nối DB test"]
        Guard2 -.->|Không hợp lệ| Abort2["Ném TestDatabaseSecurityError - DỪNG TEST"]
    end

    subgraph SchemaPush["Lớp 3: Guard đẩy schema DDL"]
        SchemaCmd["Lập trình viên chạy: npm run db:push"] --> PushLauncher["backend/run-db-push.js\n(Ranh giới thực thi bị khóa cứng)"]
        PushLauncher -->|Xác thực vipnails_test trên localhost| PushExec["Chạy Prisma CLI với schema cố định\n(từ chối mọi flag tuỳ ý từ người dùng)"]
    end
```

### Các nguyên tắc bất biến của `TestDatabaseGuard`:
1. **Chỉ cho phép loopback:** Từ chối mọi hostname từ xa, IP công khai hoặc domain cloud (AWS RDS, Supabase, Neon...).
2. **Allowlist chính xác tên DB:** Ở chế độ Showcase, test chỉ được phép chạy trên `vipnails_test`.
3. **Kiểm tra kép & ẩn thông tin nhạy cảm:** Thông báo lỗi luôn che thông tin đăng nhập qua `sanitizeUrl()`, không bao giờ in mật khẩu DB ra log.

---

## 7. Kiểm tra toàn vẹn tài liệu pháp lý bằng SHA-256

`PoliciesService` tính mã băm SHA-256 cho toàn bộ file lưu trữ chính sách (`backend/src/policies/archive/*.txt`) ngay khi backend khởi động:
```typescript
// backend/src/policies/policies.service.ts
const calculatedHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
if (calculatedHash !== policy.hash) {
  throw new PolicyArchiveIntegrityError(`Hash mismatch for version '${policy.version}'`);
}
```
Nếu file chính sách trên đĩa bị chỉnh sửa trái phép hoặc hỏng dữ liệu, ứng dụng sẽ từ chối khởi động để đảm bảo tính nhất quán pháp lý.
