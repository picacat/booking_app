# 網路預約掛號系統（nginx + FastAPI + HTML/JS/CSS）

去 Docker 化版本。架構：

```
瀏覽器 ──► nginx (port 80)
              ├─ /            → static/ 靜態檔（index.html、main.js、css/）
              └─ /api/、/docs → 反向代理 → uvicorn (127.0.0.1:8001) → FastAPI → MariaDB (pymedical)
```

## 目錄結構

```
booking_app/
├── app/                 # FastAPI 程式
│   ├── main.py          # 進入點（正式環境不掛靜態檔）
│   ├── db.py            # MariaDB 連線池
│   ├── utils.py
│   └── routes/          # 9 個 API 路由（booking、available、shifts…）
├── static/              # 前端（nginx 直接服務）
├── deploy/              # 各平台部署檔
│   ├── nginx/           # booking-{debian,freebsd,windows}.conf
│   ├── debian/booking.service
│   ├── freebsd/booking
│   └── windows/start_booking.bat
├── .env.example         # 複製成 .env 後填入資料庫密碼
└── requirements.txt
```

## 共同步驟（三平台皆同）

1. 把整個 `booking_app/` 放到部署位置：
   - Debian：`/opt/booking_app`
   - FreeBSD：`/usr/local/www/booking_app`
   - Windows：`C:\booking_app`
   （要放別處也可以，記得同步改 nginx 設定與服務檔內的路徑。）
2. 建立虛擬環境並安裝套件：
   ```
   python3 -m venv venv
   venv/bin/pip install -r requirements.txt        # Windows: venv\Scripts\pip
   ```
3. `cp .env.example .env`，填入 MariaDB 帳號密碼（主機原生 MariaDB，不再用容器）。
4. 開發時想跳過 nginx：`.env` 設 `SERVE_STATIC=1`，直接
   `venv/bin/uvicorn app.main:app --port 8001` 後開 http://localhost:8001。

## Debian / Linux

```sh
sudo apt install nginx
sudo cp deploy/nginx/booking-debian.conf /etc/nginx/sites-available/booking
sudo ln -s /etc/nginx/sites-available/booking /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default        # 若 80 埠被預設站台占用
sudo nginx -t && sudo systemctl reload nginx

sudo cp deploy/debian/booking.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now booking
```

## FreeBSD

```sh
pkg install nginx
cp deploy/nginx/booking-freebsd.conf /usr/local/etc/nginx/conf.d/booking.conf
# /usr/local/etc/nginx/nginx.conf 的 http{} 內確認有：include conf.d/*.conf;
sysrc nginx_enable=YES && service nginx start

cp deploy/freebsd/booking /usr/local/etc/rc.d/booking
chmod +x /usr/local/etc/rc.d/booking
sysrc booking_enable=YES
service booking start
```

rc.d 腳本預設以 `www` 使用者執行、程式放 `/usr/local/www/booking_app`，
可在 `/etc/rc.conf` 用 `booking_dir` / `booking_user` 覆寫。

## Windows 11

1. 下載 nginx for Windows（nginx.org），解壓到例如 `C:\nginx`。
2. 把 `deploy/nginx/booking-windows.conf` 複製到 `C:\nginx\conf\`，
   並在 `C:\nginx\conf\nginx.conf` 的 `http { }` 區塊內加一行：
   `include booking.conf;`（同時把預設的 `server { }` 區塊註解掉，避免 80 埠衝突）。
3. 啟動 nginx：在 `C:\nginx` 執行 `start nginx`；改設定後 `nginx -s reload`。
4. FastAPI 服務化（擇一）：
   - **NSSM（建議）**：下載 nssm.exe 後
     `nssm install Booking C:\booking_app\venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8001`，
     並在 NSSM 介面把「Startup directory」設為 `C:\booking_app`，之後 `nssm start Booking`。
   - **工作排程器**：建立「登入時／開機時」觸發的工作，執行 `deploy\windows\start_booking.bat`。
5. 防火牆記得開放 TCP 80（uvicorn 的 8001 只綁 127.0.0.1，不用開）。

## 驗證

- http://主機IP/ → 預約首頁
- http://主機IP/inventory.html → 庫存頁
- http://主機IP/health → `{"status":"ok"}`（經 nginx 代理）
- http://主機IP/docs → FastAPI 文件（正式環境可在 nginx 設定拿掉這段 location）

## 與 Docker 版的差異

- MariaDB 用主機原生安裝，`DB_HOST=localhost`（原本是容器名 `mariadb`）。
- 靜態檔改由 nginx 服務；`main.py` 只有在 `SERVE_STATIC=1` 時才 mount。
- 原 `backend/`（Django）與 `frontend/`（Vue）未納入此版本。
- CORS 其實已不需要（前後端同源、同一個 nginx），middleware 先保留供開發期使用。
