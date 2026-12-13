/**
 * 净盘透明舱 (ClearDisk) - 清理与空间诊断科普知识库
 * 每一项均明确标注：是什么 (what)、为什么产生 (why)、清理影响 (impact)、不建议清理的情况 (caution)、动作模式 (actionType)
 * actionType:
 *   - 'recycle': 扫描体积并列出预览，经用户确认后安全移入 Windows 回收站（自动跳过占用文件和近期新文件）
 *   - 'readonly': 纯只读扫描诊断/排行/查重，绝不移动或删除任何文件，帮助用户精准定位空间大户
 */

window.CLEANUP_CATEGORIES = [
  {
    id: 'all',
    name: '全部项目',
    badge: 'C盘 + D盘',
    desc: '查看所有安全清理与磁盘空间透视项目'
  },
  {
    id: 'system',
    name: 'Windows 系统垃圾',
    badge: 'C盘核心',
    desc: '操作系统日常运行、更新与崩溃诊断留下的纯临时冗余文件'
  },
  {
    id: 'apps',
    name: '办公与社交软件',
    badge: '防误删专清',
    desc: '浏览器、微信、QQ、钉钉与下载目录，严格保护账号密码与聊天办公文档'
  },
  {
    id: 'ddrive',
    name: 'D 盘专项整理',
    badge: '数据盘瘦身',
    desc: '超大文件排行、字节级精准查重、陈旧安装包与卸载残留空文件夹'
  },
  {
    id: 'dev',
    name: '开发者缓存',
    badge: '可选进阶',
    desc: 'npm / pip 下载包缓存、休眠老项目 node_modules 雷达与虚拟磁盘体检'
  }
];

