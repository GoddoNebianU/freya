# Freya

单用户笔记应用：分类 Tab + 3D 标签云。条目以卡片云呈现，相同标签自动连线，拖动可旋转视角。

分类不是独立实体，由条目的 `category` 字段动态生成；点开条目默认是浏览模式，点“编辑”后可修改分类、标题、标签和内容。点顶部分类右侧的 ✎ 可重命名整个分类（等价于 `UPDATE entries SET category = 新分类 WHERE category = 旧分类`），改名后该分类下的所有条目一起迁移。顶部分类标签不支持拖动排序，分类较多时可直接横向滚动（显示细滚动条）。分类顺序由 SQLite 的 `settings` 表（`category_order`）决定，新分类自动追加到末尾。

## 命令行

```bash
freya [serve] [选项]      # 启动服务（serve 是默认子命令）
freya uninstall [-y]     # 删除数据与日志，保留程序本身
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `--host <地址>` | `127.0.0.1` | 监听地址 |
| `--port <端口>` | `29000` | 监听端口 |
| `--data-dir <目录>` | `$XDG_DATA_HOME/freya`（即 `~/.local/share/freya`） | 数据目录，`data.db` 放在这里 |
| `-y, --yes` | — | 卸载时跳过交互确认 |

应用不读取配置文件，只有 XDG 环境变量（`XDG_DATA_HOME`、`XDG_STATE_HOME`）会影响默认目录。
鉴权、反向代理、TLS 都不在应用内，属于外部部署层（见下文“部署”）。

## 开发

```bash
bun install
bun dev         # 前端 http://localhost:5173，API http://127.0.0.1:29000
```

`bun dev` 的 API 以 `--data-dir .` 启动，数据写在项目根目录的 `data.db`，不会碰用户目录里的正式数据。

## 生产（源码运行）

```bash
bun run build
bun start       # http://127.0.0.1:29000
```

源码运行时如果当前目录存在 `dist/` 就直接托管静态资源；数据默认在 XDG 数据目录，
也可以显式指定：`bun server/index.ts --port 3000 --data-dir ./data`。

需要 Bun 1.4+（`bun --watch` 运行 TypeScript、内置 `node:sqlite`）。
`bun run build:sea` 打包单文件可执行程序时仍然依赖 Node 24+。

## 单文件可执行程序

`bun run build:sea` 会把前端 `dist/` 和后端一起打进一个 node 可执行文件，目标机器无需安装 Node：

```bash
bun run build:sea                  # 当前平台
bun run build:sea -- --arch=arm64  # 交叉构建 Linux arm64（自动下载同版本 node 二进制并缓存到 .cache/）
```

产物是 `build/freya-<platform>-<arch>`，静态资源已内嵌，参数和 XDG 目录约定与 `freya` 命令一致。

## 文件位置与卸载

```bash
$XDG_DATA_HOME/freya/data.db          # SQLite 数据（默认 ~/.local/share/freya）
$XDG_STATE_HOME/freya/                # 日志（默认 ~/.local/state/freya，由部署层写入）
```

`freya uninstall` 只删除上面两者：`data.db`、`data.db-wal`、`data.db-shm` 以及整个日志目录；
可执行文件本身保留，systemd unit、Caddy 配置、Cloudflare Tunnel 等部署层文件一律不碰。

```bash
freya uninstall          # 交互确认
freya uninstall --yes    # 非交互（CI/脚本）
```

卸载前先停掉正在运行的服务（如 `systemctl --user stop freya.service`），否则删掉的是进程仍在使用的数据库文件。
要彻底撤掉部署层，需自行 `systemctl --user disable --now freya.service caddy.service`
并删除对应的 unit / Caddy 站点文件。

## 部署（可选，位于仓库外）

仓库不包含 Caddyfile、systemd unit 或部署脚本——这些都属于“怎么部署”这一层，放在项目之外。
在本机上部署脚本位于 `~/ops/freya/deploy.sh`，它负责：

- 在 `~/Code/freya` 里构建 SEA，安装二进制到 `~/.local/bin/freya`（上一版保留为 `.prev`）；
- 写 systemd unit：`~/.config/systemd/user/freya.service`、`~/.config/systemd/user/caddy.service`；
- 写 Caddy 站点：`~/.config/caddy/sites/freya.caddy`，并在 `~/.config/caddy/Caddyfile` 里挂 `import sites/*.caddy`；
- 首次部署或轮换凭据时用 `caddy hash-password` 生成 Basic Auth hash（磁盘上只有 hash）；
- 健康检查（应用 `29000` 返回 `200`、入口 `29001` 返回 `401`），失败回滚 `freya.prev`。

```bash
~/ops/freya/deploy.sh                # 构建 → 安装 → 重启
~/ops/freya/deploy.sh --skip-build   # 复用已有产物
BASIC_AUTH_USER=me BASIC_AUTH_PASSWORD=secret ~/ops/freya/deploy.sh  # 首部署 / 轮换凭据
```

本机当前的运行形态：

| 项目 | 值 |
| --- | --- |
| 公网地址 | `https://note.goddonebianu.me`（Cloudflare Tunnel，HTTPS） |
| 内网地址 | `http://192.168.3.50:29001`（Caddy 入口，仅局域网；Tunnel 也指向这里） |
| 应用监听 | `http://127.0.0.1:29000`（仅本机，不鉴权） |
| 主机 | `claw@192.168.3.50`（orangepi5pro，Linux arm64） |
| 运行方式 | systemd --user `freya.service`（SEA）+ `caddy.service`（Basic Auth 反代）；系统服务 `cloudflared.service` 提供 Tunnel |
| 可执行文件 | `~/.local/bin/freya`（上一版 `freya.prev`） |
| 数据 | `~/.local/share/freya/data.db` |
| 日志 | `~/.local/state/freya/server.log`、`~/.local/state/caddy/caddy.log` |
| 部署层 | `~/ops/freya/deploy.sh`、`~/.config/systemd/user/`、`~/.config/caddy/` |

手动操作：

```bash
systemctl --user status freya.service caddy.service
systemctl --user restart freya.service
systemctl --user restart caddy.service
tail -f ~/.local/state/freya/server.log
tail -f ~/.local/state/caddy/caddy.log
```

- 这台机器的 journald 不收集 user unit 输出，所以 unit 里用 `StandardOutput=append:` 落文件。
- 首次使用 systemd user 服务还需 `loginctl enable-linger $USER`（部署脚本会自动尝试）。
- PWA 安装、Service Worker、离线能力都需要 HTTPS，只能用 `https://note.goddonebianu.me`；
  `http://192.168.3.50:29001` 不是安全上下文，只能浏览。
- 域名 A/AAAA 指向 Cloudflare 边缘（如 `104.21.63.123` / `172.67.170.172`）。本机 IPv6 出口不通，
  走 IPv6 会连接失败，浏览器会自动回退 IPv4。
- 国内网络直连 Cloudflare 可能不稳定；打不开时先排查本地网络/代理，再看服务端。
- 服务端自检（入口无凭据 `401`、有凭据 `200`；应用本身只监听本机，直接访问 `200`）：

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://note.goddonebianu.me/
curl -sS -u '用户名:密码' -o /dev/null -w '%{http_code}\n' https://note.goddonebianu.me/
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:29000/
```

## 访问控制

应用本身不做鉴权，由部署层负责。本机的做法是 Caddy 在 `0.0.0.0:29001` 上统一处理：

- `~/.config/caddy/sites/freya.caddy` 里只有 `basic_auth` 和 `reverse_proxy 127.0.0.1:29000`；
  站点文件通过 `~/.config/caddy/Caddyfile` 的 `import sites/*.caddy` 挂载，同一实例也服务其他站点。
- 密码只以 bcrypt hash 形式保存；轮换凭据重新跑一次带 `BASIC_AUTH_USER` / `BASIC_AUTH_PASSWORD` 的部署脚本。
- 开发环境（`bun dev` / `bun start`）没有鉴权，直接访问 `127.0.0.1:29000`。

## PWA（可安装 / 离线）

前端已内置 Web App Manifest 与 Service Worker（`public/`），部署后即可安装为 standalone 应用：

- 桌面 / Android Chrome、Edge：地址栏右侧「安装」图标，或菜单 → 应用 → 安装此站点。
- iOS Safari：分享 → 添加到主屏幕（使用 `apple-touch-icon`，以 standalone 模式打开）。

安装与 Service Worker 要求 HTTPS（或 localhost）。直接访问 `http://192.168.3.50:29001` 不是安全上下文，
只能正常浏览、无法安装或离线；请使用 Cloudflare Tunnel 的 HTTPS 域名 `https://note.goddonebianu.me` 访问。

离线行为：应用外壳、图标和最近一次 `/api/data` 会被缓存，断网时仍可打开并查看上次加载的条目；
新增、编辑、删除等写操作需要联网。静态资源使用 stale-while-revalidate，导航与 `/api/data` 使用
network-first，联网时始终取最新内容。重新部署后正常打开一次即可更新缓存（`public/sw.js` 的策略
有变化时递增其中的 `VERSION`，旧缓存会在激活时清理）。
