# 《用户隐私保护指引》配置草稿

微信公众平台 → 设置 → 服务内容声明 → 用户隐私保护指引。以下内容按本小程序实际调用的接口整理，正式提交前请按后台当前模板逐项核对，并把「联系方式」替换为真实邮箱。

## 收集的信息

| 信息类型 | 对应接口 / 组件 | 用途 | 处理方式 |
|---|---|---|---|
| 相册（仅选择） | `wx.chooseMedia`（image / video） | 选择旅行照片或视频，加入对应城市旅程 | 复制到小程序本地用户目录，不上传服务器 |
| 摄像头 | `wx.chooseMedia`（camera） | 拍摄旅行照片或视频 | 同上 |
| 麦克风 | `wx.chooseMedia`（video, camera） | 拍摄短视频时采集声音 | 随视频保存在本机，不上传服务器 |
| 相册（仅写入） | `wx.saveImageToPhotosAlbum`、`wx.saveVideoToPhotosAlbum` | 保存旅行海报、年度/月度回顾或旅程媒体到手机相册 | 仅在你点击保存时写入，不上传服务器 |
| 选中的文件 | `wx.chooseMessageFile` | 从聊天选择星球手账备份 JSON 进行恢复 | 仅在本机解析，不上传服务器 |
| 剪切板 | `wx.setClipboardData` | 文件分享不可用时，把备份内容复制到剪贴板 | 仅在你确认复制时写入，不上传服务器 |
| 昵称、头像 | `<button open-type="chooseAvatar">`、`<input type="nickname">` | 在「我的」和旅行护照中本地展示 | 只保存在本机，不上传服务器 |

## 收集目的与必要性

- 照片、视频、备份文件、昵称与头像仅用于你主动发起的旅行手账记录、海报生成、备份恢复和个人资料展示；头像通过 `<button open-type="chooseAvatar">`、昵称通过 `<input type="nickname">` 获取。
- 不收集手机号、位置、通讯录、设备标识或行为分析数据。
- 不接入广告、统计或第三方 SDK；所有媒体与旅程数据默认只保存在本机。

## 保存期限与删除

- 旅程记录保存在微信本地缓存，媒体文件保存在小程序本地用户目录。
- 删除照片、视频或整段旅程时同步删除对应本地文件；清除小程序或卸载微信会删除本地数据。
- 备份 JSON 由你主动导出并发送到所选聊天，本小程序不保留服务器副本。

## 第三方共享

不向任何第三方共享、转让或公开披露上述信息。

## 联系方式

- 开发者：待填写
- 联系邮箱：待填写（建议使用长期可用的邮箱）

## 相关代码位置

- 全局隐私监听：`miniprogram/app.js`
- 隐私弹窗组件：`miniprogram/components/privacy-gate/`
- 隐私错误识别与预检：`miniprogram/utils/privacy.js`
- 应用内隐私说明：`miniprogram/pages/privacy/index.wxml`
- 上线检查清单：`docs/release-checklist.md`
