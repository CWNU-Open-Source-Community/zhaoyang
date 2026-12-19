# 思源宋体 · Source Han Serif

页面使用 Adobe 官方发布的简体中文区域子集可变字库，保留原始字形、名称和字重。

- 上游：https://github.com/adobe-fonts/source-han-serif
- 版本：2.003R
- 原文件：https://raw.githubusercontent.com/adobe-fonts/source-han-serif/release/Variable/WOFF2/OTF/Subset/SourceHanSerifCN-VF.otf.woff2
- 本地文件：SourceHanSerifCN-VF.woff2
- 许可：SIL Open Font License 1.1，完整内容见 OFL-SourceHanSerif.txt。

原始全量文件保持不变。界面常用字另生成同为 SIL OFL 1.1 的「Zhaoyang Reading」可变子集，不使用上游保留名称。先加载本地子集，未命中的姓名或正文用本地全量字库，再由设备字体补足。网页与 Android 都不依赖远程字体。子集未更改字形，生成脚本、内部命名和 Unicode 范围见 `scripts/subset-reading-font.py`。此前本机 Demo 使用的 Songti SC 不包含在仓库和构建资源中。
