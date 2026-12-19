# Backend — API NestJS

Dịch vụ backend cho nền tảng showcase **VIP Nails & Spa**. Để xem hướng dẫn cài đặt đầy đủ, kiến trúc và biến môi trường, vui lòng xem [README gốc](../README.md).

## Lệnh chạy nhanh

```bash
npm ci
npx prisma generate
npm run db:push          # launcher fail-closed; chỉ cho phép local vipnails_test
npm run seed             # dữ liệu demo tuỳ chọn (cần đặt DEMO_ADMIN_PASSWORD)
npm run start:dev        # http://localhost:3001, Swagger tại /api/docs
```

| Lệnh | Mô tả |
| --- | --- |
| `npm run build` | Biên dịch bằng `nest build` |
| `npm run start:dev` | Chạy server chế độ phát triển (watch mode) |
| `npm run start:prod` | Chạy bản build đã biên dịch (`dist/main`) |
| `npm test` | Chạy unit test Jest |
| `npm run test:e2e` | Chạy E2E test trên DB cô lập `vipnails_test` |
| `npm run db:push` | Đẩy Prisma schema đã xác thực (chỉ loopback + `vipnails_test`) |
| `npm run db:migrate:deploy` | Áp dụng các bản Prisma migration đã commit |
| `npm run seed` | Tạo dữ liệu mẫu giả lập từ `prisma/seed.example.ts` |

## Cơ chế an toàn

- `run-db-push.js` từ chối mọi host từ xa, mọi tên database khác `vipnails_test` và mọi tham số Prisma tuỳ ý từ người dùng.
- `run-e2e.js` kiểm tra preflight trước khi chạy Jest và không bao giờ tự chạy migration.
- `src/utils/test-database-guard.ts` bổ sung lớp bảo vệ thứ hai ngay bên trong tiến trình E2E.

Toàn bộ cấu hình được ghi chú tại file mẫu [`.env.example`](../.env.example) ở thư mục gốc.
