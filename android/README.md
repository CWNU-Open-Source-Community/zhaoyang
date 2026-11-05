# 西华师大校园 · Android

应用显示名「朝阳」，版本 `0.7`（versionCode 7）。APK 主界面直接使用已确认的 React 五页：朝阳码、课表、学习、公告、我的。Kotlin/Room 保留校园卡认证、课表导入、学习通同步、校钉账号和 BLE 功能，作为前端打开的原生页面；返回后继续同一个 React 页面。applicationId、Keystore 别名及 Room 数据库沿用旧版，可覆盖安装。

## React 主界面与原生连接

在项目根目录运行 `npm run build:android:web`，将 Vite 相对路径产物打包到 `app/src/main/assets/web/`。APK 不需要电脑开发服务器。主入口为 `https://appassets.androidplatform.net/assets/web/index.html`，由 WebViewAssetLoader 本地提供；字体随包离线加载。

`ChaoyangNative.postMessage` 只注入精确的可信本地 HTTPS origin。回调再次核对顶层 frame、origin 和入口文档。主 WebView 禁止远程请求、iframe、file/content、混合内容及任意导航，CSP 的 connect-src 为 none。没有 addJavascriptInterface 回退；系统 WebView 不支持限定源消息时提示更新。

请求为 `{id,method,params}`；回复通过 `chaoyang-native-message` CustomEvent 提供 `{id,ok,result}` 或 `{id,ok:false,error}`，数据更新事件为 `{event:'state',data}`。固定方法包括 getState、校园卡登录/刷新/退出、课表导入/清除、学习通同步/清除、生活与海乐入口、按 Room 键打开作业、公告来源与列表、校园码/账单/电费/指定官方服务、允许域名的资料页。不提供任意 fetch、文件访问、JS 执行、令牌读取或用水交易方法。

getState 只输出身份显示信息、脱敏学号、余额、Room 课表和学习作业文字；学习任务的签名 URL、enc/cpi、Cookie 和 token 均留在原生。前端以账户哈希和课程/作业 ID 请求打开本机记录。学习视图的 task.url 为 null，不使用网页导入文件验证器重新验证这些原生视图数据。

校园码进入官方 `/plat/pay`，账单进入官方 `/campus-card/billing/list`；电费和其他服务按学校固定 getAllApps 目录的 appCode 精确匹配。官方页使用独立且没有原生桥的 WebView；校园会话只在精确学校 bootstrap 文档中恢复。学校公告和 SCSWiki 资料也在应用内无桥页面打开，可返回原来的五页界面。官方页面的支付/充值/挂失等行为仍由用户在学校页面操作，本轮未执行这些行为。

公告由原生按打包的学校固定来源直连公开 HTTPS 栏目、解析最近两页；跳转不得离开同一学校主机。前端保留上次成功列表，来源失败时显示可重试状态，不依赖 localhost。

校钉连接参数从不跟踪的 `xiaoding.local.properties` 注入 BuildConfig。参考 `xiaoding.local.properties.example` 配置获得许可的客户端参数：`XIAODING_AES_KEY`、`XIAODING_AES_IV`、`XIAODING_CLIENT_SECRET`；公开源码没有固定 AES/clientSecret 值。缺配置的构建可打开主界面，校钉账号页显示配置提示。用户密码、验证码不保存。

公开构建使用 `./gradlew :app:assembleDebug -PpublicBuild=true`，强制忽略本机 `xiaoding.local.properties`，将所有校钉客户端参数置空。CI 和公开发布必须加此参数；本机已配置版本单独保留，不上传到公开仓库或 Releases。

## 生活：校钉账号、扫码、开停水与结算

