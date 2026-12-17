# xAI Grok Imagine

用 xAI 官方接口（Grok Imagine）在 [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) 中生成和编辑图片，支持 1K / 2K 分辨率、多种画幅比例（`1:1` 到 `21:9`）、`low` / `medium` / `auto` 质量档，以及最多 5 张参考图编辑。

## 安装插件

在 OhMyGame 界面打开 **Plugins › Discover** 搜索安装，或在命令行运行：

```bash
omg plugin add jinp0830/xai-grok-images
```

## 配置 API Key

在 [xAI 控制台](https://console.x.ai/) 创建 API Key（形如 `xai-…`），然后在 OhMyGame 的 **Settings › Providers**（或插件设置抽屉）填入，或通过 CLI 配置：

```bash
omg plugin config xai-grok-images apiKey <你的-xAI-API-Key>
```

密钥仅保存在本机凭据库中，且引擎只会将其注入发往 `api.x.ai` 的请求头，插件代码本身无法读取明文密钥。

## 使用方法

在项目目录下，既可以通过统一的 `omg gen image`（也会自动出现在画布模型列表与 `omg models image` 中），也可以直接调用插件命令：

```bash
# 通过统一生图命令生成图片
omg gen image "A 16:9 cyberpunk city nightscape" \
  --model xai-grok-images/grok-imagine-image-2.0 \
  --aspect-ratio 16:9 \
  --resolution 1K

# 带参考图编辑（最多 5 张项目内图片）
omg gen image "Restyle into a watercolor illustration" \
  --model xai-grok-images/grok-imagine-image-2.0 \
  --images reference.png \
  --aspect-ratio 3:2 \
  --resolution 2K \
  --options '{"quality":"medium"}'

# 或直接调用插件子命令
omg xai-grok-images image "A clean studio product photo on white" \
  --aspect-ratio 1:1 \
  --quality low
```

也可以把它设为项目或全局默认生图模型：

```bash
omg project models image xai-grok-images/grok-imagine-image-2.0
```

## 开发与发布

- 校验插件：`omg plugin check .`
- 本地联调：`omg plugin dev .`（修改文件自动热重载）
- 发布新版本：提高 `omg-plugin.json` 中的 `version` 后运行 `omg plugin publish .`，或创建带 `<name>-<version>.tar.gz` 附件的 GitHub Release `v<version>`（确保仓库带有 `ohmygame-plugin` topic）。
