/**
 * 净盘透明舱 (ClearDisk) - 透明 PowerShell / BAT 安全脚本生成与静态安全审计引擎
 * 核心安全准则：
 *  1. 绝不使用 Remove-Item 硬删除，100% 使用 Windows 原生 SendToRecycleBin 移入回收站
 *  2. 绝不联网、绝不修改注册表、绝不强制结束用户正在运行的进程
 *  3. 先扫描算体积并展示样本明细，必须由用户亲手输入 Y 回车后才执行移入回收站
 *  4. 移入回收站前先做独占文件锁预检，被占用或只读保护的文件静默跳过，绝不弹窗卡死
 */

window.ScriptGenerator = (function () {
  function buildPowerShellCode(selectedIds, options) {
    const mode = options.mode || 'confirm_recycle'; // 'confirm_recycle' | 'readonly_scan'
    const protectDays = Number.isFinite(Number(options.protectDays)) ? Number(options.protectDays) : 3;
    const dataDrive = (options.dataDrive || 'D').replace(/[^A-Za-z]/g, '').toUpperCase() || 'D';
    const largeFileMinMB = Number(options.largeFileMinMB) || 200;

    const selectedSet = new Set(selectedIds);
    const selectedItems = (window.CLEANUP_ITEMS || []).filter((item) => selectedSet.has(item.id));
    const hasRecycleTasks = mode === 'confirm_recycle' && selectedItems.some((i) => i.actionType === 'recycle');

    const blocks = [];

    // ==================== 头部声明与初始化 ====================
    blocks.push(`# ============================================================================
# 【净盘透明舱 ClearDisk】自定义 C盘 / ${dataDrive}盘 安全透明扫描与清理脚本
# 生成模式 : ${mode === 'readonly_scan' ? '纯只读体检模式（仅扫描统计，不移动或删除任何文件）' : '先扫描预览明细 -> 人工输入 Y 确认 -> 安全移入 Windows 回收站'}
# 新文件保护: 自动跳过最近 ${protectDays} 天内新建或修改过的近期活跃文件
# 目标数据盘: ${dataDrive}:\\
# 安全承诺 : 0 联网请求 | 0 注册表删改 | 0 永久硬删除 (仅调用原生回收站 SendToRecycleBin)
# ============================================================================

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName Microsoft.VisualBasic

$CutoffTime = (Get-Date).AddDays(-${protectDays})
$DataDriveRoot = '${dataDrive}:\\'
$IsReadOnlyMode = ${mode === 'readonly_scan' ? '$true' : '$false'}

# 检测当前是否具备管理员权限（仅影响 Windows\\Temp 与系统更新缓存两项）
$CurrentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$IsAdmin = $CurrentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

function Format-Size([long]$Bytes) {
    if ($Bytes -ge 1GB) { return ('{0:N2} GB' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N2} MB' -f ($Bytes / 1MB)) }
    if ($Bytes -ge 1KB) { return ('{0:N1} KB' -f ($Bytes / 1KB)) }
    return "$Bytes B"
}

# 预检文件是否被运行中的程序占用或受只读保护（被占用的活跃文件自动跳过，保障软件运行稳定且不弹窗）
function Test-CanRecycleFile([System.IO.FileInfo]$FileItem, [datetime]$LimitTime) {
    if ($null -eq $FileItem -or -not $FileItem.Exists) { return $false }
    if ($FileItem.LastWriteTime -gt $LimitTime) { return $false }
    if (($FileItem.Attributes -band [System.IO.FileAttributes]::ReadOnly) -ne 0) { return $false }
    if (($FileItem.Attributes -band [System.IO.FileAttributes]::System) -ne 0) { return $false }
    try {
        $stream = [System.IO.File]::Open($FileItem.FullName, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
        $stream.Close()
        $stream.Dispose()
        return $true
    } catch {
        return $false
    }
}

# 待移入回收站的候选队列（第一阶段只记录不删除）
$Script:RecycleQueue = New-Object System.Collections.Generic.List[PSObject]
$Script:TotalCandidateBytes = [long]0
$Script:LockedSkippedCount = 0

function Collect-SafeFiles {
    param(
        [string]$TaskTitle,
        [string]$WhyReason,
        [string[]]$TargetFolders,
        [string[]]$IncludePatterns = @('*'),
        [datetime]$OlderThan = $CutoffTime,
        [long]$MinBytes = 0,
        [switch]$ShowEveryFile
    )
    Write-Host ''
    Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host "🔍 正在扫描: $TaskTitle" -ForegroundColor Cyan
    Write-Host "   清理原因: $WhyReason" -ForegroundColor Gray

    $taskBytes = [long]0
    $taskFiles = New-Object System.Collections.Generic.List[System.IO.FileInfo]
    $skippedActive = 0

    foreach ($folder in $TargetFolders) {
        if ([string]::IsNullOrWhiteSpace($folder) -or -not (Test-Path -LiteralPath $folder)) { continue }
        Write-Host "   扫描路径: $folder" -ForegroundColor DarkGray
        $files = Get-ChildItem -LiteralPath $folder -Recurse -File -Force -ErrorAction SilentlyContinue
        foreach ($f in $files) {
            if ($f.Length -lt $MinBytes) { continue }
            if ($IncludePatterns[0] -ne '*') {
                $matched = $false
                foreach ($pat in $IncludePatterns) {
                    if ($f.Name -like $pat) { $matched = $true; break }
                }
                if (-not $matched) { continue }
            }
            if (Test-CanRecycleFile -FileItem $f -LimitTime $OlderThan) {
                $taskFiles.Add($f)
                $taskBytes += $f.Length
                $Script:RecycleQueue.Add([PSCustomObject]@{
                    Kind = 'File'
                    Task = $TaskTitle
                    Path = $f.FullName
                    Size = $f.Length
                })
            } else {
                $skippedActive++
            }
        }
    }

    $Script:TotalCandidateBytes += $taskBytes
    $Script:LockedSkippedCount += $skippedActive

    if ($taskFiles.Count -gt 0) {
        Write-Host ("   ✅ 发现可安全移入回收站: {0} 个文件，预计释放 {1}（已自动保护近期/使用中文件 {2} 个）" -f $taskFiles.Count, (Format-Size $taskBytes), $skippedActive) -ForegroundColor Green
        $previewLimit = if ($ShowEveryFile) { [Math]::Min($taskFiles.Count, 25) } else { [Math]::Min($taskFiles.Count, 4) }
        $topSamples = $taskFiles | Sort-Object Length -Descending | Select-Object -First $previewLimit
        foreach ($sample in $topSamples) {
            Write-Host ("      • [{0}] {1} (修改于 {2:yyyy-MM-dd})" -f (Format-Size $sample.Length), $sample.FullName, $sample.LastWriteTime) -ForegroundColor DarkCyan
        }
        if ($taskFiles.Count -gt $previewLimit) {
            Write-Host ("      ... 及其余 {0} 个同类缓存文件" -f ($taskFiles.Count - $previewLimit)) -ForegroundColor DarkGray
        }
    } else {
        Write-Host "   ✨ 该项非常干净，无需清理（或仅剩正在使用中的近期文件）。" -ForegroundColor DarkGreen
    }
}

Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "   🛡️ 净盘透明舱 (ClearDisk) - 第一阶段：安全预扫描与空间诊断（不删任何文件）" -ForegroundColor White
Write-Host "========================================================================" -ForegroundColor Cyan
if (-not $IsAdmin) {
    Write-Host "💡 当前为普通用户权限运行（足够扫描绝大多数项目；如需清理系统更新缓存可右键以管理员运行）。" -ForegroundColor Yellow
} else {
    Write-Host "✅ 当前已具备管理员权限，可完整扫描所有系统级缓存目录。" -ForegroundColor Green
}

# 显示 C 盘与目标数据盘当前剩余空间概览
foreach ($drv in @('C', '${dataDrive}')) {
    $psDrv = Get-PSDrive -Name $drv -ErrorAction SilentlyContinue
    if ($null -ne $psDrv -and ($psDrv.Used + $psDrv.Free) -gt 0) {
        $total = $psDrv.Used + $psDrv.Free
        $freePct = [Math]::Round(($psDrv.Free / $total) * 100, 1)
        Write-Host ("📊 [{0}: 盘状态] 总容量 {1} | 可用空间 {2} ({3}%)" -f $drv, (Format-Size $total), (Format-Size $psDrv.Free), $freePct) -ForegroundColor White
    }
}`);

    // ==================== 1. Windows 系统级项目 ====================
    if (selectedSet.has('user_temp')) {
      blocks.push(`# [1] 当前用户临时文件夹 (%TEMP%)
Collect-SafeFiles -TaskTitle '当前用户临时文件 (%TEMP%)' \`
    -WhyReason '软件安装、解压与运行时遗留的临时草稿文件，关闭软件后已无保留价值' \`
    -TargetFolders @($env:TEMP)`);
    }

    if (selectedSet.has('win_temp')) {
      blocks.push(`# [2] Windows 系统级临时目录 (C:\\Windows\\Temp)
if ($IsAdmin) {
    Collect-SafeFiles -TaskTitle 'Windows 系统级临时目录 (C:\\Windows\\Temp)' \`
        -WhyReason 'Windows 后台服务与驱动安装完成后留下的历史临时文件' \`
        -TargetFolders @("$env:SystemRoot\\Temp")
} else {
    Write-Host ''
    Write-Host "ℹ️ [跳过] C:\\Windows\\Temp 需要右键“以管理员身份运行”方可扫描清理。" -ForegroundColor Yellow
}`);
    }

    if (selectedSet.has('win_update_cache')) {
      blocks.push(`# [3] Windows 更新已下载补丁缓存 (SoftwareDistribution\\Download)
if ($IsAdmin) {
    Collect-SafeFiles -TaskTitle 'Windows 系统更新下载安装包缓存' \`
        -WhyReason '系统更新安装完毕后遗留在本地的旧补丁安装包，清理不影响当前系统版本' \`
        -TargetFolders @("$env:SystemRoot\\SoftwareDistribution\\Download")
} else {
    Write-Host ''
    Write-Host "ℹ️ [跳过] Windows 更新下载缓存需要右键“以管理员身份运行”方可扫描清理。" -ForegroundColor Yellow
}`);
    }

    if (selectedSet.has('wer_crash_dumps')) {
      blocks.push(`# [4] 程序崩溃报告与错误内存转储 (WER & CrashDumps)
Collect-SafeFiles -TaskTitle '程序崩溃诊断报告与转储快照 (WER / CrashDumps)' \`
    -WhyReason '软件意外闪退时生成的程序员调试快照，普通用户无需保留' \`
    -TargetFolders @(
        "$env:LOCALAPPDATA\\Microsoft\\Windows\\WER",
        "$env:LOCALAPPDATA\\CrashDumps",
        "$env:ProgramData\\Microsoft\\Windows\\WER"
    )`);
    }

    if (selectedSet.has('thumb_cache')) {
      blocks.push(`# [5] 资源管理器缩略图缓存 (thumbcache_*.db)
Collect-SafeFiles -TaskTitle '资源管理器缩略图数据库缓存' \`
    -WhyReason '历史浏览大量图片视频积累的预览图缓存，不会影响任何真实照片或视频原件' \`
    -TargetFolders @("$env:LOCALAPPDATA\\Microsoft\\Windows\\Explorer") \`
    -IncludePatterns @('thumbcache_*.db')`);
    }

    if (selectedSet.has('win_old_recycle_check')) {
      blocks.push(`# [6] 【只读体检】Windows.old 旧系统升级备份与回收站空间占用诊断
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "🩺 [只读体检] 系统升级旧备份 (Windows.old) 与回收站占用检查" -ForegroundColor Cyan
$winOldPath = 'C:\\Windows.old'
if (Test-Path -LiteralPath $winOldPath) {
    $winOldSize = (Get-ChildItem -LiteralPath $winOldPath -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    Write-Host ("   ⚠️ 检测到 C:\\Windows.old 旧系统备份，约占用 {0}！" -f (Format-Size $winOldSize)) -ForegroundColor Yellow
    Write-Host "      安全清理方法：按 Win+R 输入 cleanmgr 回车 -> 选择 C 盘 -> 点击【清理系统文件】-> 勾选【以前的 Windows 安装】即可官方无损释放。" -ForegroundColor Gray
} else {
    Write-Host "   ✨ 未发现 C:\\Windows.old 旧系统残留。" -ForegroundColor DarkGreen
}

foreach ($drvLetter in @('C', '${dataDrive}')) {
    $rbPath = Join-Path "$($drvLetter):\\" '$Recycle.Bin'
    if (Test-Path -LiteralPath $rbPath) {
        $rbBytes = (Get-ChildItem -LiteralPath $rbPath -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
        if ($rbBytes -gt 10MB) {
            Write-Host ("   🗑️ [{0}: 盘回收站] 当前存放有 {1} 已删除文件（本脚本绝不自动清空回收站，方便您随时还原误删文件）。" -f $drvLetter, (Format-Size $rbBytes)) -ForegroundColor Yellow
        }
    }
}`);
    }

    // ==================== 2. 办公与社交软件专清 ====================
    if (selectedSet.has('browser_web_cache')) {
      blocks.push(`# [7] 主流浏览器网页静态缓存（严格排除 Cookies、账号密码 Login Data、书签与历史记录）
$browserCacheDirs = New-Object System.Collections.Generic.List[string]
$chromiumRoots = @(
    "$env:LOCALAPPDATA\\Microsoft\\Edge\\User Data",
    "$env:LOCALAPPDATA\\Google\\Chrome\\User Data",
    "$env:LOCALAPPDATA\\BraveSoftware\\Brave-Browser\\User Data"
)
foreach ($root in $chromiumRoots) {
    if (Test-Path -LiteralPath $root) {
        $profiles = Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' }
        foreach ($prof in $profiles) {
            $browserCacheDirs.Add((Join-Path $prof.FullName 'Cache\\Cache_Data'))
            $browserCacheDirs.Add((Join-Path $prof.FullName 'Code Cache'))
            $browserCacheDirs.Add((Join-Path $prof.FullName 'GPUCache'))
        }
    }
}
$ffProfilesRoot = "$env:LOCALAPPDATA\\Mozilla\\Firefox\\Profiles"
if (Test-Path -LiteralPath $ffProfilesRoot) {
    Get-ChildItem -LiteralPath $ffProfilesRoot -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $browserCacheDirs.Add((Join-Path $_.FullName 'cache2\\entries'))
    }
}
Collect-SafeFiles -TaskTitle '浏览器网页图片与脚本静态缓存 (Edge/Chrome/Brave/Firefox)' \`
    -WhyReason '仅清理静态网页资源缓存；100% 保护保存的密码、Cookies 登录状态、收藏夹书签与历史记录' \`
    -TargetFolders $browserCacheDirs.ToArray()`);
    }

    if (selectedSet.has('wechat_safe_clean')) {
      blocks.push(`# [8] 微信 PC 版空间分项透视 + 纯临时浏览缓存安全清理（100% 保护聊天记录与接收的办公文件）
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "💬 [防误删专清] 微信 PC 版存储位置定位与分项体积透视" -ForegroundColor Cyan
$wechatRoots = New-Object System.Collections.Generic.List[string]
$defaultDoc = [Environment]::GetFolderPath('MyDocuments')
foreach ($candidate in @(
    (Join-Path $defaultDoc 'WeChat Files'),
    (Join-Path $defaultDoc 'xwechat_files'),
    "${dataDrive}:\\WeChat Files",
    "${dataDrive}:\\Documents\\WeChat Files",
    "${dataDrive}:\\xwechat_files"
)) {
    if (-not [string]::IsNullOrWhiteSpace($candidate) -and (Test-Path -LiteralPath $candidate) -and -not $wechatRoots.Contains($candidate)) {
        $wechatRoots.Add($candidate)
    }
}

$wechatSafeCacheDirs = New-Object System.Collections.Generic.List[string]
if ($wechatRoots.Count -eq 0) {
    Write-Host "   ℹ️ 未在默认文档目录或 ${dataDrive} 盘常见位置检测到微信数据目录。" -ForegroundColor Gray
} else {
    foreach ($wxRoot in $wechatRoots) {
        Write-Host "   📂 定位到微信数据总目录: $wxRoot" -ForegroundColor White
        $accDirs = Get-ChildItem -LiteralPath $wxRoot -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -notin @('All Users', 'Applet', 'WMPF') }
        foreach ($acc in $accDirs) {
            $chatMediaBytes = [long]0
            foreach ($sub in @('FileStorage\\MsgAttach', 'FileStorage\\Image', 'FileStorage\\Video', 'msg\\attach', 'msg\\video')) {
                $p = Join-Path $acc.FullName $sub
                if (Test-Path -LiteralPath $p) {
                    $chatMediaBytes += (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
                }
            }
            $recvFileBytes = [long]0
            foreach ($sub in @('FileStorage\\File', 'msg\\file')) {
                $p = Join-Path $acc.FullName $sub
                if (Test-Path -LiteralPath $p) {
                    $recvFileBytes += (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
                }
            }
            foreach ($cacheSub in @('FileStorage\\Cache', 'Cache', 'cache')) {
                $cp = Join-Path $acc.FullName $cacheSub
                if (Test-Path -LiteralPath $cp) { $wechatSafeCacheDirs.Add($cp) }
            }
            if (($chatMediaBytes + $recvFileBytes) -gt 10MB) {
                Write-Host ("      👤 账号目录 [{0}]: 聊天图片/视频占用 {1} | 接收的办公文档占用 {2} (已受保护不自动删除)" -f $acc.Name, (Format-Size $chatMediaBytes), (Format-Size $recvFileBytes)) -ForegroundColor Yellow
            }
        }
        $appletCache = Join-Path $wxRoot 'Applet'
        if (Test-Path -LiteralPath $appletCache) {
            $appletBytes = (Get-ChildItem -LiteralPath $appletCache -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
            if ($appletBytes -gt 20MB) {
                Write-Host ("      🧩 微信小程序本地包占用: {0}" -f (Format-Size $appletBytes)) -ForegroundColor Gray
            }
        }
    }
    Write-Host "      💡 提示：如需瘦身几十 GB 聊天视频，建议在微信左下角【设置 -> 存储空间 -> 管理】按群聊勾选清理最安全。" -ForegroundColor Gray
}
if ($wechatSafeCacheDirs.Count -gt 0) {
    Collect-SafeFiles -TaskTitle '微信 PC 版纯临时浏览缓存 (FileStorage\\Cache)' \`
        -WhyReason '朋友圈、公众号网页与临时预览缓存，清理绝不删除任何聊天文字、聊天原图或接收的办公文件' \`
        -TargetFolders $wechatSafeCacheDirs.ToArray()
}`);
    }

    if (selectedSet.has('qq_dingtalk_cache')) {
      blocks.push(`# [9] QQ / 钉钉 / 企业微信 临时视图与内置网页缓存（严格排除 FileRecv 接收文件目录）
$officeImCaches = @(
    "$env:APPDATA\\DingTalk\\globalStorage\\cache",
    "$env:LOCALAPPDATA\\DingTalk\\Cache",
    "$env:APPDATA\\Tencent\\QQ\\Temp",
    "$env:LOCALAPPDATA\\Tencent\\QQNT\\Cache"
)
Collect-SafeFiles -TaskTitle 'QQ / 钉钉 临时网页与图片缓存（保护 FileRecv 接收文件）' \`
    -WhyReason '办公软件内置浏览器与临时缩略图缓存，绝不触碰接收保存的正式办公文档' \`
    -TargetFolders $officeImCaches`);
    }

    if (selectedSet.has('downloads_old_installers')) {
      blocks.push(`# [10] “下载 (Downloads)”文件夹超过 30 天的陈旧大型安装包归集
$downloadsFolder = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
$installerCutoff = (Get-Date).AddDays(-30)
Collect-SafeFiles -TaskTitle '下载目录超过 30 天的陈旧软件安装包 (>10MB)' \`
    -WhyReason '软件安装完成后遗留在下载文件夹的旧安装程序（逐条展示并仅移入回收站，不碰任何文档图片）' \`
    -TargetFolders @($downloadsFolder) \`
    -IncludePatterns @('*.exe', '*.msi', '*.iso', '*.7z', '*.zip') \`
    -OlderThan $installerCutoff \`
    -MinBytes 10MB \`
    -ShowEveryFile`);
    }

    // ==================== 3. D 盘（数据盘）专项整理 ====================
    if (selectedSet.has('d_large_files_top')) {
      blocks.push(`# [11] 【只读透视】${dataDrive} 盘超大文件 Top 30 排行榜 (>${largeFileMinMB} MB)
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "📦 [只读透视] 正在扫描 ${dataDrive}: 盘大于 ${largeFileMinMB} MB 的超大文件排行榜（绝不删除任何文件）..." -ForegroundColor Cyan
if (Test-Path -LiteralPath $DataDriveRoot) {
    $minLargeBytes = [long]${largeFileMinMB} * 1MB
    $largeFiles = Get-ChildItem -LiteralPath $DataDriveRoot -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -ge $minLargeBytes -and $_.FullName -notlike '*\\$RECYCLE.BIN\\*' -and $_.FullName -notlike '*\\System Volume Information\\*' } |
        Sort-Object Length -Descending |
        Select-Object -First 30

    if ($null -ne $largeFiles -and @($largeFiles).Count -gt 0) {
        Write-Host ("   🏆 共列出 ${dataDrive}: 盘体积最大的前 {0} 个巨无霸文件：" -f @($largeFiles).Count) -ForegroundColor Green
        $rank = 1
        foreach ($lf in $largeFiles) {
            $ext = $lf.Extension.ToLower()
            $typeTag = switch -Wildcard ($ext) {
                { $_ -in @('.mp4','.mkv','.mov','.avi','.flv','.ts') } { '视频媒体'; break }
                { $_ -in @('.zip','.7z','.rar','.tar','.gz') }         { '压缩归档'; break }
                { $_ -in @('.iso','.gho','.wim','.esd','.vhdx','.vmdk') } { '系统/虚拟镜像'; break }
                { $_ -in @('.exe','.msi') }                            { '安装程序'; break }
                { $_ -in @('.pak','.pck','.bundle','.upk') }           { '游戏/应用资源'; break }
                default                                                { '大型数据文件' }
            }
            Write-Host ("      #{0:D2} [{1}] ({2}) {3}  [修改于 {4:yyyy-MM-dd}]" -f $rank, (Format-Size $lf.Length), $typeTag, $lf.FullName, $lf.LastWriteTime) -ForegroundColor White
            $rank++
        }
    } else {
        Write-Host "   ✨ ${dataDrive}: 盘未发现超过 ${largeFileMinMB} MB 的超大单文件。" -ForegroundColor DarkGreen
    }
} else {
    Write-Host "   ⚠️ 未检测到 ${dataDrive}: 盘，请确认盘符是否存在。" -ForegroundColor Yellow
}`);
    }

    if (selectedSet.has('d_duplicate_finder')) {
      blocks.push(`# [12] 【只读查重】${dataDrive} 盘重复大文件精准查重 (>20 MB，字节大小初筛 + SHA-256 指纹精筛)
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "🧬 [只读查重] 正在对 ${dataDrive}: 盘 >20 MB 的文件进行 SHA-256 字节级精准查重..." -ForegroundColor Cyan
if (Test-Path -LiteralPath $DataDriveRoot) {
    $sameSizeGroups = Get-ChildItem -LiteralPath $DataDriveRoot -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -ge 20MB -and $_.FullName -notlike '*\\$RECYCLE.BIN\\*' -and $_.FullName -notlike '*\\System Volume Information\\*' } |
        Group-Object -Property Length |
        Where-Object { $_.Count -gt 1 }

    $dupGroupsFound = 0
    $wastedDupBytes = [long]0

    foreach ($grp in $sameSizeGroups) {
        $hashSubGroups = $grp.Group | ForEach-Object {
            $h = Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256 -ErrorAction SilentlyContinue
            if ($null -ne $h) {
                [PSCustomObject]@{ Hash = $h.Hash; File = $_ }
            }
        } | Group-Object -Property Hash | Where-Object { $_.Count -gt 1 }

        foreach ($dup in $hashSubGroups) {
            $dupGroupsFound++
            $singleSize = $dup.Group[0].File.Length
            $extraWaste = $singleSize * ($dup.Count - 1)
            $wastedDupBytes += $extraWaste
            if ($dupGroupsFound -le 15) {
                Write-Host ("   🔁 重复组 #{0} | 单文件 {1} × {2} 份 (多占空间 {3}) | SHA256前10位: {4}" -f $dupGroupsFound, (Format-Size $singleSize), $dup.Count, (Format-Size $extraWaste), $dup.Name.Substring(0,10)) -ForegroundColor Yellow
                foreach ($entry in $dup.Group) {
                    Write-Host ("      • {0}" -f $entry.File.FullName) -ForegroundColor Gray
                }
            }
        }
    }

    if ($dupGroupsFound -gt 0) {
        Write-Host ("   📌 查重汇总：共发现 {0} 组内容 100% 相同的重复大文件，累计多占空间 {1}（只读报告，请核对非软件自带公共库后手动处理副本）。" -f $dupGroupsFound, (Format-Size $wastedDupBytes)) -ForegroundColor Green
    } else {
        Write-Host "   ✨ ${dataDrive}: 盘未发现 >20 MB 的重复大文件！" -ForegroundColor DarkGreen
    }
}`);
    }

    if (selectedSet.has('d_temp_and_installers')) {
      blocks.push(`# [13] ${dataDrive} 盘明确临时目录 (${dataDrive}:\\Temp / ${dataDrive}:\\tmp) 与残留崩溃转储清理
if (Test-Path -LiteralPath $DataDriveRoot) {
    Collect-SafeFiles -TaskTitle "${dataDrive} 盘自定义临时文件夹 (${dataDrive}:\\Temp, ${dataDrive}:\\tmp)" \`
        -WhyReason '用户在数据盘建立的临时解压与中转缓存目录中的陈旧文件' \`
        -TargetFolders @("${dataDrive}:\\Temp", "${dataDrive}:\\tmp") \`
        -ShowEveryFile
}`);
    }

    if (selectedSet.has('d_empty_folders')) {
      blocks.push(`# [14] ${dataDrive} 盘软件卸载残留“100% 纯空文件夹”扫描（排除系统隐藏目录与开发工作区）
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "📁 正在扫描: ${dataDrive}: 盘卸载残留纯空文件夹（含多重白名单保护）" -ForegroundColor Cyan
if (Test-Path -LiteralPath $DataDriveRoot) {
    $emptyDirs = Get-ChildItem -LiteralPath $DataDriveRoot -Directory -Recurse -ErrorAction SilentlyContinue |
        Where-Object {
            $_.LastWriteTime -lt $CutoffTime -and
            $_.FullName -notmatch '(\\\\\\$RECYCLE\\.BIN|System Volume Information|\\\\\\.git|\\\\\\.vscode|\\\\node_modules|\\\\Program Files)' -and
            ($_.Attributes -band [System.IO.FileAttributes]::System) -eq 0 -and
            ($_.Attributes -band [System.IO.FileAttributes]::Hidden) -eq 0 -and
            @(Get-ChildItem -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue).Count -eq 0
        }
    if ($null -ne $emptyDirs -and @($emptyDirs).Count -gt 0) {
        Write-Host ("   ✅ 发现 {0} 个完全空白的残留文件夹（确认后将移入回收站）：" -f @($emptyDirs).Count) -ForegroundColor Green
        foreach ($ed in ($emptyDirs | Select-Object -First 20)) {
            Write-Host ("      • [空目录] {0}" -f $ed.FullName) -ForegroundColor DarkCyan
            $Script:RecycleQueue.Add([PSCustomObject]@{
                Kind = 'Directory'
                Task = "${dataDrive}盘残留纯空文件夹"
                Path = $ed.FullName
                Size = [long]0
            })
        }
        if (@($emptyDirs).Count -gt 20) {
            foreach ($ed in ($emptyDirs | Select-Object -Skip 20)) {
                $Script:RecycleQueue.Add([PSCustomObject]@{
                    Kind = 'Directory'
                    Task = "${dataDrive}盘残留纯空文件夹"
                    Path = $ed.FullName
                    Size = [long]0
                })
            }
            Write-Host ("      ... 及其余 {0} 个空文件夹" -f (@($emptyDirs).Count - 20)) -ForegroundColor DarkGray
        }
    } else {
        Write-Host "   ✨ ${dataDrive}: 盘未发现需要清理的卸载残留空文件夹。" -ForegroundColor DarkGreen
    }
}`);
    }

    // ==================== 4. 开发者专项缓存 ====================
    if (selectedSet.has('dev_pkg_caches')) {
      blocks.push(`# [15] 开发者包管理器下载离线缓存 (npm / Yarn / pip / uv，不触碰已安装的虚拟环境与项目依赖)
Collect-SafeFiles -TaskTitle '开发者包下载压缩包缓存 (npm / Yarn / pip / uv)' \`
    -WhyReason '仅清理历史下载留下的 .tgz / .whl 离线安装包副本，完全不影响任何已装好的运行环境与项目' \`
    -TargetFolders @(
        "$env:LOCALAPPDATA\\npm-cache\\_cacache",
        "$env:APPDATA\\npm-cache\\_cacache",
        "$env:LOCALAPPDATA\\Yarn\\Cache",
        "$env:LOCALAPPDATA\\pip\\Cache",
        "$env:LOCALAPPDATA\\uv\\cache"
    )`);
    }

    if (selectedSet.has('dev_stale_node_modules')) {
      blocks.push(`# [16] 【只读雷达】扫描超过 60 天未活跃老项目的 node_modules 空间占用
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "🕸️ [只读雷达] 正在检索超过 60 天未改动的休眠项目 node_modules（仅生成清单不删除）..." -ForegroundColor Cyan
$devSearchRoots = @($env:USERPROFILE)
if (Test-Path -LiteralPath $DataDriveRoot) { $devSearchRoots += $DataDriveRoot }
$staleCutoff = (Get-Date).AddDays(-60)
$foundNm = New-Object System.Collections.Generic.List[PSObject]

foreach ($sRoot in $devSearchRoots) {
    $nmDirs = Get-ChildItem -LiteralPath $sRoot -Directory -Filter 'node_modules' -Recurse -Depth 4 -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notlike '*\\node_modules\\*\\node_modules*' -and $_.FullName -notlike '*\\AppData\\*' }
    foreach ($nm in $nmDirs) {
        $parentProj = $nm.Parent
        $pkgJson = Join-Path $parentProj.FullName 'package.json'
        if ((Test-Path -LiteralPath $pkgJson) -and ((Get-Item -LiteralPath $pkgJson).LastWriteTime -lt $staleCutoff) -and ($nm.LastWriteTime -lt $staleCutoff)) {
            $nmBytes = (Get-ChildItem -LiteralPath $nm.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
            if ($nmBytes -gt 30MB) {
                $foundNm.Add([PSCustomObject]@{ Path = $nm.FullName; Bytes = $nmBytes; LastTouch = $nm.LastWriteTime })
            }
        }
    }
}
if ($foundNm.Count -gt 0) {
    $totalNmBytes = ($foundNm | Measure-Object -Property Bytes -Sum).Sum
    Write-Host ("   📌 共发现 {0} 个休眠老项目的 node_modules，合计占用 {1}：" -f $foundNm.Count, (Format-Size $totalNmBytes)) -ForegroundColor Yellow
    foreach ($item in ($foundNm | Sort-Object Bytes -Descending | Select-Object -First 15)) {
        Write-Host ("      • [{0}] {1} (最后更新: {2:yyyy-MM-dd})" -f (Format-Size $item.Bytes), $item.Path, $item.LastTouch) -ForegroundColor White
    }
    Write-Host "      💡 以上老项目只要保留 package.json，手动删除 node_modules 后未来随时执行 npm install 即可恢复。" -ForegroundColor Gray
} else {
    Write-Host "   ✨ 未在浅层工作目录发现超过 60 天且 >30MB 的僵尸 node_modules。" -ForegroundColor DarkGreen
}`);
    }

    if (selectedSet.has('dev_wsl_docker_vhdx')) {
      blocks.push(`# [17] 【只读体检】WSL2 / Docker 虚拟磁盘 (ext4.vhdx) 体积膨胀检测
Write-Host ''
Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "🐳 [只读体检] 检测 WSL2 与 Docker Desktop 虚拟磁盘 (.vhdx) 占用大小" -ForegroundColor Cyan
$vhdxCandidates = New-Object System.Collections.Generic.List[System.IO.FileInfo]
foreach ($vRoot in @("$env:LOCALAPPDATA\\Docker\\wsl", "$env:LOCALAPPDATA\\Packages")) {
    if (Test-Path -LiteralPath $vRoot) {
        Get-ChildItem -LiteralPath $vRoot -Filter '*.vhdx' -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object { $vhdxCandidates.Add($_) }
    }
}
if ($vhdxCandidates.Count -gt 0) {
    foreach ($vf in $vhdxCandidates) {
        Write-Host ("   💿 发现虚拟硬盘 [{0}]: {1}" -f (Format-Size $vf.Length), $vf.FullName) -ForegroundColor Yellow
    }
    Write-Host "      ⚠️ 切勿直接删除 .vhdx 文件！若删完 Docker 镜像后体积仍巨大，可在执行 wsl --shutdown 后使用 Optimize-VHD 或 diskpart compact vdisk 安全回收空闲块。" -ForegroundColor Gray
} else {
    Write-Host "   ✨ 未检测到默认位置的 Docker / WSL2 巨型 .vhdx 虚拟硬盘。" -ForegroundColor DarkGreen
}`);
    }

    // ==================== 第二阶段：确认与移入回收站 ====================
    blocks.push(`# ============================================================================
# 第二阶段：扫描结果汇总与人工确认（安全移入 Windows 回收站）
# ============================================================================
Write-Host ''
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "   📋 扫描体检完成！以下是本次透明汇总报告" -ForegroundColor White
Write-Host "========================================================================" -ForegroundColor Cyan

if ($IsReadOnlyMode) {
    Write-Host "🔒 当前运行在【纯只读体检模式】：" -ForegroundColor Green
    Write-Host ("   已为您定位可安全清理缓存约 {0}（共 {1} 项），本次未移动或删除电脑上的任何文件！" -f (Format-Size $Script:TotalCandidateBytes), $Script:RecycleQueue.Count) -ForegroundColor White
} elseif ($Script:RecycleQueue.Count -eq 0) {
    Write-Host "🎉 恭喜！您勾选的清理项目当前非常干净，没有需要移入回收站的历史冗余垃圾。" -ForegroundColor Green
} else {
    Write-Host ("🧹 待移入【Windows 回收站】的冗余文件/空目录共: {0} 项" -f $Script:RecycleQueue.Count) -ForegroundColor Yellow
    Write-Host ("💾 预计可释放磁盘空间: {0}" -f (Format-Size $Script:TotalCandidateBytes)) -ForegroundColor Green
    Write-Host "🛡️ 安全保障说明：" -ForegroundColor Cyan
    Write-Host "   1. 所有文件均移入桌面【回收站】而非永久硬删除，如有需要随时打开回收站右键【还原】；" -ForegroundColor Gray
    Write-Host "   2. 正在被运行中软件占用的活跃文件（已识别保护 $($Script:LockedSkippedCount) 个）将自动跳过。" -ForegroundColor Gray
    Write-Host ''
    $answer = Read-Host "👉 请确认是否将上述预扫描出的缓存安全移入【回收站】？输入 Y 并按回车开始（输入其他任意键或直接回车取消）"

    if ($answer -eq 'Y' -or $answer -eq 'y') {
        Write-Host ''
        Write-Host "♻️ 正在安全移入 Windows 回收站，请稍候..." -ForegroundColor Cyan
        $recycledBytes = [long]0
        $recycledCount = 0
        $runtimeSkipped = 0

        foreach ($entry in $Script:RecycleQueue) {
            try {
                if ($entry.Kind -eq 'File') {
                    if (Test-Path -LiteralPath $entry.Path) {
                        $fi = Get-Item -LiteralPath $entry.Path -Force -ErrorAction Stop
                        if (Test-CanRecycleFile -FileItem $fi -LimitTime ([datetime]::MaxValue)) {
                            [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($entry.Path, 'OnlyErrorDialogs', 'SendToRecycleBin')
                            $recycledBytes += $entry.Size
                            $recycledCount++
                        } else {
                            $runtimeSkipped++
                        }
                    }
                } elseif ($entry.Kind -eq 'Directory') {
                    if ((Test-Path -LiteralPath $entry.Path) -and @(Get-ChildItem -LiteralPath $entry.Path -Force -ErrorAction SilentlyContinue).Count -eq 0) {
                        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($entry.Path, 'OnlyErrorDialogs', 'SendToRecycleBin')
                        $recycledCount++
                    }
                }
            } catch {
                $runtimeSkipped++
            }
        }

        Write-Host ''
        Write-Host ("✅ 清理完成！已成功将 {0} 项冗余缓存（共 {1}）安全移入【回收站】！" -f $recycledCount, (Format-Size $recycledBytes)) -ForegroundColor Green
        if ($runtimeSkipped -gt 0) {
            Write-Host ("   （注：有 {0} 个文件刚被后台程序占用，已自动安全跳过）" -f $runtimeSkipped) -ForegroundColor DarkGray
        }
        Write-Host "💡 建议：正常使用电脑一两天确认一切顺畅后，再手动右键清空桌面【回收站】即可彻底腾出硬盘容量。" -ForegroundColor Yellow
    } else {
        Write-Host ''
        Write-Host "⏹️ 您已取消清理操作，电脑上的任何文件均未发生改动。" -ForegroundColor Yellow
    }
}`);

    return {
      psCode: blocks.join('\r\n\r\n'),
      hasRecycleTasks
    };
  }

  /**
   * 封装为双击可直接运行的透明 .bat 混合脚本（纯 ASCII CRLF 引导头 + UTF-8 无混淆透明 PowerShell 源码）
   * 已经过 Windows 10/11 cmd.exe (chcp 65001) + PowerShell 5.1 实机严格测试无字节偏移问题
   */
  function wrapAsBatLauncher(psCode) {
    const asciiHeader = [
      '@echo off',
      'chcp 65001 >nul',
      'title ClearDisk Safe Transparent Cleaner',
      'set "SCRIPT_SELF=%~f0"',
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = [System.IO.File]::ReadAllLines($env:SCRIPT_SELF, [System.Text.Encoding]::UTF8); Invoke-Expression ($s[8..($s.Length-1)] -join [Environment]::NewLine)"',
      'echo.',
      'pause',
      'exit /b'
    ];
    const normalizedPs = psCode.replace(/\r?\n/g, '\r\n');
    return asciiHeader.join('\r\n') + '\r\n' + normalizedPs + '\r\n';
  }

  /**
   * 为不熟悉编程的普通访客生成“逐段白话解读”，证明脚本每一部分都在做什么
   */
  function generatePlainExplanation(selectedIds, options) {
    const mode = options.mode || 'confirm_recycle';
    const protectDays = options.protectDays ?? 3;
    const dataDrive = (options.dataDrive || 'D').toUpperCase();
    const selectedItems = (window.CLEANUP_ITEMS || []).filter((item) => selectedIds.includes(item.id));

    const sections = [
      {
        step: '第 1 段 · 安全锁与占用预检初始化',
        tag: '基础防护',
        detail: `加载 Windows 官方自带的回收站组件（Microsoft.VisualBasic），设定“保护最近 ${protectDays} 天内新文件”的时间线，并准备独占锁检测函数——任何正在被软件使用的文件和只读系统文件都会被自动跳过。`
      }
    ];

    selectedItems.forEach((item, idx) => {
      sections.push({
        step: `第 ${idx + 2} 段 · ${item.title}`,
        tag: item.actionType === 'readonly' ? '只读体检（不删文件）' : '预扫描算体积',
        detail: item.actionType === 'readonly'
          ? `仅以只读方式统计【${item.pathsDisplay.join('、')}】的体积或排行，在窗口打印清晰报告，绝不移动或修改任何文件。`
          : `扫描【${item.pathsDisplay.join('、')}】，列出发现的可清理大小与文件样例，先记入待处理清单，第一阶段绝不直接动手删。`
      });
    });

    sections.push({
      step: `最后一段 · ${mode === 'readonly_scan' ? '输出只读体检总报告' : '人工输入 Y 二次确认 + 移入回收站'}`,
      tag: mode === 'readonly_scan' ? '零改动退出' : '回收站后悔药兜底',
      detail: mode === 'readonly_scan'
        ? '汇总显示 C 盘与 ' + dataDrive + ' 盘的诊断结果后直接结束，全程对硬盘零写入、零删除。'
        : '向你汇报预计释放的总空间后暂停等待；只有当你亲手敲下 Y 并按回车，才调用 SendToRecycleBin 把清单里的缓存移入桌面【回收站】（可随时右键还原）。'
    });

    return sections;
  }

  /**
   * 对实时生成的源码进行自动化静态安全审计（前端可视化自证清白）
   */
  function auditScript(psCode) {
    const hasNetwork = /(Invoke-WebRequest|Invoke-RestMethod|Net\.WebClient|Start-BitsTransfer|https?:\/\/)/i.test(psCode);
    const hasHardDelete = /\b(Remove-Item|del\s+\/f|erase\s+|rd\s+\/s)\b/i.test(psCode);
    const hasRegWrite = /\b(Set-ItemProperty|Remove-ItemProperty|New-ItemProperty|reg\s+delete|reg\s+add)\b/i.test(psCode);
    const usesRecycleBin = /SendToRecycleBin/.test(psCode);
    const hasUserPrompt = /Read-Host/.test(psCode);

    return [
      {
        label: '零联网外传指令',
        passed: !hasNetwork,
        desc: '不含任何 HTTP/WebRequest 网络请求，数据 100% 留在你本机'
      },
      {
        label: '零永久硬删除 (禁用 Remove-Item)',
        passed: !hasHardDelete && usesRecycleBin,
        desc: '源码中无 Remove-Item 永久删除命令，仅调用原生回收站 API'
      },
      {
        label: '零注册表删改',
        passed: !hasRegWrite,
        desc: '不篡改任何 Windows 注册表键值与开机启动项'
      },
      {
        label: '先预览后确认机制',
        passed: hasUserPrompt,
        desc: '必须先展示扫描明细，经人工输入 Y 确认后才执行清理'
      }
    ];
  }

  return {
    buildPowerShellCode,
    wrapAsBatLauncher,
    generatePlainExplanation,
    auditScript
  };
})();
