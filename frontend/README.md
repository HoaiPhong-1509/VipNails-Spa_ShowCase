# Frontend — Ứng dụng Next.js

Ứng dụng frontend **Next.js 16 App Router** (tích hợp hệ thống **UIArc** và **Admin Dark Mode**) cho nền tảng showcase **VIP Nails & Spa**. Để xem hướng dẫn cài đặt đầy đủ, kiến trúc và biến môi trường, vui lòng xem [README gốc](../README.md).

## Lệnh chạy nhanh

```bash
npm ci
npm run dev      # http://localhost:3000
npm run build    # build production
npm start        # chạy bản build production
```

| Lệnh | Mô tả |
| --- | --- |
| `npm run dev` | Server phát triển hỗ trợ hot reload |
| `npm run build` | Build production tối ưu (tự tắt `output: "standalone"` khi deploy trên Vercel) |
| `npm run start` | Phục vụ bản build production |
| `npm run lint` | Kiểm tra mã nguồn bằng ESLint |
| `npm test` | Chạy bộ test Node (`test/*.test.mjs` — 21 file test) |
| `npm run test:e2e` | Chạy kiểm thử trình duyệt bằng Playwright |

## Các route chính

- `/` — website giới thiệu công khai, dịch vụ, gallery, đánh giá, liên hệ và widget liên hệ nổi.
- `/book` — luồng đặt lịch trực tuyến nhiều bước.
- `/checkin` — Kiosk check-in PWA trên máy tính bảng (`/checkin/setup` để kích hoạt thiết bị).
- `/admin` — trang **Business Overview** (`7d / 30d / 90d`), quản trị vận hành và trung tâm thông báo.

## Biến môi trường chính

- `API_URL`: địa chỉ backend NestJS (mặc định local `http://localhost:3001`; trên Vercel trỏ tới URL backend Render không có `/` ở cuối).
- `NEXT_PUBLIC_SITE_URL`: origin công khai của bản Showcase dùng cho canonical URL, `sitemap.xml` và `robots.txt` (mặc định `https://vip-nails-spa-show-case-ywi6.vercel.app`).

Xem toàn bộ biến môi trường tại [`.env.example`](../.env.example).