window.CLEANUP_ITEMS = [
  // ==================== 1. Windows 系统级垃圾 ====================
  {
    id: 'user_temp',
    category: 'system',
    driveTag: 'C盘',
    title: '当前用户临时文件 (%TEMP%)',
    pathsDisplay: ['C:\\Users\\<用户名>\\AppData\\Local\\Temp'],
    safetyLevel: 'safe', // safe | confirm | readonly
    safetyLabel: '放心清理 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '0.5 ~ 8 GB',
    whatIsIt: '各种软件在安装、解压缩、升级或编辑文档时临时创建的“草稿箱”目录。正常情况下软件关闭时应自动清理，但许多程序退出或闪退后会把临时文件遗留在这里。',
    whyClean: '日积月累可达数万个零碎文件和数 GB 空间，不仅白占 C 盘容量，文件过多还会拖慢部分软件读写临时目录的速度。',
    impact: '对已安装的软件、个人文档和系统设置没有任何负面影响。脚本会自动跳过正在被运行中程序锁定的活跃文件，并默认保护最近几天刚生成的新文件。',
    whenNotToClean: '如果你此刻正在解压超大压缩包或正在安装大型软件，脚本会自动跳过被占用的文件，但仍建议等安装完成后再运行效果最佳。'
  },
  {
    id: 'win_temp',
    category: 'system',
    driveTag: 'C盘',
    title: 'Windows 系统级临时目录',
    pathsDisplay: ['C:\\Windows\\Temp'],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: true,
    defaultChecked: true,
    estSpace: '0.2 ~ 4 GB',
    whatIsIt: 'Windows 后台系统服务（如驱动安装服务、系统维护任务、.NET 编译服务）使用的全局临时文件夹。',
    whyClean: '系统服务执行完毕后留下的历史临时日志与解压包已失去用途，清理可安全释放 C 盘系统分区空间。',
    impact: '无任何副作用。注：访问该目录通常需要右键“以管理员身份运行”脚本；若以普通权限运行，脚本会温和提示并自动跳过，绝不报错中断。',
    whenNotToClean: '无需顾虑，Windows 正在使用的系统临时文件具有文件锁保护，脚本会自动跳过。'
  },
  {
    id: 'win_update_cache',
    category: 'system',
    driveTag: 'C盘',
    title: 'Windows 系统更新下载安装包缓存',
    pathsDisplay: ['C:\\Windows\\SoftwareDistribution\\Download'],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: true,
    defaultChecked: true,
    estSpace: '1 ~ 12 GB',
    whatIsIt: 'Windows Update 自动下载的系统补丁与累积更新安装包存放处。系统完成更新安装后，这些下载好的原始补丁包往往仍留在本地。',
    whyClean: '这是 C 盘突然爆满的最常见元凶之一，几次大更新后经常堆积数 GB 到十余 GB 的已安装旧补丁包。',
    impact: '不会卸载你已经装好的系统更新，也不会影响系统稳定性；下次有新系统更新时 Windows 会正常按需下载。需要管理员权限才可清理。',
    whenNotToClean: '如果你的 Windows 设置里刚好显示“正在下载或正在安装系统更新，等待重启”，请等重启更新完成后再清理，避免重新下载当前补丁。'
  },
  {
    id: 'wer_crash_dumps',
    category: 'system',
    driveTag: 'C盘',
    title: '程序崩溃报告与错误转储文件 (WER & CrashDumps)',
    pathsDisplay: [
      '%LOCALAPPDATA%\\Microsoft\\Windows\\WER',
      '%LOCALAPPDATA%\\CrashDumps',
      'C:\\ProgramData\\Microsoft\\Windows\\WER'
    ],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '0.1 ~ 5 GB',
    whatIsIt: '当某个游戏或应用程序意外卡死、闪退时，Windows 错误报告（WER）自动抓取的内存快照（.dmp）和故障诊断日志，供软件程序员排查 Bug 使用。',
    whyClean: '大型软件或游戏的单次崩溃内存转储（.dmp）就可能高达几百 MB 甚至数 GB，对普通用户没有任何保留价值。',
    impact: '完全不影响任何软件正常启动和使用。',
    whenNotToClean: '除非你是软件开发者且正准备提取刚才那次程序崩溃的 .dmp 文件做底层调试，否则均可放心清理。'
  },
  {
    id: 'thumb_cache',
    category: 'system',
    driveTag: 'C盘',
    title: '资源管理器图片/视频缩略图缓存',
    pathsDisplay: ['%LOCALAPPDATA%\\Microsoft\\Windows\\Explorer\\thumbcache_*.db'],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '0.1 ~ 2 GB',
    whatIsIt: '当你用文件夹浏览照片、视频或 PDF 时，Windows 为了下次打开更快而预先生成的微缩预览图数据库文件。',
    whyClean: '即使很多老照片、旧视频早已被你删除或移到移动硬盘，它们的缩略图缓存依然留在 C 盘数据库里不断膨胀，有时还会导致文件图标显示错乱。',
    impact: '不会删除任何真正的照片或视频原件！清理后首次打开图片特别多的文件夹时，图标会重新加载一两秒自动重建新缓存。正在被桌面锁定的活跃库会自动跳过。',
    whenNotToClean: '如果你的电脑存有数万张设计素材图且每天频繁翻阅，保留它可以让缩略图秒出，不必频繁清理。'
  },
  {
    id: 'win_old_recycle_check',
    category: 'system',
    driveTag: 'C盘',
    title: '系统升级旧备份 (Windows.old) 与回收站体积体检',
    pathsDisplay: ['C:\\Windows.old', '各盘符 $Recycle.Bin'],
    safetyLevel: 'readonly',
    safetyLabel: '只读体检 · 官方指引',
    actionType: 'readonly',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '诊断 5 ~ 35 GB 隐藏占用',
    whatIsIt: '1) C:\\Windows.old 是 Windows 大版本升级（如 Win10 升 Win11 或 23H2 升 24H2）留下的整套旧系统回退备份，常占 20GB 以上；2) 回收站里历史遗忘的已删大文件依然占据真实磁盘空间。',
    whyClean: '很多人不知道这两个地方占走了几十 GB，但直接用普通命令强删 Windows.old 容易留下权限死角，而自动清空回收站则会销毁“后悔药”。',
    impact: '【零风险只读检测】脚本只帮你算出它们各自占了多少 GB！若检测到巨大的 Windows.old，脚本会教你一键唤起微软官方“磁盘清理 (cleanmgr)”干净释放；回收站则仅报告体积，绝不擅自清空。',
    whenNotToClean: '本项为纯只读诊断，任何时候勾选都 100% 安全。注：刚升级系统不满 10 天且打算退回旧版系统时，请保留 Windows.old。'
  },

  // ==================== 2. 办公与社交软件专清 ====================
  {
    id: 'browser_web_cache',
    category: 'apps',
    driveTag: 'C盘',
    title: '主流浏览器网页静态缓存 (Edge / Chrome / Brave / Firefox)',
    pathsDisplay: [
      '...\\User Data\\*\\Cache\\Cache_Data',
      '...\\User Data\\*\\Code Cache',
      '...\\Firefox\\Profiles\\*\\cache2'
    ],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 保护密码书签',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '0.5 ~ 10 GB',
    whatIsIt: '你平时刷网页、看在线视频、逛电商网站时，浏览器自动缓存在本地的网页图片、样式表和脚本副本（Cache / Code Cache）。',
    whyClean: '长期不清理的浏览器静态缓存动辄数 GB，其中绝大多数是你几个月前只访问过一次的网页静态图片残留。',
    impact: '【严格划清安全红线】本脚本仅定位纯静态缓存目录，绝不触碰 Cookies（网站登录态）、Login Data（保存的账号密码）、Bookmarks（收藏夹书签）和浏览历史！清理前建议先关闭浏览器以获得更完整的释放效果。',
    whenNotToClean: '完全安全；清理后首次打开常逛的网页会重新加载最新图片，不会退出已登录的网站账号。'
  },
  {
    id: 'wechat_safe_clean',
    category: 'apps',
    driveTag: 'C盘 / D盘自动识别',
    title: '微信 PC 版空间透视 + 纯临时缓存安全清理',
    pathsDisplay: [
      '自动定位 WeChat Files / xwechat_files 实际存储位置',
      '仅清理临时浏览缓存 Cache，100% 保护聊天记录与接收文件'
    ],
    safetyLevel: 'confirm',
    safetyLabel: '防误删专清 · 保护聊天文件',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '清理 0.5~5 GB / 透视数十 GB',
    whatIsIt: '微信电脑版目录包含三大块：① MsgAttach/Video/Image（聊天里的图片视频）；② FileStorage\\File（同事客户发给你的重要办公文档）；③ Cache（看朋友圈、公众号文章、小程序产生的纯临时缓存）。',
    whyClean: '市面上不少粗暴清理工具会把微信文件夹一锅端，导致办公合同和聊天图片永久丢失！我们需要把“能安全删的纯临时缓存”和“需谨慎保留的聊天/办公文件”彻底分开。',
    impact: '脚本会自动找出你的微信数据存在 C 盘还是 D 盘，清晰列出【聊天图片视频】【接收的办公文档】【纯临时缓存】各自占了多少 GB；清理阶段【仅将纯临时 Cache 移入回收站】，绝不碰任何聊天记录与接收文件！',
    whenNotToClean: '任何时候都安全。若报告显示“聊天图片视频”占了 30GB+，建议打开微信左下角「设置 -> 存储空间 -> 管理」按群聊勾选清理最稳妥。'
  },
  {
    id: 'qq_dingtalk_cache',
    category: 'apps',
    driveTag: 'C盘 / D盘',
    title: 'QQ / 钉钉 / 企业微信 临时视图与网页缓存',
    pathsDisplay: [
      '%APPDATA%\\DingTalk\\*\\Cache',
      'Tencent Files\\*\\Image\\Cache & AppData NTQQ 临时缓存',
      '严格排除 FileRecv（接收的正式文件目录）'
    ],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 保护接收文件',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '0.3 ~ 6 GB',
    whatIsIt: '办公与社交客户端内置浏览器内核（WebView）、群头像缩略图与临时预览产生的缓存文件。',
    whyClean: '钉钉、企业微信和新版 QQ 内置了大量小程序与网页工作台，长期运行会像浏览器一样在 C 盘 AppData 积累数 GB 的 Web 缓存。',
    impact: '不会删除聊天文字记录，也绝不触碰你接收保存的办公文件目录（如 FileRecv）。如软件正在运行，被占用的缓存会自动跳过。',
    whenNotToClean: '无特殊限制，建议退出对应软件后执行清理更彻底。'
  },
  {
    id: 'downloads_old_installers',
    category: 'apps',
    driveTag: 'C盘 / 用户目录',
    title: '“下载 (Downloads)”文件夹陈旧安装包归集清理',
    pathsDisplay: ['用户“下载”目录中超过 30 天的 .exe / .msi / .7z / .zip / .iso 安装包'],
    safetyLevel: 'confirm',
    safetyLabel: '逐条预览 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '1 ~ 25 GB',
    whatIsIt: '平时从网上下载软件安装程序（如微信安装包、显卡驱动 .exe、系统镜像 .iso）安装完软件后，遗忘在“下载”文件夹里的安装包本体（默认仅筛选修改时间超过 30 天且大于 10MB 的安装包/压缩包）。',
    whyClean: '软件一旦安装完成，原来的 .exe / .msi 安装包就不再被系统需要，但很多人从不清理下载目录，往往一攒就是十几 GB。',
    impact: '【高透明保障】因为 `.zip / .7z` 压缩包里偶尔可能有你下载的资料，脚本在第一阶段会逐条打印出将要处理的安装包文件名、大小和日期，确认后也只是移入【回收站】，发现有用随时右键还原！不会碰任何 Word/Excel/PDF/图片。',
    whenNotToClean: '如果你习惯把重要的个人工作备份 `.zip` 长期直接堆在“下载”文件夹里而不挪走，建议先看一眼扫描预览清单再决定是否按 Y。'
  },

  // ==================== 3. D 盘（数据盘）专项整理 ====================
  {
    id: 'd_large_files_top',
    category: 'ddrive',
    driveTag: 'D盘（可切换盘符）',
    title: 'D 盘超大文件 Top 30 透视排行榜',
    pathsDisplay: ['扫描目标数据盘（默认 D:）所有大于 200 MB 的大文件并排序'],
    safetyLevel: 'readonly',
    safetyLabel: '只读扫描 · 零风险透视',
    actionType: 'readonly',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '快速揪出数十 GB 隐藏巨无霸',
    whatIsIt: '全盘扫描 D 盘（或你在右侧选择的其它数据盘），找出体积最大的前 30 个文件，自动标注它们属于【高清视频/录屏】【大型压缩包/系统镜像】【游戏资源包】还是【数据库/虚拟机备份】。',
    whyClean: 'D 盘空间告急时，90% 的容量往往被某几个几年前忘了删的 4K 录屏、旧系统 GHO/ISO 镜像或废弃游戏包占走。人工一层层点文件夹根本找不到，排行榜一眼就能看清真相。',
    impact: '【100% 只读不删】绝不移动或删除任何文件！只为你生成一份一目了然的“空间占用排行榜（含完整路径、体积、最后修改日期）”，由你自己决定去留。',
    whenNotToClean: '纯只读体检功能，任何时候都绝对安全。'
  },
  {
    id: 'd_duplicate_finder',
    category: 'ddrive',
    driveTag: 'D盘（可切换盘符）',
    title: 'D 盘重复大文件精准查重（SHA-256 字节级指纹）',
    pathsDisplay: ['扫描目标数据盘大于 20 MB 的重复文件（先比对精确字节数，再算 SHA-256 哈希）'],
    safetyLevel: 'readonly',
    safetyLabel: '只读查重 · 绝不靠文件名瞎猜',
    actionType: 'readonly',
    requiresAdmin: false,
    defaultChecked: true,
    estSpace: '排查重复备份 1 ~ 50 GB',
    whatIsIt: '利用密码学 SHA-256 指纹算法，在 D 盘找出“内容一模一样、连一个字节都不差”却在不同文件夹里存了两三份的大文件（>20MB）。',
    whyClean: '整理资料、备份照片视频或多次下载同一个大安装包时，很容易在 D 盘不同目录留下多份完全相同的副本，白白浪费双倍甚至三倍空间。',
    impact: '【100% 只读报告 + 极速两级筛选】先瞬间筛选出字节大小完全相同的文件，只有大小完全相等时才计算 SHA-256 哈希，既快又不会因为“文件名相似”而误判！只输出重复文件组对照清单，不自动删文件。',
    whenNotToClean: '纯只读查重功能，绝对安全。注意：如果某两个相同文件是不同绿色软件各自目录里的通用运行库（如 `.dll` / `.pak`），请保留不要手动删。'
  },
  {
    id: 'd_temp_and_installers',
    category: 'ddrive',
    driveTag: 'D盘（可切换盘符）',
    title: 'D 盘临时缓存目录与残留崩溃/临时文件清理',
    pathsDisplay: [
      'D:\\Temp / D:\\tmp',
      'D 盘常规目录中遗留的异常 .dmp 崩溃转储与系统明确临时文件'
    ],
    safetyLevel: 'confirm',
    safetyLabel: '预览明细 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '0.2 ~ 10 GB',
    whatIsIt: '许多用户或软件为了给 C 盘减负，在 D 盘创建了 `D:\\Temp`、`D:\\Cache` 临时解压目录，或者在 D 盘软件目录里留下了程序崩溃生成的 `.dmp` 内存转储文件。',
    whyClean: '这些跨盘临时目录不像系统 `%TEMP%` 那样会被 Windows 存储感知自动打理，往往放了好几年都没人清理。',
    impact: '脚本仅扫描明确的 `D:\\Temp`、`D:\\tmp` 临时文件夹及无用的 `.dmp` 崩溃转储文件（自动跳过软件安装目录和近期文件），先完整列出明细与体积，经你输入 Y 确认后移入回收站。',
    whenNotToClean: '如果你习惯把正式工作资料长期存放在名为 `D:\\Temp` 的文件夹里（把 Temp 当正式目录用），请勿勾选此项或先查看扫描预览列表。'
  },
  {
    id: 'd_empty_folders',
    category: 'ddrive',
    driveTag: 'D盘（可切换盘符）',
    title: 'D 盘软件卸载残留“纯空文件夹”清理',
    pathsDisplay: ['扫描目标数据盘浅层与常规目录中完全不含任何文件的空目录树'],
    safetyLevel: 'confirm',
    safetyLabel: '预览列表 · 移入回收站',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '让 D 盘目录清爽整洁',
    whatIsIt: '很多软件或游戏安装在 D 盘，卸载时卸载程序只删掉了里面的文件，却把空荡荡的外层文件夹壳子留在了 D 盘，时间久了 D 盘打开全是几十个空目录。',
    whyClean: '虽然空文件夹本身不占容量，但会让 D 盘杂乱无章，找真正的文件时非常费眼。',
    impact: '【多重白名单保护】仅识别内部连隐藏文件都没有的“100% 纯空文件夹”，且自动排除系统目录（`$RECYCLE.BIN`、`System Volume Information`）、开发工程目录（`.git`、`.vscode`、`node_modules`）以及最近刚新建的文件夹。确认后移入回收站。',
    whenNotToClean: '如果你刚刚在 D 盘提前建好了一套空的分类文件夹模板准备明天往里放文件，脚本默认会保护最近新建的目录，也可不勾选此项。'
  },

  // ==================== 4. 开发者专项缓存 ====================
  {
    id: 'dev_pkg_caches',
    category: 'dev',
    driveTag: 'C盘',
    title: '前端与 Python 包管理器下载缓存 (npm / Yarn / pip / uv)',
    pathsDisplay: [
      '%LOCALAPPDATA%\\npm-cache',
      '%LOCALAPPDATA%\\Yarn\\Cache',
      '%LOCALAPPDATA%\\pip\\Cache & uv\\cache'
    ],
    safetyLevel: 'safe',
    safetyLabel: '放心清理 · 不影响已装环境',
    actionType: 'recycle',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '1 ~ 20 GB',
    whatIsIt: '当你执行 `npm install` 或 `pip install` 时，包管理器下载到本地的 `.tgz` / `.whl` 原始压缩包离线缓存副本。',
    whyClean: '开发半年以上，各个历史版本的包压缩包会在 C 盘 AppData 里静默膨胀到十几个 GB（尤其是 PyTorch/CUDA 等大型 wheel 包缓存）。',
    impact: '【完全不影响现有项目和环境】这不是你的 Python 虚拟环境，也不是项目里的 `node_modules`，更不是 `pnpm store` 硬链接库！清理它不会导致任何现有代码跑不起来，只是下次安装全新依赖包时重新联网下载。',
    whenNotToClean: '如果你接下来几天要带着笔记本去没有网络的飞机/高铁上离线初始化新项目，可以暂时保留离线包缓存。'
  },
  {
    id: 'dev_stale_node_modules',
    category: 'dev',
    driveTag: 'C盘 + D盘',
    title: '休眠老项目 node_modules 幽灵占用雷达',
    pathsDisplay: ['扫描用户工作目录与 D 盘中超过 60 天未修改项目的 node_modules'],
    safetyLevel: 'readonly',
    safetyLabel: '只读扫描 · 定位僵尸依赖',
    actionType: 'readonly',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '常能发现 5 ~ 60 GB 占用',
    whatIsIt: '前端或全栈开发者电脑里一两年前写完就再也没打开过的旧 Demo、老练习项目里的 `node_modules` 依赖文件夹。',
    whyClean: '一个普通前端项目的 `node_modules` 就占 300MB~1GB，二十个早就停更的老项目就能吃掉 20GB 空间和上百万个零碎小文件！只要 `package.json` 还在，以后任何时候一行 `npm install` 就能原样恢复。',
    impact: '【100% 只读雷达清单】为了防止误删你正在开发的项目，脚本只负责扫描并按大小列出“项目超过 60 天未改动”的 `node_modules` 完整路径与体积清单，绝不自动删除。',
    whenNotToClean: '纯只读扫描功能，随时可用。'
  },
  {
    id: 'dev_wsl_docker_vhdx',
    category: 'dev',
    driveTag: 'C盘 / D盘',
    title: 'WSL2 / Docker 虚拟硬盘 (ext4.vhdx) 虚胖体检',
    pathsDisplay: [
      '%LOCALAPPDATA%\\Docker\\wsl\\*\\ext4.vhdx',
      '%LOCALAPPDATA%\\Packages\\*Linux*\\LocalState\\ext4.vhdx'
    ],
    safetyLevel: 'readonly',
    safetyLabel: '只读体检 · 附无损压缩教程',
    actionType: 'readonly',
    requiresAdmin: false,
    defaultChecked: false,
    estSpace: '诊断 10 ~ 100+ GB 虚胖空间',
    whatIsIt: 'Windows 上的 Docker Desktop 和 WSL2 Linux 子系统使用动态虚拟硬盘文件（`.vhdx`）。它的特点是：你在 Linux/Docker 里下载镜像时它会自动变大，但你运行 `docker system prune` 删掉镜像后，`.vhdx` 文件在 Windows C 盘上并不会自动缩小！',
    whyClean: '很多开发者删光了 Docker 镜像却发现 C 盘一兆空间都没回来，罪魁祸首就是未回收空闲块的 `ext4.vhdx`。',
    impact: '【只读检测】绝不能把 `.vhdx` 删掉（删掉会丢失整个 Linux 子系统数据）！脚本会安全检测你电脑上所有 `.vhdx` 虚拟磁盘占了多少 GB，并在报告中给出微软官方安全压缩释放空间的步骤说明。',
    whenNotToClean: '纯只读体积检测，100% 安全，绝不触碰或修改 `.vhdx` 文件本身。'
  }
];

