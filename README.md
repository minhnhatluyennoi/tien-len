# Tiến lên miền Nam

Chơi tại: https://tienlen-minhnhat.netlify.app

- **Chơi một mình:** 3 bot, 5 mức độ khó.
- **Chơi với bạn:** tạo phòng, gửi link hoặc mã 5 ký tự. Tối đa 4 người, ghế trống do bot chơi.

## Cấu trúc

| File | Nội dung |
|---|---|
| `public/index.html` | Giao diện |
| `public/engine.js` | Luật chơi và bot, dùng chung cho web và máy chủ |
| `netlify/functions/room.js` | Phòng chơi online (Netlify Functions + Blobs) |

Mỗi lần đẩy lên `main`, Netlify tự cập nhật trang.
