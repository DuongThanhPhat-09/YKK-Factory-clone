# YKK Nhon Trach Factory Simulator

A browser-based 3D simulation of a zipper factory. Machines run their production cycles, workers follow their rounds, forklifts and carts move material between departments, and stacker cranes serve the automated warehouses. Everything is driven by a single deterministic simulation engine and runs entirely in the browser.

**Live demo:** https://ykk-factory.onrender.com (free hosting; the first request may take about a minute while the service wakes up)

> This is an independent demonstration and is not affiliated with YKK. Layouts, machines, people and figures are simulated. See [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md) for what is modelled and why.

## Features

- Three buildings and five floors, viewable from the site overview down to individual machines.
- Animated machines for weaving, dyeing, molding, stamping, assembly, inspection and packing.
- Per-machine pause and resume. A paused machine holds its job and material while the rest of the factory keeps running.
- Fourteen fictional workers who inspect machines, carry goods, pack, take breaks and wait for traffic at crossings.
- Vehicles, doors, lifts, trucks and warehouse cranes that share one clock and never collide.
- A three-minute guided tour, optional factory sound generated in the browser, and day, night and inspection lighting.
- Step-by-step process views for coil, Vislon and metal zippers.

## ✨ Có gì bên trong

|                                   |                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| 🏢 **3 nhà xưởng, 5 tầng**        | Bay từ toàn cảnh khu nhà máy vào tận bên trong từng cỗ máy                                   |
| ⚙️ **Máy móc thật sự hoạt động**  | Dệt, nhuộm, đúc, dập, lắp ráp, kiểm tra và đóng gói, mỗi loại có cơ cấu riêng                |
| ⏸️ **Dừng từng máy**              | Bấm nút đỏ trên bảng điều khiển: máy dừng đúng chỗ, phần còn lại vẫn chạy                    |
| 👷 **Công nhân**                  | 14 người (hư cấu) đi tuần, kiểm tra máy, bê hàng, đóng gói, nghỉ giải lao và nhường đường xe |
| 🚚 **Xe, cửa, thang máy, xe tải** | Chạy chung một đồng hồ, không bao giờ va chạm                                                |
| 📦 **Kho tự động**                | Cần trục cất và lấy pallet suốt ngày đêm                                                     |
| 🎬 **Tham quan tự động**          | Chuyến bay 3 phút qua mọi bộ phận, kèm âm thanh nhà máy                                      |
| 🌗 **Ánh sáng**                   | Ban ngày có nắng qua cửa sổ, ban đêm có đèn trần, và chế độ kiểm tra sáng đều                |
| 🧵 **Quy trình từng bước**        | Cách làm ra dây kéo coil, Vislon và kim loại                                                 |

---

## 🖱️ Cách sử dụng

**Di chuyển camera**

- **Kéo chuột trái**: xoay góc nhìn
- **Kéo chuột phải**: di chuyển ngang
- **Cuộn chuột**: phóng to hoặc thu nhỏ
- **Nhấp đúp vào máy**: bay lại gần máy đó
- **Esc**: đóng những gì đang mở

**Thao tác thường dùng**

| Muốn                                | Làm thế này                                                    |
| ----------------------------------- | -------------------------------------------------------------- |
| Vào trong nhà xưởng                 | Chọn tòa nhà, rồi bấm **Enter**                                |
| Đổi tầng                            | Nút tầng trên thanh vị trí, hoặc **Floor** trên thanh công cụ  |
| Tìm một bộ phận hoặc máy            | Nút danh sách ở bên trái thanh vị trí                          |
| Xem máy đang làm gì                 | Chọn máy, rồi bấm **Input**, **Process** hoặc **Output**       |
| Dừng hoặc chạy tiếp một máy         | Bấm nút đỏ trên máy, hoặc **Pause** / **Resume** trong thẻ máy |
| Tìm công nhân bị máy che            | Mở thẻ bộ phận, chọn người đó trong mục **Workers**            |
| Xem hàng di chuyển giữa các bộ phận | **Material flow**                                              |
| Đổi ánh sáng                        | **Lighting**: Day, Night hoặc Inspection                       |
| Tăng tốc thời gian                  | Đồng hồ trên thanh trên cùng: tạm dừng, 1×, 2×, 5×             |
| Về góc nhìn ban đầu                 | **Reset camera**                                               |

> 💡 Nếu hình bị giật, hãy chọn **MEDIUM** hoặc **LOW** trong **Graphics quality**, hoặc bật **Adjust when slow** để ứng dụng tự giảm chất lượng khi cần.

---

## 🌟 Những chỗ nên xem

1. **Factory tour** (biểu tượng clapperboard trên thanh công cụ): 3 phút đi qua mọi bộ phận.
2. **Bên ngoài Nhà xưởng 3**: xe nâng đưa pallet qua cửa lớn, xe tải nâng hàng lên rồi chạy đi.
3. **Một kho bất kỳ**: xem cần trục xếp và lấy hàng.
4. **Máy nhuộm, máy đúc hoặc khu kiểm tra slider**: chọn máy, rồi bấm **Process**.
5. **Bật âm thanh** trên thanh công cụ: tiếng nhà máy được tạo ngay trong trình duyệt.

---

## 💻 Chạy trên máy của bạn

Cần **Node.js 20.19** trở lên.

```bash
npm install
npm run dev
```

Sau đó mở **http://127.0.0.1:5173**.

| Lệnh                 | Tác dụng                                                                 |
| -------------------- | ------------------------------------------------------------------------ |
| `npm run dev`        | Chạy bản mô phỏng 3D (chỉ cần trình duyệt)                               |
| `npm run build`      | Đóng gói thành web tĩnh trong `apps/web/dist`                            |
| `npm run dev:server` | Chạy bản đầy đủ có server: số liệu sản xuất, cảnh báo, bảo trì, truy vết |
| `npm test`           | Chạy bộ kiểm thử tự động                                                 |

---

## 🛠️ Công nghệ

React · Three.js · React Three Fiber · TypeScript · Zustand · Tailwind CSS · Vite · Vitest

---

## 📚 Tài liệu thêm

- [Hướng dẫn đầy đủ](docs/GUIDE.md) (tiếng Anh): kiến trúc, cách mô phỏng hoạt động, bản đầy đủ có server, API, triển khai và số liệu đo hiệu năng.
- [Giả định về nhà máy](FACTORY_ASSUMPTIONS.md): những gì là mô phỏng và vì sao.