window.WINDOWS_BUILT_IN_GUIDES = [
  {
    title: '应用无损搬家：把已装在 C 盘的大软件一键挪到 D 盘',
    tag: 'Windows 原生功能 · 零风险',
    summary: '切勿直接在资源管理器里把 C:\\Program Files 下的软件文件夹剪切粘贴到 D 盘（会导致注册表和快捷方式全部失效）！正确无损做法：',
    steps: [
      '按 Win + I 打开 Windows「设置」，点击左侧「应用」->「已安装的应用」（Win10 为「应用和功能」）。',
      '在右上角排序方式选择「按大小排序」，一眼找出占 C 盘最大的软件或 Microsoft Store 游戏。',
      '点击软件右侧的「⋯」菜单，若支持原生迁移会显示「移动」按钮，选择 D 盘目标路径即可无损搬家。',
      '对于微信 / QQ / 钉钉：请直接打开软件自身的「设置 -> 文件管理 -> 更改目录」，软件会自动把几十 GB 聊天文件平稳迁移到 D 盘！'
    ]
  },
  {
    title: '休眠文件 hiberfil.sys 占了十几 GB，能关吗？是什么原理？',
    tag: 'C盘隐藏巨无霸科普',
    summary: 'C 盘根目录常有一个隐藏的 hiberfil.sys（大小约为你内存容量的 40%~75%，32G 内存电脑上常占 13~24 GB）。',
    steps: [
      '它是什么：用于支持电脑“休眠”（断电后把内存状态完整存进硬盘）以及 Windows 的“快速启动”。',
      '什么人建议保留：笔记本电脑用户经常合盖长途携带、希望断电也不丢未保存窗口的，建议保留！',
      '什么人可以安全释放：台式机用户（从不用休眠，只用正常关机或睡眠）且 C 盘实在紧张，可以用管理员终端执行 powercfg -h off 立即无损释放十几 GB；以后想恢复随时执行 powercfg -h on 即可。'
    ]
  },
  {
    title: '虚拟内存 pagefile.sys 能不能彻底禁用？怎么迁到 D 盘？',
    tag: '防踩坑指南',
    summary: '网传很多“优化教程”让人彻底关闭虚拟内存来省 C 盘空间——这会导致大型软件、游戏甚至浏览器直接内存溢出闪退！',
    steps: [
      '为什么不能全关：即使你有 32GB/64GB 物理内存，许多 Windows 程序和崩溃转储机制仍依赖页面文件进行内存提交验证。',
      '安全腾出 C 盘空间的方法：不要禁用它，而是把它“搬家”到同为固态硬盘（SSD）的 D 盘！',
      '操作路径：Win + R 输入 sysdm.cpl ->「高级」-> 性能「设置」->「高级」-> 虚拟内存「更改」-> 取消勾选自动管理，将 C 盘设为“系统管理”或较小值（如 1024~2048MB），在 SSD 的 D 盘开启“系统管理的大小”，重启即生效。注意：如果 D 盘是老式机械硬盘（HDD），请留在固态 C 盘以免卡顿。'
    ]
  },
  {
    title: '开启 Windows 自带“存储感知”，以后不用总操心临时垃圾',
    tag: '微软官方托管',
    summary: 'Windows 10/11 其实自带了极其安全的官方定期清理管家，不会像第三方卫士那样弹窗弹广告。',
    steps: [
      '打开 Windows「设置」->「系统」->「存储」。',
      '打开「存储感知 (Storage Sense)」开关并点击进入详细配置。',
      '推荐设置：勾选“清理系统和应用临时文件”，“删除回收站中超过 30 天的文件”，“下载文件夹”务必设为【从不】（防止自动误删你下载的重要资料）。'
    ]
  }
];
