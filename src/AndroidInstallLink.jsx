import { ExternalLink } from 'lucide-react';

// There is no published APK permalink. Static hosts can return index.html with
// HTTP 200 for absent files. The build guide also works when artifacts expire.
const guide = 'https://github.com/CWNU-Open-Source-Community/zhaoyang/blob/main/README.md#构建-android';

export default function AndroidInstallLink({ className }) {
  return <a className={className} href={guide} target="_blank" rel="noopener noreferrer">
    Android 安装与获取说明<ExternalLink size={16}/>
  </a>;
}
