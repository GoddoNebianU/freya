# 贡献指南

感谢你愿意改进 Freya。这是一个单用户、本地优先的小项目，改动尽量保持小而直接。

## 开始之前

- 先搜索现有 issue，避免重复。
- 较大的功能或结构改动，建议先开 issue 说明动机和方案。
- 安全问题请不要公开开 issue，直接通过 GitHub 私下联系维护者。

## 开发环境

需要 [Bun](https://bun.sh) 1.4+。

```bash
git clone <repo-url>
cd freya
bun install
bun dev
```

前端在 <http://localhost:5173>，API 在 <http://127.0.0.1:29000>，数据写入项目根目录的 `data.db`。

## 提交前检查

```bash
bun run typecheck
bun run build
```

如果改动涉及服务端字段或接口，请同步更新：

- `server/app.ts` 的清洗与路由
- `server/schema.ts` 的表结构
- `src/api.ts` 的类型
- `README.md` 的 API 与数据表

## 代码风格

- 使用 TypeScript，避免 `any`；外部输入先校验再使用。
- 前端状态集中在 `src/store.ts`，组件只做展示与交互。
- 复用 `src/index.css` 中的设计令牌，不引入新的 UI 框架。
- 服务端保持单进程、无外部依赖；新增依赖需要有明确理由。
- 注释只解释“为什么”，不复述代码。

## Pull Request

- 一个 PR 只做一件事，提交信息用简短的祈使句。
- 说明改了什么、为什么改，以及如何验证。
- 界面改动请附截图或录屏（明亮 / 黑暗模式各一张更好）。
- 不要提交 `data.db`、构建产物或个人数据。

## 许可证

提交贡献即表示你同意以 [MIT](./LICENSE) 许可证发布这些代码。
