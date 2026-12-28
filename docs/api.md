# Forma 短連結 API

[專案首頁](../README.md) · [Discord 網站嵌入指南](component-embeds.md)

使用 JSON 建立、讀取、完整更新或刪除一張卡片。以下範例以本機開發伺服器 `http://127.0.0.1:5173` 為基底。正式環境請使用部署站的 HTTPS 網址。

## 端點

路徑中的 `:id` 為 10 個區分大小寫的英數字元。時間以 UTC 的 ISO 8601 字串表示。

| 方法 | 路徑 | 授權 | 成功回應 |
| --- | --- | --- | --- |
| `POST` | `/api/links` | 無 | `201` · `id`、`url`、`manageUrl`、`createdAt` |
| `GET` | `/api/links/:id` | 無 | `200` · `id`、`design`、`createdAt`、`updatedAt` |
| `PUT` | `/api/links/:id` | Bearer | `200` · `id`、`url`、`updatedAt` |
| `DELETE` | `/api/links/:id` | Bearer | `204` · 空回應 |
| `GET` | `/s/:id` | 無 | `200` · 伺服器渲染的 HTML、Open Graph 與可用的元件預覽 |

兩個讀取端點都支援 `HEAD`。API 和公開展示頁回傳 `Cache-Control: no-store`。Discord 仍有獨立的預覽快取。

## 建立與更新

`POST` 和 `PUT` 均須傳送 `Content-Type: application/json` 及完整設計。`PUT` 會取代原設計。若只要改一個欄位，先取得最新紀錄，再修改並送出其中的 `design` 物件。

```json
{
  "schemaVersion": 1,
  "title": "社群聚會",
  "description": "週六下午兩點，開放報名。",
  "image": "",
  "component": {
    "type": 17,
    "accent_color": 12513892,
    "components": [
      { "type": 10, "content": "## 社群聚會\n週六下午兩點，開放報名。" }
    ]
  }
}
```

| 欄位 | 必填 | 格式與用途 |
| --- | --- | --- |
| `schemaVersion` | 是 | 整數 `1` |
| `title` | 是 | 去除頭尾空白後 1 至 200 字元，用於網頁標題與 Open Graph |
| `description` | 是 | 最多 500 字元，可傳空字串 |
| `image` | 否 | 封面圖片的 HTTP 或 HTTPS 網址，或空字串 |
| `component` | 是 | 單一根 Container，詳見[元件與容量限制](component-embeds.md#元件與容量限制) |

折疊區塊、更多選單與縮圖尺寸直接寫在 `component` 內，`schemaVersion` 維持 `1`。端點、資料庫格式與先前建立的卡片均未改變。

完整請求本文最多 **64 KiB**。其中 `{ "component": … }` 在媒體網址正規化、緊湊序列化與 HTML 安全跳脫後，最多 **3,000 bytes**。這兩項限制分開計算。從編輯器匯出的 JSON 只含 `component`，呼叫 API 時須補上其他必填欄位。

## 私人管理連結

建立成功後，`url` 指向公開頁，`manageUrl` 形如 `https://example.com/manage/Ab3dE6gH90#token=…`。任何人都可讀取公開設計。請只分享 `url`，並將完整的 `manageUrl` 保存於安全位置。

- 建立時只回傳一次管理密鑰。D1 僅保存其 SHA-256 雜湊，遺失後無法取回。
- 瀏覽器不會把網址片段 `#token=…` 傳給伺服器。程式須取出 `token` 的值，在 `PUT` 和 `DELETE` 加上 `Authorization: Bearer <token>`。
- 密鑰為 32 個隨機位元組編成的 43 字元 Base64URL 字串，不含填補符號。請避免記錄建立回應、管理網址或授權標頭。

## 本機範例

依照[本機啟動](../README.md#本機啟動)執行開發伺服器。將下列程式存成 `demo.mjs` 後執行 `node demo.mjs`。它只操作本次新建的測試卡片，最後會刪除該卡片。

```js
const base = 'http://127.0.0.1:5173'
async function request(path, method, design, token) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(design && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: JSON.stringify(design),
  })
  if (!res.ok) throw new Error(res.status + ' ' + await res.text())
  if (res.status !== 204) return res.json()
}

const card = await request('/api/links', 'POST', {
  schemaVersion: 1,
  title: '社群聚會',
  description: '週六下午兩點',
  component: { type: 17, components: [{ type: 10, content: '## 社群聚會' }] },
})
const path = '/api/links/' + card.id
const token = new URLSearchParams(new URL(card.manageUrl).hash.slice(1)).get('token')
try {
  const { design } = await request(path, 'GET')
  design.component.components[0].content = '## 社群聚會\n報名已截止'
  await request(path, 'PUT', design, token)
  const updated = await request(path, 'GET')
  console.log(updated.design.component.components[0].content)
} finally {
  await request(path, 'DELETE', undefined, token)
}
```

## 限流、語言與錯誤

寫入請求若帶有 `Origin`，其值須與請求網址同源。伺服器端用戶端可省略此標頭。`POST`、`PUT` 和 `DELETE` 共用寫入額度，每個 IP 每 60 秒 10 次。Cloudflare 依位置計數，公開讀取不占用額度。驗證失敗的寫入也可能計入。

以 `?lang=en` 或 `?lang=zh-Hant` 選擇錯誤訊息語言。有效的明確選擇也會寫入 `forma_locale` Cookie。未指定時依序參考 Cookie、`Accept-Language`。`Content-Language` 表示實際語言，設計內容與欄位名稱不隨語言切換。

錯誤回應包含 `error`。設計驗證失敗時，`issues` 列出欄位路徑與原因。`path` 以 JSON 路徑指出位置，巢狀元件也會指到實際欄位，例如 `component.components.0.items.0.components.0.type`。用戶端可依 HTTP 狀態與設定錯誤的 `code` 分流，避免比對翻譯後的訊息。

```json
{
  "error": "設計內容有誤",
  "issues": [{ "path": "title", "message": "請填寫預覽標題" }]
}
```

| 狀態 | 處理方式 |
| --- | --- |
| `400` | 檢查 Content-Type、UTF-8、JSON 語法，以及 `issues` 所列欄位。嵌入 JSON 超過 3,000 bytes 也會收到此狀態。 |
| `401` | 確認密鑰與短碼相符，且授權標頭只帶密鑰本身。 |
| `403` | 檢查寫入的 `Origin`。 |
| `404` | 檢查路徑與短碼，連結可能已刪除。 |
| `405` | 參考 `Allow` 標頭列出的可用方法。 |
| `413` | 將完整請求本文縮小至 64 KiB 以內。 |
| `429` | 依照 `Retry-After: 60` 等待後再試。 |
| `500` | 服務處理失敗。若持續發生，請檢查 Worker 日誌與 D1 狀態。 |
| `503` | `database_binding_missing` 表示缺少 `DB`，`rate_limiter_binding_missing` 表示缺少 `WRITE_LIMITER`。 |
