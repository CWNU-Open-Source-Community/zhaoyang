# 朝阳 · Zhaoyang

面向西华师范大学的学生校园应用。把校园卡、课表、学习待办和公告放进同一套界面，Android 安装包与网页 Demo 共用前端。由学生社区独立开发。

## 页面预览

以下为网页 Demo 的电脑截图，保留提供的原始 PNG 与手机外框；点击图片可查看原图。连接、导入和缓存状态以截图时为准。

<table>
  <tr><th>朝阳码</th><th>课表</th><th>学习</th></tr>
  <tr>
    <td><a href="docs/screenshots/campus.png"><img src="docs/screenshots/campus.png" width="240" alt="朝阳码：校园卡和生活服务" /></a></td>
    <td><a href="docs/screenshots/timetable.png"><img src="docs/screenshots/timetable.png" width="240" alt="课表：导入入口" /></a></td>
    <td><a href="docs/screenshots/learning.png"><img src="docs/screenshots/learning.png" width="240" alt="学习：学习通待办" /></a></td>
  </tr>
  <tr><th>公告</th><th>我的</th><th></th></tr>
  <tr>
    <td><a href="docs/screenshots/notices.png"><img src="docs/screenshots/notices.png" width="240" alt="公告：教务处和自选学院通知" /></a></td>
    <td><a href="docs/screenshots/profile.png"><img src="docs/screenshots/profile.png" width="240" alt="我的：账户与校园资料" /></a></td>
    <td></td>
  </tr>
</table>

界面使用米色、绛红与麦金配色、原创 SVG 物件图标，字体为随包提供的 **思源宋体（Source Han Serif CN）**，无需手机或电脑预装。

## 当前功能

| 页面 | Android 当前行为 |
| --- | --- |
| 朝阳码 | 在应用内完成学校登录，保存本机会话、读取本人身份与校园卡余额；出示码、账单、电费及办理入口进入应用内官方网页。 |
| 课表 | 官方门户 / WebVPN 登录后读取所选学期，预览并确认导入；支持周课表、课程详情、隐藏课程和离线查看。 |
| 学习 | 登录学习通后同步可见课程的作业与提交状态，读取官方页面提供的截止时间；点击作业进入原页面。考试、成绩、学分仍为标明的示例。 |
| 公告 | 读取教务处与自选学院公开栏目，支持搜索、收藏、刷新和应用内查看原文。 |
| 我的 | 管理学校、教务与学习通连接，校历、SCSWiki、阅读字号和行距设置。 |
| 生活服务 | 校钉账号、项目余额、设备扫码和 BLE 用水流程；海乐打开应用内官方 H5。校钉开停水及结算仍待设备旁实测。 |

网页 Demo 还保留本机 Node 接口联调能力。网页端曾验证的组合二维码、电费查询和海乐短信登录，并未全部迁移为 Android 原生接口；安装包中的对应官方网页入口与本机联调能力分别维护。

## 运行网页

需要 Node.js 22.12+。

```sh
npm ci
npm run dev
```

打开 `http://127.0.0.1:5178/`。开发连接层只监听本机地址。静态构建使用 `npm run build`。

部分平台联调需要维护者自己的客户端配置，可复制 `.env.example` 为 `.env.local` 后填写。空配置不影响界面预览；相关真实请求会提示配置缺失。账号密码、验证码和登录态不要放进配置示例或仓库。

## 构建 Android

需要 JDK 17、Android SDK Platform 36 / Build Tools 36.0.0。最低 Android 6.0（API 23）。

```sh
npm ci
npm run build:android:web
cd android
./gradlew :app:assembleDebug -PpublicBuild=true
```

Windows 将 `./gradlew` 换成 `.\gradlew.bat`。SDK 路径通过 `ANDROID_HOME` 或本机 `android/local.properties` 配置。

产物：`android/app/build/outputs/apk/debug/app-debug.apk`。安装包内置页面和字体，不依赖电脑开发服务器。应用显示名为「朝阳」，当前版本 `0.7`；为保留已有安装数据，applicationId 沿用 `cn.cwnu.campus.loginverify`。覆盖升级还需使用相同签名。

公开构建必须带 `-PpublicBuild=true`，强制排除本机校钉客户端参数。维护者可按 `android/xiaoding.local.properties.example` 在本地提供有权使用的配置，再单独构建；这类配置及安装包不上传公开仓库。公开包中的校钉账号功能会提示缺少配置。

登录 GitHub，打开 [Build 工作流](https://github.com/CWNU-Open-Source-Community/zhaoyang/actions/workflows/build.yml)，选择最近一次成功的主分支运行，在 **Artifacts** 下载 **zhaoyang-debug**，解压后得到 `app-debug.apk`。这是开发阶段的公开配置 debug 构建，不是正式发行版。若产物已过期或暂不可用，可按上方步骤自行构建。

## 结构

```text
src/         React 页面、图标、字体、原生桥调用
android/     Kotlin 宿主、登录 WebView、Room、校钉 BLE
academic/    教务课表采集
learning/    学习通课程与作业采集
server/      网页 Demo 的本机连接层、公告来源
shared/      共用数据格式与校验
scripts/     网页与 Android 资源构建
docs/        页面截图
```

Android 本地界面通过限定来源的消息桥调用原生功能；官方远程网页使用独立且无桥的 WebView。学校及校钉会话保存在本机加密存储，课表和作业保存到 Room。详见 [Android 构建与接入说明](android/README.md)。

## 验证

提交 PR 前可按 [CI 门禁与本地复现](docs/ci.md) 检查。运行 `npm run lint` 检查源码，`npm test` 运行全部 Node 测试。网页交互测试在 `npm run build` 后运行 `npm run test:ui`，首次使用需安装 Playwright 的 Chromium。浏览器使用本地测试数据和模拟原生桥。

按模块排查时可单独运行以下命令。

```sh
npm run test:native
npm run test:campus
npm run test:notices
npm run test:life
npm run test:xiaoding
cd android
./gradlew :app:testDebugUnitTest :app:lintDebug -PpublicBuild=true
```

0.7 已完成网页构建、两种 Android 配置构建、51 项 Android 单元测试及公开配置 lint。旧版本已在手机验证校钉账号登录、余额和会话恢复；本次统一界面的 APK 尚未安装到手机复测。真实设备旁的开停水、扣费结算和中断恢复仍待现场验证。

## 字体与第三方资源

思源宋体来自 [Adobe Source Han Serif](https://github.com/adobe-fonts/source-han-serif)，采用 SIL Open Font License 1.1，随仓库保留 [字体许可](public/fonts/OFL-SourceHanSerif.txt) 与 [来源记录](public/fonts/SOURCE.md)。其他依赖的许可证以各自项目为准。
