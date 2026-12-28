# 把 Discord 卡片加到網站

[Forma](../README.md) · [短連結 API](api.md) · [Discord 官方開發文件](https://docs.discord.com/developers/link-previews/component-embeds)

Discord 讀取分享網址的 HTML，從 `<head>` 取得卡片的 JSON。若你使用 Forma 產生的 `/s/:id` 公開短連結，Worker 已經放好嵌入碼與 Open Graph 標籤。若要讓讀者分享你自己的網址，請選擇下列一種方式。

## 直接嵌入 HTML

1. 在 Forma 完成設計，按「複製網站嵌入碼」。剪貼簿無法使用時，展開「查看嵌入碼」手動複製。
2. 將整段 `<script>` 放進伺服器回傳的 HTML `<head>`。靜態網站可以在建置時插入。Discord 不執行頁面 JavaScript。
3. 在同一頁加入 [Open Graph 標籤](https://docs.discord.com/developers/link-previews/overview)。元件預覽無法顯示時，Discord 可用這些資料產生一般預覽。Forma 的複製按鈕只複製 `<script>`。
4. 發布並分享該頁的公開網址。日後在 Forma 修改設計，須重新複製並更新網站。

下例可放在靜態網頁中。請將網址、標題和圖片換成該頁的實際資料。

```html
<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8">
    <title>社群聚會</title>
    <meta property="og:title" content="社群聚會">
    <meta property="og:description" content="週六下午兩點，開放報名。">
    <meta property="og:image" content="https://example.com/events/cover.jpg">
    <meta property="og:url" content="https://example.com/events">
    <meta property="og:type" content="article">
    <script id="discord:component-embed" type="application/json">{"component":{"type":17,"components":[{"type":10,"content":"## 社群聚會\n週六下午兩點，開放報名。"},{"type":1,"components":[{"type":2,"id":7,"style":5,"label":"查看活動","url":"https://example.com/events"}]}]}}</script>
  </head>
  <body><h1>社群聚會</h1><p>週六下午兩點，開放報名。</p></body>
</html>
```

## 連結外部 JSON

在「JSON」分頁按「匯出」，將 `component-embed.json` 原樣上傳至可公開讀取的網址。保留上例的 Open Graph 標籤，將 `<script>` 換成以下標籤。

```html
<link rel="discord:component-embed" type="application/json" href="https://example.com/component-embed.json">
```

`href` 須為絕對網址，主機名稱須與頁面相同，或是該頁的父網域或子網域。`<script>` 與 `<link>` 的 `type` 都可使用 `application/json` 或 `application/vnd.discord.component-embed+json`。Forma 預設使用前者。

`GET /api/links/:id` 回傳完整的短連結紀錄。若自行產生 JSON 檔，請只輸出 `{ "component": … }`。直接將完整 API 回應填入嵌入碼會導致結構錯誤。

## 元件與容量限制

依 [Component Embeds](https://docs.discord.com/developers/link-previews/component-embeds) 與 [Component Reference](https://docs.discord.com/developers/components/reference) 整理，核對日期為 2026-12-29。

| 項目 | 規則 |
| --- | --- |
| JSON 大小 | 內嵌與外部 JSON 各自上限皆為 **3,000 bytes**。內嵌時只計算 `<script>` 內的 JSON。 |
| 元件總數 | 最多 **40 個**，含根容器、每個區塊、區塊內文字、附屬元件、按鈕列、每顆按鈕、折疊項目內的元件、選單和每個選單項目。折疊項目與選單群組本身不計。 |
| 相簿用量 | 所有 Media Gallery 合計最多 **10 個項目**，包含折疊項目內的相簿。縮圖不占相簿名額。相簿本身占一個元件，裡面的媒體不另算元件。 |
| 元件 ID | 可省略數字 `id`。同張卡中非零 ID 須唯一，`0` 視同未指定。複製元件會清除副本的元件 ID，保留 `emoji.id`。 |

例如兩個相簿各有 6 張和 4 張圖，再加一個含一段文字及縮圖的 Section，連同根容器共使用 6 個元件、10 個相簿項目。仍可加入文字或按鈕，但相簿名額已滿。又如一個折疊區塊含兩個項目，各放一段文字，再加一列包含一顆按鈕與兩個項目的選單，連同根容器共使用 9 個元件。

### 支援的元件

| 類型 | 用法 |
| --- | --- |
| `17` Container | 唯一的根元件。至少包含一個子元件，可設定 `accent_color` 和 `spoiler`，不允許巢狀容器。 |
| `10` Text Display | 使用 [Discord Markdown](https://docs.discord.com/developers/reference#message-formatting)。單段最多 4,000 字元，整張卡仍須符合位元組上限。 |
| `9` Section | 包含 1 至 3 個文字元件，另有一個 `accessory`，可放縮圖、連結按鈕或 Overflow Menu。 |
| `11` Thumbnail | 用於 Section 的縮圖，媒體網址放在 `media.url`。`size` 可選 `0` 至 `4`，見[縮圖尺寸](#縮圖尺寸)。 |
| `12` Media Gallery | 至少有一個 `items` 項目，可分別設定 `media.url`、`description` 和 `spoiler`。 |
| `14` Separator | 使用 `divider` 控制分隔線，`spacing` 可選 `1` 或 `2`。 |
| `1` Action Row | 包含連結按鈕與 Overflow Menu，合計 1 至 5 個。 |
| `2` Button | 只接受 `type`、`id`、`style`、`url`、`label`、`emoji`、`disabled`。`style` 固定為 `5`，須有 `url`，並至少提供 `label` 或 `emoji` 其中一項。 |
| `24` Collapsible | 只能放在根容器內。包含 1 至 10 個 `items`，見[折疊區塊](#折疊區塊)。 |
| `25` Overflow Menu | 放在 Action Row 或 Section 的 `accessory`。包含 1 至 8 個 `groups`，所有群組合計最多 8 個項目，見[更多選單](#更多選單)。 |
| `26` Menu Action Item | 只能放在 Overflow Menu 的群組內。`style` 固定為 `3`。 |

連結按鈕的網址最長 512 字元，標籤最長 80 字元。`custom_id`、`sku_id`、選取選單、檔案元件，以及只能用於 modal 的 Color Picker 等元件不適用於網站預覽。Component Reference 描述的是一般訊息與 modal，範圍比網站預覽大，請以 Component Embeds 頁面的相容清單為準。

#### 折疊區塊

每個折疊項目有以下欄位。`label` 與 `description` 以純文字顯示，Discord 分別截斷為一行與兩行。讀者可同時展開多個項目，各自的狀態互不影響。

| 欄位 | 必填 | 規則 |
| --- | --- | --- |
| `label` | 是 | 1 至 100 字元 |
| `description` | 否 | 1 至 100 字元 |
| `expanded` | 否 | 首次顯示時是否展開，預設為 `false` |
| `components` | 是 | 至少一個元件，可用 `1`、`9`、`10`、`12`、`14` |

```json
{
  "type": 24,
  "items": [
    {
      "label": "新內容",
      "description": "兩位新角色與一張地圖",
      "expanded": true,
      "components": [{ "type": 10, "content": "**Bort** 會把垃圾變成彈藥" }]
    },
    { "label": "修正項目", "components": [{ "type": 10, "content": "- 修正速度錯誤" }] }
  ]
}
```

#### 更多選單

群組可用 `label`（1 至 80 字元）加上標題。選單項目只接受 `type`、`id`、`style`、`url`、`label`、`description`、`emoji`、`disabled`。`label`（1 至 80 字元）與 `url`（最長 512 字元）為必填，`description` 為 1 至 100 字元。樣式 `1` 與 `2` 會向 Bot 傳送互動，因此網站預覽只能使用連結樣式。

```json
{
  "type": 25,
  "groups": [
    {
      "label": "更多資源",
      "components": [
        {
          "type": 26,
          "style": 3,
          "label": "安裝教學",
          "description": "五分鐘完成設定",
          "emoji": { "name": "📘" },
          "url": "https://example.com/guide"
        }
      ]
    }
  ]
}
```

#### 縮圖尺寸

響應式尺寸在訊息寬度不足時會縮小一級。未提供 `size` 時使用 `0`，編輯器選擇此項會省略欄位以節省位元組。下表像素值量自 Discord 官方範例圖，供 Forma 預覽使用，並非規格保證。

| `size` | 名稱 | 寬版 | 窄版 |
| --- | --- | --- | --- |
| `0` | Large Responsive | 85px | 60px |
| `1` | Large | 85px | 85px |
| `2` | Medium Responsive | 60px | 40px |
| `3` | Medium | 60px | 60px |
| `4` | Small | 40px | 40px |

### 位元組怎麼算

Forma 會先正規化媒體網址、移除 JSON 的排版空白，再將 `<`、`>`、`&` 做 JSON 跳脫。編輯器、JSON 下載、網站嵌入碼與公開展示頁都依這份輸出計算 UTF-8 位元組。例如 `<` 會寫成 `\u003c`，占 6 bytes。中文字或 emoji 也可能占多個位元組。Open Graph 欄位和 HTML 標籤不計入。

若用模板引擎重新排版或轉義，請檢查最後輸出的內容。可在瀏覽器開發者工具執行以下程式，或用 `wc -c < component-embed.json` 檢查外部檔案。

```js
const tag = document.getElementById('discord:component-embed')
const raw = tag.textContent
console.log(new TextEncoder().encode(raw).byteLength, JSON.parse(raw))
```

### 媒體網址

請使用公開可讀的 HTTP 或 HTTPS 網址，長度最多 2,048 字元。圖片支援 PNG、GIF、JPG、JPEG、WebP、AVIF。相簿另支援 MP4、WebM、MOV，影片不會自動播放。Forma 只驗證網址，媒體的實際格式與可用性須由網站維護者確認。

Forma 會替縮圖、相簿（含折疊項目內的媒體）與 Open Graph 封面中的 Discord 附件加上 `https://dccdngen.avianjay.sbs/` 前綴。僅處理 HTTPS、主機名稱為 `cdn.discordapp.com`、使用預設連接埠且路徑以 `/attachments/` 開頭的網址。保留查詢參數，已加前綴的網址，以及按鈕和選單項目的目的地維持原樣。轉換前後都會檢查長度。此服務獨立於 Forma Worker，請確認 Discord 能存取轉換後的網址。

## 預覽排查

1. 用 [Discord Embed Debugger](https://discord.com/developers/embeds) 檢查**公開網址**。私人管理連結含修改與刪除權限，請勿貼入。
2. 若看不到標籤，檢查原始 HTTP 回應。頁面應回傳 `200` 與 `text/html` 或 `application/xhtml+xml`，且不可用 `Content-Disposition: attachment` 強制下載。下方指令可檢查網站對 Discordbot 回傳的標頭與內容。
3. 若只有一般預覽，檢查上表的 JSON 大小、相簿與元件總數。確認頁面和媒體不要求登入或互動式驗證，整次抓取含圖片須在 10 秒內完成。
4. 若仍顯示舊版，Discord 一般會快取約 30 分鐘。測試時可在公開網址新增查詢參數，例如 `?v=2`，重新分享。已發出的訊息不保證同步刷新。

```sh
curl -i -L -A 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' \
  https://example.com/events
```

舊版 Forma 已建立但超出現行限制的卡片仍能開啟。公開頁保留內容與 Open Graph 預覽，暫停輸出不合規的元件 JSON。透過私人管理連結修正後再儲存，即可恢復元件嵌入。原短碼不變。
