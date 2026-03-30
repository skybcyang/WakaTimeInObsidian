# WakaTime in Obsidian

一款类似 WakaTime 的 Obsidian 插件，在后台自动追踪你在 Vault 中的活动，并支持通过 Markdown 代码块嵌入统计卡片。

## 功能特性

- 🔒 **完全本地**：数据存储在本地 SQLite 数据库，不上传云端
- 📊 **自动追踪**：后台记录文档查看、编辑时长、字符变化量
- 🎨 **可视化卡片**：支持多种统计视图，自动适配柱状图/热力图
- ⚡ **实时刷新**：今日活动卡片每 30 秒自动更新
- 🔒 **隐私优先**：只记录文件路径和时长，不读取文档内容

## 安装

1. 将以下文件复制到你的 Vault 目录：
   ```
   <vault>/.obsidian/plugins/wakatime-in-obsidian/
   ├── main.js
   ├── manifest.json
   ├── styles.css
   └── sql-wasm.wasm
   ```

2. 重启 Obsidian
3. 进入 **设置 → 第三方插件**，关闭安全模式
4. 启用 **WakaTime in Obsidian**

## 使用方法

在任意 Markdown 文件中插入代码块：

### 今日活动
````markdown
```wakatime
view: today
```
````

显示今日活跃时长、打开/编辑文件数、字符增删量、每日目标进度，以及今日访问的文件列表（最多 20 个）。

### 时间范围统计
````markdown
```wakatime
view: range
days: 30
```
````

- **≤ 30 天**：显示柱状图，精确展示每日数据
- **> 30 天**：显示 GitHub 风格热力图，适合看长期趋势

### 总览摘要
````markdown
```wakatime
view: summary
```
````

显示今日概览和历史累计最活跃的文件 TOP5。

## 视图类型

| 视图 | 说明 | 自动刷新 |
|------|------|---------|
| `today` | 今日详细活动 | ✅ 每 30 秒 |
| `range` | 指定天数范围统计 | ❌ |
| `summary` | 总览摘要 | ❌ |

## 配置选项

在 **设置 → WakaTime in Obsidian** 中可配置：

| 选项 | 说明 | 默认值 |
|------|------|--------|
| 启用追踪 | 开启/暂停活动追踪 | 开启 |
| 每日目标 | 每日活跃时间目标（分钟） | 60 |
| 心跳间隔 | 记录活跃状态的间隔（秒） | 30 |
| 空闲超时 | 多久无操作后暂停计时（分钟） | 5 |
| 排除路径 | 不追踪的文件路径前缀 | Templates/, Archive/ |
| 数据保留 | 原始事件保留天数 | 365 |

## 数据存储

所有数据保存在本地：
- **数据库**：`<vault>/.obsidian/plugins/wakatime-in-obsidian/stats.db`
- **格式**：SQLite（通过 sql.js）
- **隐私**：数据完全本地，不上传任何服务器

## 热力图说明

当 `days > 30` 时，插件会显示 GitHub 风格的贡献热力图：

- **横向**：时间轴（周）
- **纵向**：星期（日-六）
- **颜色深浅**：表示活跃时长（无 → 淡 → 中 → 深 → 最深）
- **悬停**：显示具体日期和活跃时长

## 隐私说明

- ✅ 记录：文件路径、活跃时长、字符变化量
- ❌ 不记录：文档正文内容、具体编辑内容

## 技术栈

- TypeScript + Obsidian Plugin API
- sql.js（SQLite WebAssembly）
- Chart.js（图表渲染）

## License

MIT
