# MathDoc Công thức – add-in cho Microsoft Word

Gõ, chèn và **sửa công thức MathType ngay trong Word**, kể cả công thức do phần mềm MathType tạo, mà không cần cài MathType.

- Công thức chèn vào là **đối tượng MathType thật** (Equation.DSMT4): chữ Times New Roman cỡ 13, dấu trừ dài chuẩn. Ảnh hiển thị vẽ theo kiểu LaTeX riêng dòng, nên phân số đủ cỡ và cận của Σ, lim nằm trên/dưới.
- Gõ công thức bằng bảng nhập trực quan hoặc bằng mã LaTeX, có bảng mẫu nhanh: phân số, căn, hệ, véctơ, giới hạn, tích phân…
- Ai có MathType vẫn bấm đúp vào công thức để mở bằng MathType như bình thường.
- Công thức được xử lí ngay trên máy của bạn, không gửi đi đâu.

> Đã thử trên **Word 365 cho Mac** (bản 16.111). Word cho Windows và Word trên web cài theo cách chuẩn của Microsoft ở dưới, nhưng **chưa được thử**.

---

## Cài trên Mac

Cần: Microsoft Word 365 hoặc Word 2021 trở lên cho Mac.

### Cách 1: một lệnh trong Terminal

1. Mở **Terminal** (bấm ⌘ Space, gõ `Terminal`, Enter).
2. Dán lệnh sau rồi bấm Enter:

   ```bash
   mkdir -p ~/Library/Containers/com.microsoft.Word/Data/Documents/wef && curl -fsSL https://canhdangranh.github.io/mathdoc-addin/manifest.xml -o ~/Library/Containers/com.microsoft.Word/Data/Documents/wef/MathDocWeb.xml && echo "Đã cài MathDoc Công thức"
   ```

3. **Thoát hẳn Word** (⌘Q) rồi mở lại.

### Cách 2: làm bằng tay

1. Tải file [manifest.xml](https://canhdangranh.github.io/mathdoc-addin/manifest.xml): bấm chuột phải vào liên kết, chọn **Tải tệp được liên kết về**.
2. Mở Finder, bấm **⇧⌘G** (Đi tới thư mục), dán đường dẫn sau rồi bấm Enter:
   `~/Library/Containers/com.microsoft.Word/Data/Documents/`
3. Nếu chưa có thư mục **wef** thì tạo mới thư mục tên `wef`.
4. Chép file `manifest.xml` vừa tải vào thư mục `wef`.
5. Thoát hẳn Word (⌘Q) rồi mở lại.

### Mở add-in

1. Trong Word, vào thẻ **Home**, bấm **Add-ins**. Ở mục **Developer Add-ins**, bấm **MathDoc Công thức**.
2. Ribbon xuất hiện thẻ **MathDoc**. Nếu cửa sổ hẹp, thẻ này nằm trong nút **»** ở cuối hàng thẻ. Bấm **MathDoc → Công thức** để mở khung soạn bên phải.

Lần đầu mỗi khi mở Word có thể phải làm lại bước 1.

---

## Cài trên Windows (chưa thử)

Word cho Windows chỉ nạp add-in tự cài qua một **thư mục chia sẻ**:

1. Tạo một thư mục, ví dụ `C:\MathDocAddin`, rồi tải [manifest.xml](https://canhdangranh.github.io/mathdoc-addin/manifest.xml) vào đó.
2. Chia sẻ thư mục: chuột phải vào thư mục → **Properties** → thẻ **Sharing** → **Share…** → **Share**. Ghi lại đường dẫn mạng hiện ra, dạng `\\TEN-MAY\MathDocAddin`.
3. Trong Word: **File → Options → Trust Center → Trust Center Settings… → Trusted Add-in Catalogs**.
   - Dán đường dẫn mạng vào ô **Catalog Url**, bấm **Add catalog**, đánh dấu **Show in Menu**, rồi bấm OK.
4. Thoát hẳn Word rồi mở lại.
5. **Insert → My Add-ins (Get Add-ins) → SHARED FOLDER → MathDoc Công thức → Add**.

## Word trên web (chưa thử)

1. Mở một tài liệu ở [word.office.com](https://word.office.com).
2. Chọn **Insert → Add-ins → More Add-ins → My Add-ins → Upload My Add-in**, rồi chọn file `manifest.xml` đã tải.

---

## Cách dùng

**Chèn công thức mới**
1. Đặt con trỏ ở chỗ cần chèn trong Word.
2. Gõ công thức ở ô **Gõ trực quan** hoặc ô **Mã LaTeX**. Hai ô tự đồng bộ với nhau.
3. Bấm **Chèn vào Word**, hoặc bấm ⌘↩ trong ô LaTeX.

Công thức chèn vào thẳng hàng với dòng chữ. Với cỡ **Tự động (theo chữ)** (mặc định), công thức lấy đúng cỡ chữ của đoạn đang gõ: đoạn cỡ 12 thì công thức cỡ 12, đoạn cỡ 13 thì công thức cỡ 13.

**Sửa công thức có sẵn** (MathType, MathDoc hoặc Equation của Word)
1. Bấm một lần vào công thức trong Word. Khung MathDoc tự mở công thức đó ra để sửa. Có thể tắt việc này bằng ô *Bấm vào công thức trong Word là tự mở để sửa*; khi tắt thì bấm nút **Sửa công thức đang chọn**.
2. Sửa xong bấm **Cập nhật công thức**. Lúc bấm, công thức trong Word vẫn phải đang được chọn.

**Định dạng lại công thức MathType**
- Nút này vẽ lại công thức theo **Kiểu chữ ảnh** và **Cỡ** đang chọn. Với cỡ Tự động, mỗi công thức lấy cỡ theo chữ của đoạn chứa nó.
- Không chọn gì thì định dạng lại cả văn bản; có vùng chọn thì chỉ định dạng lại trong vùng chọn.
- Bấm lần đầu để xem số công thức sẽ được định dạng lại, bấm lần nữa để bắt đầu. Nên lưu một bản sao trước.

**Kiểu chữ ảnh**
- **Giống MathType (Times New Roman)**: hợp với văn bản đã có công thức MathType.
- **Kiểu LaTeX**: phông Latin Modern.

Kiểu chữ ảnh chỉ đổi phần hiển thị. Ai mở công thức bằng MathType vẫn thấy chữ Times New Roman.

**Mẹo**
- Gõ dấu `\` của LaTeX khi đang bật bộ gõ tiếng Việt (Telex/VNI) có thể bị biến đổi. Hãy tắt bộ gõ khi gõ mã LaTeX, hoặc dán mã vào.
- Bấm đúp vào công thức sẽ mở MathType nếu máy có cài; Word không cho add-in bắt cú bấm đúp. Để sửa bằng MathDoc, chỉ cần bấm **một lần**.
- Add-in mới cập nhật có thể cần tới 10 phút mới hiện trong Word. Số bản đang chạy ghi ở dòng cuối khung add-in.

## Gỡ cài đặt

- **Mac:** xoá file `MathDocWeb.xml` (hoặc `manifest.xml`) trong thư mục `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/`, rồi mở lại Word.
- **Windows:** xoá đường dẫn thư mục chia sẻ trong **Trusted Add-in Catalogs**.

Những công thức đã chèn vẫn là đối tượng MathType bình thường, không bị ảnh hưởng khi gỡ add-in.

---

Add-in dùng lõi của ứng dụng **MathDoc**, cùng [MathLive](https://cortexjs.io/mathlive/) (giấy phép MIT) và phông Latin Modern Math (GUST Font License).
