# Qwerty Learner 个人版

基于 [RealKai42/qwerty-learner](https://github.com/RealKai42/qwerty-learner) 修改，保留 GPL-3.0 许可。电脑和手机首页都使用原版的打字练习，手机可以唤起触屏键盘。顶部「我的词本」提供 TXT 导入、词条补充、听写和错词复习。

TXT 每行一个英文单词或短语，可用制表符附上已有的中文释义。每批最多 300 条。内置词库缺失的资料会尝试从 Free Dictionary API 查询，无法核实的项目保留空白供编辑。中文谐音是根据音标生成的近似提示。个人词本发音使用浏览器的英语语音。

## 开发与发布

使用 Node 24、pnpm 11，运行 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm dev`、`pnpm test:personal`。GitHub Pages 发布来源选择 GitHub Actions。发布工作流会测试、构建并上传 `build`，同时处理项目子路径。

## Supabase 同步

在专用 Supabase 项目中运行 `supabase/migrations/20261126000000_personal_learning.sql`，并在 Authentication 中为个人账号设置登录。GitHub Actions 的仓库变量使用 `SUPABASE_URL` 和 `SUPABASE_PUBLISHABLE_KEY`。本地可通过 `.env.example` 的变量配置。前端只使用可发布密钥。

已登录账号同步个人词本与该词本的作答记录。数据库按照登录账号隔离数据。原版内置词库的练习记录仍由原应用保存在本机。
