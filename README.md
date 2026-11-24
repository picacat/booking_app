# 網路預約掛號系統（nginx + FastAPI + HTML/JS/CSS）

去 Docker 化版本，支援 Windows 11、Debian/Linux、FreeBSD 三種部署。

## 架構

```
病人的瀏覽器
     │
     ▼
nginx（對外入口：Windows 8080／Debian、FreeBSD 80）
     ├─ /                → static/ 網頁檔，nginx 直接回
     └─ /api/、/health   → 反向代理 → uvicorn（127.0.0.1:8001，只限本機）
                                         │
                                         ▼
                                  FastAPI → MariaDB
```

- **對外只開 nginx 的 port**。8001 只綁 127.0.0.1，外面連不到，防火牆也不用開。
- 病人網址：Windows `http://主機IP:8080/`，Debian／FreeBSD `http://主機IP/`。
- 8001 只在除錯時直接開，例如 8080 出現 502 時，用 `http://localhost:8001/health` 判斷是 nginx 還是 uvicorn 的問題。

## 目錄結構

```
booking_app/
├── app/                      # FastAPI 程式
│   ├── main.py               # 進入點
│   ├── db.py                 # MariaDB 連線池
│   ├── utils.py              # 業務邏輯（病人查詢、名額、初診、撞號隔離）
│   └── routes/               # API 路由（records、booking、available、shifts…）
├── static/                   # 前端（nginx 直接提供）
│   ├── index.html
│   ├── css/
│   └── js/                   # ES modules：main.js 為進入點
│       ├── api.js            # 所有後端呼叫集中於此
│       ├── booking.js        # 預約視窗
│       ├── firstvisit.js     # 初診基本資料視窗
│       ├── calendar.js / lookup.js / roster.js / progress.js …
├── deploy/
│   ├── nginx/
│   │   ├── booking-{debian,freebsd,windows}.conf
│   │   └── ratelimit.conf    # 速率限制，三平台都必須一起放
│   ├── debian/booking.service
│   └── freebsd/booking
├── .env.example              # 複製成 .env 後填入資料庫設定
└── requirements.txt
```

## .env 設定（三平台共用）

```
DB_HOST=localhost
DB_PORT=3306
DB_USER=...
DB_PASS=...
DB_NAME=...        # 該診所實際的資料庫名稱
SERVE_STATIC=0     # 正式環境一律 0；1 只用於開發時不經 nginx 直接測試
```

---

## Windows 11（可攜式部署包）

整個 `C:\booking_app` 資料夾就是完整的部署包，複製到新機器就能安裝：

```
C:\booking_app\
├── app\ static\ deploy\ requirements.txt
├── python64\          # embedded Python（已裝好 requirements 套件）
├── nginx\             # nginx for Windows
├── nssm.exe
├── install_nssm.bat   # 一鍵安裝兩個服務
├── logs\              # 服務日誌（install_nssm.bat 會自動建立）
└── .env
```

### 新機器安裝步驟

