# Forma · Discord Components V2 連結設計器

Forma 讓你用視覺編輯器或 JSON 設計 Discord 連結預覽。你可以產生公開短連結，也可以把卡片嵌入自己的網站。使用者無須登入、建立 Discord Bot 或設定 Webhook。

[開啟 Forma](https://cv2.avianjay.sbs/) · [網站嵌入指南](docs/component-embeds.md) · [短連結 API](docs/api.md) · [Discord 官方開發文件](https://docs.discord.com/developers/link-previews/component-embeds)

## 發布卡片

| 需求 | 操作 | 後續修改 |
| --- | --- | --- |
| 直接分享到 Discord | 按「生成短連結」，分享 `/s/:id` 公開網址 | 保存私人管理連結，用它更新或刪除卡片 |
| 使用自己的網站網址 | 按「複製網站嵌入碼」，放入伺服器回傳的 HTML `<head>` | 重新複製嵌入碼並發布網站 |
| 自行託管 JSON | 切換到「JSON」並匯出 `component-embed.json`，在網站加入 `<link>` | 更新託管的 JSON 檔案 |

**私人管理連結是唯一的修改與刪除憑證。** 它只在建立時提供，遺失後無法補發。預覽內容與設計 JSON 均可公開讀取，請勿在卡片內放入機密資料。

## 功能

- 支援 Markdown 文字、圖文區塊、縮圖、媒體相簿、分隔線、連結按鈕、容器色彩與防雷遮罩。
- 拖曳或使用上下按鈕排序，複製及刪除元件。桌面可即時預覽，手機可切換編輯與預覽頁籤。
- 編輯器會顯示元件數、相簿用量與嵌入 JSON 大小。一般草稿保存在目前瀏覽器，包含尚未完成的 JSON。管理模式的未發布修改不寫入一般草稿。
- 介面、API 錯誤訊息、首頁與公開展示頁支援繁體中文和英文。切換語言會保留使用者撰寫的內容。
- 每個公開短碼由 10 個英數字元組成，未設定自動到期。首頁與公開展示頁都由 Worker 輸出 Discord 預覽與 Open Graph 資料。
- 縮圖、相簿和封面的 Discord 附件網址會自動加上媒體服務前綴，保留查詢參數。[查看網址轉換規則](docs/component-embeds.md#媒體網址)。

## Discord 相容性

以 Discord 正式發布的 [Component Embeds](https://docs.discord.com/developers/link-previews/component-embeds)、[Component Reference](https://docs.discord.com/developers/components/reference) 和 [Link Previews](https://docs.discord.com/developers/link-previews/overview) 為準。最近核對日期為 2026-12-16。

- 內嵌與外部 JSON 上限均為 **3,000 bytes**，含 UTF-8 編碼與跳脫序列。Forma 使用相同的緊湊 JSON 進行驗證、匯出與嵌入。
- 整張卡片最多 **40 個元件**，包含唯一的根容器和附屬元件。所有相簿合計最多 **10 個項目**，縮圖不占相簿名額。
- 連結按鈕使用 `style: 5`，可提供數字 `id`。不支援 `custom_id`、`sku_id` 或其他互動式按鈕欄位。
- 舊卡片如超出新限制，仍可開啟公開頁與管理頁。公開頁會提供 Open Graph 預覽，修正後即可重新儲存。

瀏覽器呈現的是模擬預覽。實際排版、Markdown 與 emoji 可能因 Discord 用戶端而異。請用 [Discord Embed Debugger](https://discord.com/developers/embeds) 檢查公開網址，或依照[預覽排查步驟](docs/component-embeds.md#預覽排查)檢查快取與媒體。

## HTTP API

使用 `POST /api/links` 建立卡片，透過 `GET /api/links/:id` 取得最新設計。`PUT` 與 `DELETE` 同一資源時須提供管理密鑰。完整請求本文上限為 64 KiB，嵌入 JSON 另受 Discord 大小限制。

[API 參考文件](docs/api.md)包含請求與回應欄位、可在本機執行的 Node.js 範例、授權、語言選擇、限流和錯誤處理。

## 本機啟動

需要 Node.js 22.12 以上與 npm。建議使用 Node.js 24。

```sh
git clone https://github.com/AvianJay/forma.git
cd forma
npm ci
npm run db:local
npm run dev
```

開啟 [本機編輯器](http://127.0.0.1:5173)。本機 D1 的資料存放於 `.wrangler/state`。開發流程不需要正式站的 Cloudflare 認證。若要檢查正式建置產物，執行 `npm run build` 後再執行 `npm run preview`。

## 驗證

```sh
npm run check
npx playwright install chromium
npm run test:e2e
```

`npm run check` 依序執行 `npm run typecheck`、`npm test` 和 `npm run build`。Vitest 搭配 Miniflare 在本機 D1 測試短連結的建立、讀取、更新和刪除。

Playwright 另行測試編輯、草稿還原、拖曳、語言切換、嵌入碼與下載、管理連結、無 JavaScript 展示頁和手機版面。它會準備本機 D1 並啟動網站，在非 CI 環境可重用已有的本機服務。測試設定關閉 trace、影片和截圖，以免記錄管理密鑰。

本機 API 範例與 Playwright 若使用同一份 Wrangler 狀態，也會共用寫入額度。連續測試時若出現「操作太頻繁」或 HTTP 429，請依 `Retry-After` 等待 60 秒再重跑。

## 部署到 Cloudflare

專案使用 Cloudflare Workers、Static Assets 和 D1。自架時先登入自己的帳戶並建立資料庫。

```sh
npx wrangler login
npx wrangler d1 create cv2gen
```

執行遠端指令前，請檢查 [wrangler.jsonc](wrangler.jsonc) 中的部署目標。倉庫已填入原站的資料庫 ID，自架時請換成上一步取得的 `database_id`。

| 設定 | 用途 |
| --- | --- |
| `name` | Worker 名稱，預設為 `forma`。自架時按需調整。 |
| `d1_databases[0]` | 綁定名稱為 `DB`。若變更資料庫名稱 `cv2gen`，請一併更新 [package.json](package.json) 的兩個資料庫指令。 |
| `ratelimits[0]` | `WRITE_LIMITER` 限制每個 IP 每 60 秒 10 次寫入。確認 `namespace_id` 不與其他專案共用計數。 |
| `assets` | `ASSETS` 提供前端資產。首頁、`/index.html`、`/api` 和 `/s` 路由優先由 Worker 處理，管理頁使用 SPA。 |

套用遠端 migration 後再發布 Worker。

```sh
npm run db:remote
npm run deploy
```

若首次存取時尚未建立 `links` 表，Worker 會在確認缺表後執行[初始 SQL](migrations/0001_links.sql) 並重試。這項處理只涵蓋初始表，後續結構異動仍須加入及套用 migration。

自訂網域由 Cloudflare 管理。使用 CI 時透過執行環境提供 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`，避免將憑證寫進程式碼或日誌。部署後請用公開 HTTPS 網址驗證嵌入碼、Open Graph 與媒體，再測試管理頁的更新和刪除。

## 原始碼導覽

| 位置 | 職責 |
| --- | --- |
| [src/client](src/client) | React 視覺與 JSON 編輯器、草稿、發布及管理流程 |
| [src/shared/design.ts](src/shared/design.ts) | 元件資料結構、網址正規化、共用驗證與計數 |
| [src/shared/embed.ts](src/shared/embed.ts) | JSON 序列化、UTF-8 大小計算、安全輸出 HTML |
| [src/shared/Preview.tsx](src/shared/Preview.tsx) | 編輯器與公開展示頁共用的模擬預覽 |
| [src/shared/i18n.ts](src/shared/i18n.ts) | 語言判定與繁中、英文訊息 |
| [src/worker](src/worker) | HTTP API、D1、管理授權及伺服器渲染 |
| [migrations](migrations) · [tests](tests) | 資料庫版本、單元測試、整合測試及瀏覽器測試 |