1. 在「生活」使用本人的校钉手机号和密码或短信码登录。短信仅在点击后发送，至少间隔 60 秒；登录须手动完成官方拼图验证。拼图以官方原图/透明滑块显示，由用户拖动，不自动识别或绕过验证码。平台确认登录后才保存 token 与身份；密码、短信码和验证码图片不保存。
2. 选择自己的学校项目，读取本人钱包和本项目可用余额。会话与用水记录分别经 Android Keystore AES-GCM 加密写入私有 noBackup 目录，独立于学校和海乐会话。网页与 APK 的校钉登录互不自动同步。重新登录时，未完成用水只允许原账号、原项目继续处理。
3. 使用离线相机扫码或粘贴设备原文。采用 Apache-2.0 的 [ZXing Android Embedded 4.3.0](https://github.com/journeyapps/zxing-android-embedded)，无 Google Play 服务依赖；仅点击扫码时请求相机权限，最长 60 秒，可返回取消。接受 `KLCXKJ-Water,B,C47F00000001` / `KLCXKJ-Water,B,C47F00000002` 形式；完整第三字段转换为 MAC，机器屏幕可能只显示后 10 位。全零、全 F、截断、其他类型和多余字段拒绝。
4. 点击「允许蓝牙权限」，授权后再点「连接并检查此设备」。Android 12+ 请求附近设备 SCAN/CONNECT（neverForLocation），Android 6–11 请求定位并要求系统定位服务开启。应用不自行开启蓝牙，只按精确 MAC 过滤，不收集周围设备。搜索、连接分别最多 15 秒，服务发现 12 秒，单条协议请求 8 秒；失败和取消释放连接，旧回调无效。
5. 核对平台设备名称、地点、费用、可用余额及蓝牙真实状态，填写本次预付金额。上限遵循官方费率、抵押系数及本项目余额；平台禁止时段无法启动，官方提醒时段外使用须再次确认。点击确认后先保存本次记录、开启带停止入口的持续通知，再申请平台同一笔授权；平台身份/设备/时间编号一致且设备确认费率下发后才显示「启动」。未知版本、设备占用、跨项目或配置缺失均停止。
6. 结束时可点页面或持续通知的「停止本人用水」。设备回复确认后采集本人消费记录，核对用户 UID、项目、设备和本次时间编号，显示原始千分元金额。用户再点「确认设备金额并结算」才提交平台；平台返回正数金额、同一消费和 orderGuid 后，显示平台结算金额/订单。最后点「完成设备记录清理」，重新检查同一设备记录，再发送清理并等待确认。
7. 用水阶段逐步持久保存。授信或结算超时保留待确认记录，只读核对原记录，不重新创建授权或重复结算；结算阶段不能经再次停止退回可结算状态。清理前必须有平台订单，设备已空闲则直接收尾，不重复清理。重开只恢复状态，不后台重启设备或重放指令。零金额、刷卡账号、身份/记录变化或平台未确认时保留记录，不异常强关、删单或伪造完成。

KL 适配层为独立 Kotlin 实现，只操作已核对的 FF00 服务、FF01 通知与 FF02 写入，不打包校钉 SDK/整套 JS；仅支持当前二维码对应的 KL BLE 分支。正在用水或待处理时保留 connectedDevice 前台服务及停止通知；Android 13+ 开始前要求允许通知。普通检查离开页面即断开，用水中断连不作为已停水。进程重启不会自动恢复控制。设备旁的真实流程仍待现场验证。

支持 `cwnu://life/device?code=<URL编码的校钉原文>`、`cwnu://life/haile?code=<URL编码的海乐原文>`；重复/未知参数、空 code、类型不匹配拒绝。无参数 `cwnu://life/device` 打开设备入口，`cwnu://life/haile` 打开应用内海乐官方网页。扫描官方 `https://bcw.haier.net/barCode/GTB2601010001` 仅识别海乐机器码，严格 HTTPS、精确域名/路径，无用户信息、非标准端口、查询或片段。

海乐入口仍打开 `https://h5.haier-ioc.com/#/pages/login/login`。通用 H5 可能只显示隐私条款、没有登录表单；本应用只检查可见输入框布尔结果，账户显示「未验证」。不读取网页登录密码/Token/Cookie/存储，不宣称已登录，不修改官方内部状态；机器码尚未关联网页登录后的设备控制路由。海乐使用不导出的 `:haile` 进程及独立 WebView 目录（Android 9+），保留本机网页会话；Android 6–8 显示独立网页会话不可用。导航只允许 h5.haier-ioc.com，HTTPS 子资源限该域、static.haier-ioc.com、yshz-user.haier-ioc.com，禁止证书例外、混合内容、file/content、第三方 Cookie、自定义 scheme 和 JS 桥。返回键退网页历史，「返回生活服务」回原生应用。

本轮完成代码和模拟验证，没有触发真实出水、扣费、创单或结算。未等待 USB；校钉手机登录、本人项目返回字段、两台设备的真实 firmware/通知分片、开停确认、结算及中断恢复仍待现场核对。任何不匹配保留确切阶段，不把连接成功称为消费成功。

BLE API 依据 Android 官方文档：[权限](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions)、[限时与过滤扫描](https://developer.android.com/develop/connectivity/bluetooth/ble/find-ble-devices)、[GATT 连接](https://developer.android.com/develop/connectivity/bluetooth/ble/connect-gatt-server)。

## 课表导入与离线查看

1. 打开「课表」，点击「登录学校并导入课表」。在应用内的学校官方 WebView 完成门户 / WebVPN / 统一认证，进入教务系统「学生课表」。支持学校页面点击打开的新窗口；「学校门户」按钮可重新从校网首页进入。
2. 仅在已确认的学生课表页面读取其当前选中学期。页面准备完成后，同源调用学校已经使用的三组课程、日期排课与作息接口，不读取密码，也不把 Cookie 或教务凭据交给原生层。
3. 读取完成自动关闭网页，返回原生导入预览。显示学期、课程数、排课数、未排课课程数，以及同账户、同学期的更新差异。点击「确认保存」才写入本机；「取消」保留原课表。失败不会以空数据覆盖旧课表。
4. Room 分开保存账户、学期、课程、每次日期排课和学校作息表。账户内部标识经 SHA-256 转成本机分区键，界面只显示其短标记。相同账户、相同学期在一个事务中替换；其他账户和学期保持独立，过时结果拒绝写入。写入失败会回滚。
5. 保存后可断网重开应用，按学期、周次和日期浏览课程。今天及本周按学校的 `Asia/Shanghai` 时区计算。周课表只显示学校已发布课程，教师和教室取每次上课记录；缺少地点显示「地点待确认」。「全部课程」保留未排课和未发布课程。作息时间采用学校返回的节次。
6. 再次进入导入可更新学校当前选中的学期；下拉按钮切换本机已导入的账户与学期。「清除本机课表」经确认后删除全部离线课表。

课表网页导航及资源限学校 HTTPS 域名，拒绝用户信息 URL、异常端口、文件访问、混合内容和证书错误。只允许以下顶层精确路径（可带末尾 `/`）执行导入脚本：

- `https://jwxt.cwnu.edu.cn/student/for-std/course-table`
- `https://webvpn.cwnu.edu.cn/https/513935263772404239354537256e68376b74a107323f47a0837f7923ef8ac463/student/for-std/course-table`

WebVPN 代理地址来自 2026-11-02 实际学校页面核对。映射变化需要更新允许规则。前台读取最长 90 秒；导航、切后台、取消和销毁会使原生等待与旧回调失效，超时或页面未准备好可点击「检查导入」重试。未使用 `addJavascriptInterface` 或自建回调服务器。`academic-import.js` 由项目根目录 `node scripts/build-academic-import.mjs` 生成。

## 学习通：登录后自动同步

1. 在「学习通」点击「登录学习通并同步」，完成官方登录后，应用自动进入课程目录，读取目录中当前可见的实际课程链接，按顺序同步作业列表。已有登录态时直接继续；界面显示课程进度、成功和失败数量。同步范围为当前目录可见课程。
2. 每门课沿真实目录链接进入主页，自动点击已核实的作业标签，再把其实际 iframe 地址作为顶层页面读取。课程名称取主页 `document.title`。应用使用桌面 UA 匹配本次核实的 PC 页面，保留当前 WebView 的真实 Chromium 版本。
3. 每门课均须是「全部」作业列表，课程 ID、班级 ID、cpi 和实际作业链接必须一致；总数必须与 DOM 项目数相等。有分页、数量不一致或未确认的空态时记录该课失败，保留该课旧数据。加载中的空 DOM 不作为“暂无作业”。
4. 对未交作业，沿列表中已验证的真实 task 链接跳转；仅在只读 `/preview` 页面读取标题及作答时间头部。第二个 `em` 作为截止原文，整个作答时间段作为原文保存。网页未提供年份时保留例如 `10-29 15:49`，不补年份或倒计时。未进入预览、读取失败或缺少时间时保留未知状态，不影响该作业已确认的提交状态。不会操作答题表单或考试。
5. 点击同步即授权保存，完成后直接写入独立 Room 数据库并返回，无二次确认。按账户、课程及班级逐课事务替换；失败课程、目录外课程保持原记录。取消采集时不写入本次结果。`complete=true` 仅指该门课的作业列表读全。Room v1→v2 迁移只增加可空时间原文字段，保留旧记录。
6. 本机可离线查看已保存课程，按「全部 / 未交 / 已交待批」筛选。待批对应“待批阅”原文；其他状态原样保留在全部列表。网页链接 `cwnu://learning/sync` 可启动本应用的学习通同步；首次仍需在手机 WebView 登录。

学习通采集仅在已核实的个人空间、课程目录、课程主页、作业列表及预览头部顶层 HTTPS 路径执行，课程和作业地址均来自实际 DOM。导航域名白名单与普通官方 HTTPS 子资源规则分开；拒绝证书错误、混合内容、file/content 访问及通用 JavaScript 桥。每门课最多前台读取 90 秒，单项时间读取最多 12 秒；时间读取超时仍保存已经核实的列表。取消、导航和切后台会使旧回调失效，后台暂停计时，异常可重试当前页。

学习通登录 Cookie 保留在本机 WebView，学习通导入和「清除本机学习通列表」均不清全局 Cookie。同进程 WebView 仍共享 Cookie 存储；现有校园卡的「退出本应用学校会话」会清理全局 WebView Cookie / WebStorage，因此也会退出学习通网页会话。离线作业另存在独立数据库中。

collector 源码为根目录 `learning/collector.js`，只读取核实过的 DOM 并点击课程菜单和作业标签，无猜测的抓取接口。修改后从项目根目录执行：

```powershell
node scripts/build-learning-import.mjs
node --test android/verification/learning-collector.test.mjs
```

桌面已登录浏览器的数据核对与 Android 手机登录分别验证；桌面浏览器不会自动把登录会话或作业回传给 APK。

## 校园卡

「校园卡」保留学校官方统一认证、读取本人真实余额及 Keystore 加密保存会话。仍仅允许 `mobile.cwnu.edu.cn` 与 `authserver.cwnu.edu.cn`，只在 `https://mobile.cwnu.edu.cn/plat/shouyeUser`（可带末尾 `/`）读取官方 H5 `sessionStorage.access_token`，最多前台检查 45 秒。登录与中转页不会读取 token。

校园卡只向学校的 `/berserker-base/user`、`/berserker-app/ykt/tsm/queryCard`、`/berserker-app/frontInfo` 发出 GET 请求。验证后的 token 经 Android Keystore AES-256-GCM 加密写入私有 `noBackupFilesDir`，重开后重新查询余额。「退出本应用学校会话」清除该 token、密钥、应用 WebView Cookie 和 WebStorage；离线课表可另行使用「清除本机课表」删除。应用禁用备份与网页调试。

## 构建和验证

JDK 17、Android SDK Platform 36 / Build Tools 36.0.0、Gradle wrapper 9.3.1、AGP 9.1.1（内置 Kotlin）、Compose compiler 2.3.21、Compose BOM 2026.03.00、Room 2.8.4，minSdk 23。Room 数据库声明使用 Java 注解处理器；界面和业务逻辑使用 Kotlin。

先在项目根目录执行 `npm ci` 和 `npm run build:android:web`，再在本目录执行 PowerShell：

```powershell
$env:JAVA_HOME = '你的 JDK 17 目录'
$env:ANDROID_HOME = '你的 Android SDK 目录'
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest :app:lintDebug -PpublicBuild=true --console=plain
```

本机 SDK 在被忽略的 `local.properties` 中。依赖齐全后可加 `--offline`。APK 为 `app/build/outputs/apk/debug/app-debug.apk`，应用 ID 沿用 `cn.cwnu.campus.loginverify`。本机配置版移除 `-PpublicBuild=true` 后构建，并将产物独立保存；公开版本始终带此参数。升级还须沿用原签名密钥。

2026-11-05 统一界面整合：本机配置版和公开空配置版的构建与 51 项 Android 单元测试均通过，覆盖桥来源、远程资源隔离、打包资产、签名链接剥离和公告解析。公开配置 lint 无错误。两份 APK 通过 v1/v2 签名校验，与旧版签名一致，均包含 React 界面和思源宋体。公开包不含本机校钉客户端参数。

旧版本已在 Android 15 手机上验证校钉登录、本人项目、余额及冷启动后会话恢复。本次统一界面的版本尚未安装到手机复测；开水器旁的蓝牙控制、扣费结算和中断恢复仍待现场验证。