1. 把整個資料夾複製到 `C:\booking_app`。
2. 編輯 `.env`，填入該診所的資料庫設定。
3. nginx 設定（只有第一次需要）：
   - 把 `deploy\nginx\booking-windows.conf` 複製為 `nginx\conf\booking.conf`，確認裡面是 `listen 8080;`，`root` 路徑是 `C:/booking_app/static`（**斜線要用 `/`**）。
   - 把 `deploy\nginx\ratelimit.conf` 複製到 `nginx\conf\`。
   - 編輯 `nginx\conf\nginx.conf`：在 `http {` 下一行加入
     ```nginx
     include ratelimit.conf;
     include booking.conf;
     ```
     並把原本內建的 `server { ... }` 整段用 `#` 註解掉。
   - 在 `C:\booking_app\nginx` 執行 `nginx -t` 檢查設定，看到 `test is successful` 才繼續。
4. 在 `install_nssm.bat` 上按右鍵 →「**以系統管理員身分執行**」。完成後兩個服務都應顯示 `SERVICE_RUNNING`。
5. 防火牆開放 **TCP 8080** 輸入規則。
6. **重開機**，不碰任何東西，開 `http://localhost:8080/` 要能自己恢復運作才算完成。

### embedded Python 注意事項

- 套件裝在 `python64` 裡：`python64\python.exe -m pip install -r requirements.txt`（embedded Python 需先在 `python64\python._pth` 取消 `import site` 的註解，並執行 get-pip.py 啟用 pip）。
- 服務啟動失敗並出現 `No module named 'app'` 時，檢查 `python._pth` 裡有沒有 `.` 這一行。

### 服務說明

| 服務    | 執行內容                                         | 日誌                         |
|---------|--------------------------------------------------|------------------------------|
| Booking | `python64\python.exe -m uvicorn … --port 8001`   | `logs\booking.err.log`       |
| Nginx   | `nginx\nginx.exe`（聽 8080）                     | `nginx\logs\error.log`       |

兩個服務互相獨立，沒有啟動順序的要求。nginx 先起來的那幾秒打 API 會出現 502，uvicorn 起來後就會自動恢復。

---

## Debian / Linux

```sh
sudo apt install -y python3-venv nginx

# 程式與虛擬環境
sudo mkdir -p /opt/booking_app && sudo cp -r booking_app/* /opt/booking_app/
cd /opt/booking_app
sudo python3 -m venv venv
sudo venv/bin/pip install -r requirements.txt
sudo cp .env.example .env && sudo nano .env

# 先手動試跑，確認 API 正常
sudo venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
#   另開終端機：curl http://127.0.0.1:8001/health → {"status":"ok"}，然後 Ctrl+C

# systemd 服務
sudo chown -R www-data:www-data /opt/booking_app
sudo cp deploy/debian/booking.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now booking

# nginx
sudo cp deploy/nginx/ratelimit.conf /etc/nginx/conf.d/
sudo cp deploy/nginx/booking-debian.conf /etc/nginx/sites-available/booking
sudo ln -s /etc/nginx/sites-available/booking /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

日誌：`journalctl -u booking -f`、`/var/log/nginx/error.log`

## FreeBSD

```sh
pkg install -y python311 nginx

# 程式與虛擬環境
mkdir -p /usr/local/www/booking_app && cp -r booking_app/* /usr/local/www/booking_app/
cd /usr/local/www/booking_app
python3.11 -m venv venv
venv/bin/pip install -r requirements.txt
cp .env.example .env && vi .env

# 先手動試跑（同 Debian），確認後 Ctrl+C

# rc.d 服務
chown -R www:www /usr/local/www/booking_app
cp deploy/freebsd/booking /usr/local/etc/rc.d/booking
chmod +x /usr/local/etc/rc.d/booking
sysrc booking_enable=YES
service booking start

# nginx
mkdir -p /usr/local/etc/nginx/conf.d
cp deploy/nginx/ratelimit.conf deploy/nginx/booking-freebsd.conf /usr/local/etc/nginx/conf.d/
```

FreeBSD 的 `nginx.conf` 預設**不會** include conf.d。請編輯 `/usr/local/etc/nginx/nginx.conf`，在 `http { }` 內加上 `include conf.d/*.conf;`，並把內建的 `server { }` 整段註解掉，然後執行：

```sh
sysrc nginx_enable=YES
nginx -t && service nginx start
```

- rc.d 腳本以 `www` 使用者執行，可在 `/etc/rc.conf` 用 `booking_dir`／`booking_user` 覆寫。
- 腳本裡的 `REQUIRE: mysql` 假設 MariaDB 與預約系統在同一台機器。如果資料庫在別台，請拿掉 `mysql`，否則開機時會一直等待一個不存在的服務。
- 日誌在 `/var/log/messages`。

---

## 維運：改了什麼要做什麼

| 改了什麼                     | 要做的事                                                              |
|------------------------------|-----------------------------------------------------------------------|
| `app/` 底下的 Python 程式    | **重啟服務**：`nssm restart Booking`／`systemctl restart booking`／`service booking restart` |
| `static/` 底下的 HTML/JS/CSS | 不用重啟，瀏覽器重新整理即可                                          |
| nginx 設定檔                 | `nginx -t` 檢查後 `nginx -s reload`（Linux/BSD 用 `systemctl`／`service` reload） |
| `.env`                       | 重啟 Booking 服務                                                     |

**除錯原則**：改了卻沒反應時，先開瀏覽器 F12 → Network，點開請求看 Response。

- Response 還是舊格式 → 後端還在跑舊程式碼，表示服務沒重啟，或改到別的副本。
- Response 正確但畫面不對 → 問題在前端，或是瀏覽器快取。

**錯誤碼速查**：

| 錯誤                | 意思                                                         |
|---------------------|--------------------------------------------------------------|
| 拒絕連線            | nginx 沒在執行                                               |
| 502 Bad Gateway     | nginx 正常，但 uvicorn 沒在執行，或 8001 位址不對            |
| 503                 | 觸發速率限制，或 `ratelimit.conf` 沒被 include               |
| 403                 | 被 nginx 的 allow/deny 擋下（例如從外網開庫存頁）            |
| 月曆全空            | API 正常但 `available` 回傳空陣列，通常是下個月班表還沒排或還沒開放預約 |

## 驗證清單

- `/` → 預約首頁，月曆上有可點的日期
- `/health` → `{"status":"ok"}`
- 走一次完整流程：預約 → 查詢 → 取消
- 從**診所外網**開 `/inventory.html` → 應該被 403 擋下；從內網開要能進入。nginx 設定裡的 `allow 192.168.0.0/24` 要改成該診所實際的內網網段。

## 功能備註

### 初診線上預約

- 查無正式病歷時，前端會彈出初診視窗，填寫姓名、生日（民國年月日）、聯絡電話。
- 資料寫入 `temp_patient`；`reserve.PatientKey` 存 `TempPatientKey`，`Source = '網路初診預約'`。
- 病人到診所報到時，由桌面端 `_first_visit_arrival` 轉成正式病歷。
- 初診**限一筆待報到預約**，避免報到轉正後留下孤兒預約，也防止有人灌爆名額。
- 正式病人的 `PatientKey` 與 `TempPatientKey` 流水號會撞號。所有查詢 `reserve` 的地方都必須透過 `utils.owner_condition()` 區分，不可以只寫 `PatientKey = %s`。

## 與 Docker 版的差異

- MariaDB 使用主機原生安裝，`DB_HOST=localhost`（原本是容器名稱 `mariadb`）。
- 靜態檔改由 nginx 提供；`main.py` 只有在 `SERVE_STATIC=1` 時才會 mount。
- 原 `backend/`（Django）與 `frontend/`（Vue）未納入此版本。
- 前後端同源、走同一個 nginx，CORS 其實已不需要；middleware 先保留，供開發期使用。
