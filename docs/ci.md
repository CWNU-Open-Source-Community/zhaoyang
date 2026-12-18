# 朝阳 CI 门禁

[Build](../.github/workflows/build.yml) 在 PR 打开、重新打开、更新提交时运行，也检查合并队列（`merge_group`）和推送到 `main` 的提交。可在 Actions 手动运行。同一 PR 有新提交时会取消旧运行。

`main` 的必需状态检查应选 GitHub Actions 提供的 **`CI Gate`**，保留仓库原有的评审和保护规则。汇总任务只在以下三项全部成功时通过。失败、跳过或取消任何一项都不能通过。

| 检查 | 覆盖内容 |
| --- | --- |
| `Lint, audit and Node tests` | 运行 actionlint、Oxlint、npm 依赖审计和全量 Node 测试，重新构建教务与学习通采集脚本，核对仓库中的三份产物。 |
| `Web build and Chromium` | 构建 Vite 生产页面，用 Playwright 在手机和桌面尺寸下检查页面交互。使用本地数据与模拟原生桥。 |
| `android` | 校验 Gradle Wrapper JAR，构建内置 Web 资源，执行公开版 debug 构建、单元测试和 Android Lint，验证 APK 签名和内置首页、字体、公告来源及两份采集脚本。 |

[Oxlint 配置](../.oxlintrc.json) 将 `correctness` 和 `no-undef` 设为错误，其中未使用的变量、正则中的控制字符和字符串前后缀写法按警告处理。依赖审计发现 high 或 critical 漏洞时阻断合并，较低级别的告警仍会显示在日志中。

在 PR 的 Checks 中打开失败的任务查看日志。若失败时生成了浏览器截图或 Android 报告，可在本次运行的 Artifacts 中下载 `playwright-screenshots` 或 `android-reports`，保留 7 天。

修改工作流时请保持 `CI Gate` 名称唯一，新增必需任务要同时加入 `gate.needs` 和结果判断。

## 本地复现

使用 Node.js 22.12+，在仓库根目录运行。Linux 上需要同时安装 Chromium 系统依赖时，给安装命令添加 `--with-deps`。修改工作流时可用 `actionlint` 检查全部工作流。

```sh
npm ci
npm run lint
npm audit --audit-level=high
npm test
npm run build
npx playwright install --only-shell chromium
npm run test:ui
```

修改采集器源码后，运行以下命令更新生成文件，检查差异并随源码一同提交。

```sh
node scripts/build-academic-import.mjs
node scripts/build-learning-import.mjs
git diff -- public/import/ android/app/src/main/assets/
```

Android 需要 JDK 17、SDK Platform 36 和 Build Tools 36.0.0。Windows 可跳过 `chmod`，将 `./gradlew` 换成 `.\gradlew.bat`。

```sh
npm run build:android:web
cd android
chmod +x gradlew
./gradlew :app:assembleDebug :app:testDebugUnitTest :app:lintDebug -PpublicBuild=true --console=plain
```

公开构建必须保留 `-PpublicBuild=true`，避免打包本地校钉参数。可从 **Actions → Build → Artifacts → zhaoyang-debug** 下载调试 APK。构建和离线测试无法验证手机登录、蓝牙设备或真实结算，现场验证范围见 [Android 说明](../android/README.md)。
