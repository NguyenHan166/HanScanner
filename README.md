# HanScanner

Ứng dụng web PWA quét tài liệu cá nhân — **100% xử lý trên trình duyệt, chạy offline, không backend, không watermark**.

## Tính năng chính
- **Quét tài liệu (Hybrid Camera):** Camera live tự nhận diện 4 góc + chuyển nhanh sang Camera gốc (`capture="environment"`) hoặc chọn nhiều ảnh từ thư viện.
- **Nắn phẳng & Kính lúp kéo góc:** Engine thuần TypeScript chạy trong Web Worker (tải tức thì, an toàn RAM trên iOS Safari), hỗ trợ kính lúp phóng to 2.5× khi kéo chỉnh góc bằng tay.
- **Bộ lọc tài liệu:** Ảnh gốc, Tài liệu màu (khử bóng cục bộ), Đen trắng sắc nét (adaptive threshold chống gãy dấu tiếng Việt), Thang xám, Xoay 90°.
- **Quét CCCD / Thẻ 2 mặt:** Chụp Mặt trước + Mặt sau và tự động ghép cân đối lên 1 trang A4 chuẩn in ấn.
- **Ký tên điện tử & Vẽ / Che thông tin:** Bảng ký tay mượt, lưu nhiều mẫu chữ ký để dán nhanh, vẽ bút tự do, che mờ/đặc thông tin nhạy cảm.
- **Quản lý & Sao lưu Offline:** Lưu tài liệu trong IndexedDB, đổi tên, sắp xếp/xóa/thêm trang, sao lưu & khôi phục toàn bộ qua file `.zip`.
- **Xuất & Chia sẻ:** Xuất PDF (A4 chuẩn hoặc vừa khít ảnh, 3 mức chất lượng) hoặc JPG (1 trang / `.zip` nhiều trang), hỗ trợ `Web Share API` gửi nhanh sang Zalo/Mail/AirDrop.

## Chạy thử trên máy tính
```bash
npm install
npm run dev
```

## Kiểm thử & Build production
```bash
npm test
npm run typecheck
npm run build
npm run preview -- --host 0.0.0.0 --port 4173
```

## Mở thử trên điện thoại (cùng Wi-Fi)
```bash
npm run dev -- --host 0.0.0.0
```
Lưu ý: Camera live (`getUserMedia`) và cài đặt PWA yêu cầu **HTTPS** (hoặc `localhost`). Để dùng đầy đủ trên iPhone/Android, hãy deploy lên Cloudflare Pages hoặc Vercel.

## Deploy HTTPS 1 lệnh
- **Cloudflare Pages:** `npx wrangler pages deploy dist --project-name hanscanner`
- **Vercel:** `npx vercel --prod` (đã cấu hình sẵn `vercel.json`)
- **GitHub Pages:** Đẩy thư mục `dist` lên nhánh `gh-pages`.
