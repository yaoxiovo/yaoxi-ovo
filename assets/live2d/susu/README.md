# 涂山苏苏 Live2D 模型资源预留目录

此目录用于存放由 **Live2D Cubism Editor** 绑骨并导出的真实 `.moc3` 模型文件（`Export for Runtime` -> Cubism 4.x / 5.x Web SDK）。

## 待放入文件清单

将以下导出的模型文件放入 `/root/yaoxi-ovo/assets/live2d/susu/`：

1. `susu.moc3` — Cubism 模型二进制核心文件
2. `susu.model3.json` — 模型配置索引（可参考同目录下的 `susu.model3.json.template`）
3. `susu.physics3.json` — 头发、狐耳、大袖、红绳流苏与漂浮糖果物理配置（可选但推荐）
4. `textures/texture_00.png` — 导出的模型贴图集
5. `motions/` — 待机、点击、困倦动作文件（如 `idle.motion3.json`、`tap.motion3.json`、`sleepy.motion3.json`）

## 启用步骤

放入上述文件后，在 `index.html`（或 `/assets/live2d/susu-live2d-loader.js`）中启用配置：

```js
window.SUSU_LIVE2D_CONFIG = {
  enabled: true,
  modelJsonUrl: "/assets/live2d/susu/susu.model3.json"
};
```

启用后页面会自动通过 Live2D Cubism Web SDK 渲染 `#susu-live2d-canvas` 并隐藏原本的静态 CSS 占位层，同时保留现有的台词气泡、拖动、点击交互、30 秒闲置睡觉与移动端缩小/唤回功能。
