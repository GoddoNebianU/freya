# Freya

[English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Bun](https://img.shields.io/badge/Bun-1.4-000000?logo=bun&logoColor=white)](https://bun.sh/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)

一个单用户笔记应用：分类 Tab + 可旋转的 3D 标签云，外加独立的待办列表。前端用 React 渲染，后端是 Bun 内置的 HTTP 服务与 SQLite，整套应用可以打包成一个不依赖运行时环境的单文件可执行程序。

数据全部保存在本地 SQLite 的 `data.db` 里，不读取配置文件，也不依赖任何外部服务。应用本身不做鉴权，适合放在反向代理后面自用。

![笔记页的 3D 标签云](screenshots/notes-tag-cloud.png)

![打开条目后的阅读视图](screenshots/note-detail.png)

![手机宽度下的标签云](screenshots/mobile.png)

## 功能

- **3D 标签云** — 条目以卡片形式悬浮在三维空间，相同标签自动连线；拖动旋转、滚轮缩放，点击卡片查看内容。
- **分类 Tab** — 分类不是独立实体，由条目的 `category` 字段动态生成；支持横向滚动与重命名整个分类。
- **浏览 / 编辑分离** — 点开条目默认是阅读模式，点「编辑」后才进入表单，避免误改。
- **待办列表** — 按「未完成 / 全部」筛选，支持截止日期与可选时间、备注、完成时间；未完成按截止时间排序并显示剩余天数，点开先看详情，再从详情进入编辑；已完成按完成时间倒序，不显示天数。
- **跟随系统主题** — 明亮 / 黑暗模式下页面、卡片和 3D 画布一起切换，不提供手动开关。
- **PWA** — 内置 Web App Manifest 与 Service Worker，可安装到桌面 / 主屏幕；离线时仍能打开外壳并查看最近一次加载的数据。
- **单文件可执行程序** — `bun run build:sea` 把前端 `dist/` 与后端一起编译进一个二进制，目标机器无需安装 Bun 或 Node。

首次启动且笔记为空时，会写入一组示例数据，方便直接看到界面效果；删除 `data.db` 即可重置。

## 技术栈

| 层次     | 选择                                                                 |
| -------- | -------------------------------------------------------------------- |
| 运行时   | [Bun](https://bun.sh) 1.4（`Bun.serve`、`bun:sqlite`、`bun build --compile`） |
| 前端     | React 19 + Vite 8                                                    |
| 语言     | TypeScript 7                                                         |
| 样式     | Tailwind CSS v4                                                      |
| 3D 渲染  | react-force-graph-3d + three.js + d3-force-3d                        |
| 状态管理 | Zustand                                                              |
| 存储     | SQLite（WAL 模式）                                                   |
| 离线能力 | Web App Manifest + Service Worker                                    |

## 快速开始

环境要求：**Bun 1.4+**（不再需要 Node.js）。

```bash
bun install
bun dev
```

- 前端：<http://localhost:5173>
- API：<http://127.0.0.1:29000>

`bun dev` 的 API 以 `--data-dir .` 启动，数据写在项目根目录的 `data.db`，不会碰用户目录里的正式数据。

### 生产运行（源码）

```bash
bun run build
bun start
```

打开 <http://127.0.0.1:29000>。源码运行时如果当前目录存在 `dist/`，服务会直接托管其中的静态资源。

### 单文件可执行程序

```bash
bun run build:sea                        # 当前平台
bun run build:sea -- --platform=linux --arch=arm64   # 交叉构建
```

产物输出到 `build/freya-<platform>-<arch>`，前端资源已内嵌。参数与 XDG 目录约定和 `freya` 命令一致。

## 命令行

```bash
freya [serve] [选项]              # 启动服务（serve 是默认子命令）
freya uninstall [-y]              # 删除数据与日志，保留程序本身
freya import-todos --from <db>    # 从旧版 todos.db 导入待办
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `--host <地址>` | `127.0.0.1` | 监听地址 |
| `--port <端口>` | `29000` | 监听端口 |
| `--data-dir <目录>` | `$XDG_DATA_HOME/freya`（即 `~/.local/share/freya`） | 数据目录，`data.db` 放在这里 |
| `--from <db>` | — | `import-todos` 的源数据库（旧版 `todos.db`） |
| `--replace` | — | `import-todos` 时清空目标待办再导入 |
| `-y, --yes` | — | 卸载时跳过交互确认 |

`import-todos` 会保留原 id、完成状态和创建时间；目标库里已经有待办时默认跳过，加 `--replace` 才会覆盖。

应用不读取配置文件，只有 XDG 环境变量（`XDG_DATA_HOME`、`XDG_STATE_HOME`）会影响默认目录。

## 数据与文件位置

```bash
$XDG_DATA_HOME/freya/data.db     # SQLite 数据（默认 ~/.local/share/freya）
$XDG_DATA_HOME/freya/data.db-wal
$XDG_DATA_HOME/freya/data.db-shm
$XDG_STATE_HOME/freya/           # 日志目录（由部署层写入）
```

数据表：

| 表 | 用途 |
| --- | --- |
| `entries` | 笔记：`id`、`category`、`title`、`tags`（JSON 数组）、`content` |
| `todos` | 待办：`id`、`title`、`course`、`due`、`done`、`note`、`created_at`、`completed_at` |
| `settings` | 键值设置，目前保存分类顺序 `category_order` |

`freya uninstall` 只删除上面两个目录中的 `data.db`、`data.db-wal`、`data.db-shm` 以及整个日志目录；可执行文件本身保留，systemd unit、反向代理等部署层文件一律不碰。卸载前请先停掉正在运行的服务。

## HTTP API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/data` | 返回全部笔记与分类顺序 |
| `POST` | `/api/entries` | 新建笔记 |
| `PATCH` | `/api/entries/:id` | 修改笔记 |
| `DELETE` | `/api/entries/:id` | 删除笔记 |
| `GET` | `/api/todos` | 返回全部待办 |
| `POST` | `/api/todos` | 新建待办 |
| `PATCH` | `/api/todos/:id` | 修改待办（含 `done`） |
| `DELETE` | `/api/todos/:id` | 删除待办 |
| `PUT` | `/api/category-order` | 保存分类顺序 |
| `PATCH` | `/api/categories` | 重命名分类（迁移该分类下所有笔记） |

请求与响应均为 JSON；校验失败返回 `{ "error": "..." }` 和对应的 `4xx` 状态码。

## 项目结构

```text
.
├── server/
│   ├── index.ts       # 入口
│   ├── cli.ts         # 子命令与参数解析
│   ├── app.ts         # Bun.serve 路由、静态资源托管
│   ├── schema.ts      # SQLite 表结构与迁移
│   └── seed.ts        # 首次启动的示例笔记
├── src/
│   ├── App.tsx        # 顶层布局、笔记编辑与分类重命名
│   ├── TodoView.tsx   # 待办页面
│   ├── Graph.tsx      # 3D 标签云
│   ├── store.ts       # Zustand 状态与 API 调用
│   ├── api.ts         # 前端 API 客户端与类型
│   └── colors.ts      # 标签配色
├── public/            # PWA manifest、Service Worker、图标
├── scripts/
│   └── build-sea.ts   # 单文件可执行程序构建脚本
└── data.db            # 本地开发数据（已 gitignore）
```

## 开发与检查

```bash
bun run typecheck   # tsc --noEmit
bun run build       # vite build
```

- 界面文案为简体中文；新增文案请保持语气一致。
- 颜色、间距和圆角优先复用 `src/index.css` 中的设计令牌与 Tailwind 工具类。
- 服务端输入会做长度与格式清洗；新增字段时同步更新 `server/app.ts`、`src/api.ts` 和 README 中的数据表。
- 不引入新的运行时依赖，除非确有必要；应用刻意保持单进程、无外部服务。

## 部署

应用只监听本机、不做鉴权，推荐放在带 TLS 和访问控制的反向代理后面：

```caddyfile
notes.example.com {
    basic_auth {
        me $2a$14$<bcrypt-hash>
    }
    reverse_proxy 127.0.0.1:29000
}
```

systemd user unit 示例：

```ini
[Unit]
Description=Freya

[Service]
ExecStart=%h/.local/bin/freya
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now freya.service
loginctl enable-linger "$USER"   # 未登录时也保持运行
```

PWA 安装、Service Worker 和离线能力要求 HTTPS（或 `localhost`）。

## 设计取舍

- **单用户**：没有账号、权限和协作，数据库就是一个文件，备份即复制。
- **无同步**：不内置多端同步；需要的话可以自行同步 `data.db` 或用外部工具。
- **无配置**：所有运行时参数走命令行，部署细节留在仓库之外。
- **前后端同源**：生产环境由 Bun 同时提供 API 和静态资源，不需要额外的静态服务器。

## 贡献

欢迎 issue 和 pull request。提交前请先跑一遍 `bun run typecheck` 与 `bun run build`，并阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

[MIT](./LICENSE) © 2026 GoddoNebianU
