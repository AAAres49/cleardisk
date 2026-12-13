/**
 * 净盘透明舱 (ClearDisk) - 浏览器免下载本地文件夹只读快检模块
 * 利用现代浏览器原生 File System Access API (window.showDirectoryPicker, mode: 'read')
 * 让用户无需下载任何脚本即可直接在网页本地分析“下载目录”或“D盘子目录”的大文件、陈旧安装包与类型占比。
 * 100% 浏览器本地内存计算，零网络上传、零写入删除权限。
 */

window.FolderInspector = (function () {
  const CATEGORY_RULES = [
    {
      key: 'installer',
      name: '软件安装包与镜像',
      color: '#f59e0b',
      exts: new Set(['exe', 'msi', 'iso', 'wim', 'esd', 'gho', 'dmg', 'apk']),
      advice: '软件安装完成后，遗留的 .exe / .msi 安装包通常可安全移至回收站；系统镜像 .iso 若无重装需求也可归档清理。'
    },
    {
      key: 'archive',
      name: '压缩包归档',
      color: '#8b5cf6',
      exts: new Set(['zip', '7z', 'rar', 'tar', 'gz', 'bz2', 'xz']),
      advice: '若压缩包已经解压过且内容已有备份，删除重复的原始压缩包能省下一半空间（清理前建议确认非唯一备份）。'
    },
    {
      key: 'media',
      name: '视频与音频媒体',
      color: '#3b82f6',
      exts: new Set(['mp4', 'mkv', 'mov', 'avi', 'flv', 'wmv', 'webm', 'ts', 'mp3', 'wav', 'flac']),
      advice: '4K 录屏和高清视频往往是 D 盘头号占用大户，建议按下方大文件排行核对是否为过期素材。'
    },
    {
      key: 'temp',
      name: '明确临时/日志/转储文件',
      color: '#10b981',
      exts: new Set(['tmp', 'temp', 'log', 'dmp', 'bak', 'old', 'cache', 'crdownload', 'part']),
      advice: '包含程序崩溃快照 (.dmp)、未完成下载碎片 (.crdownload) 与旧日志 (.log)，确认当前未在下载后可放心清理。'
    },
    {
      key: 'docs',
      name: '办公文档与图片原件',
      color: '#06b6d4',
      exts: new Set(['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf', 'txt', 'md', 'csv', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'psd', 'ai', 'svg']),
      advice: '属于个人文档、设计稿与照片资料，请妥善保留，切勿盲目清理！'
    }
  ];

  function classifyFile(fileName, relativePath) {
    if (relativePath.includes('node_modules/')) {
      return {
        key: 'node_modules',
        name: '开发依赖 (node_modules)',
        color: '#ec4899',
        advice: '前端项目依赖目录；若该项目已长期停更且保留有 package.json，可安全删除并在未来需要时通过 npm install 恢复。'
      };
    }
    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx > -1 ? fileName.slice(dotIdx + 1).toLowerCase() : '';
    for (const rule of CATEGORY_RULES) {
      if (rule.exts.has(ext)) return rule;
    }
    return {
      key: 'other',
      name: '其他应用与数据文件',
      color: '#64748b',
      advice: '普通数据或程序运行组件文件，若属于正在使用的软件安装目录请勿随意删除。'
    };
  }

  function formatBytes(bytes) {
    if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2) + ' GB';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return bytes + ' B';
  }

  async function scanDirectory(dirHandle, onProgress) {
    const stats = {
      rootName: dirHandle.name,
      totalBytes: 0,
      totalFiles: 0,
      skippedDirs: 0,
      categories: {},
      largestFiles: [],
      staleInstallers: []
    };

    const thirtyDaysAgo = Date.now() - 30 * 24 * 3600 * 1000;
    const MAX_FILES_GUARD = 40000; // 防止用户在浏览器里选了包含百万小文件的目录导致页面卡顿

    async function walk(handle, prefix, depth) {
      if (stats.totalFiles >= MAX_FILES_GUARD || depth > 10) return;
      let entries;
      try {
        entries = handle.values();
      } catch (_) {
        stats.skippedDirs++;
        return;
      }

      for await (const entry of entries) {
        if (stats.totalFiles >= MAX_FILES_GUARD) break;
        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;

        if (entry.kind === 'directory') {
          if (entry.name === '$RECYCLE.BIN' || entry.name === 'System Volume Information' || entry.name === '.git') {
            continue;
          }
          await walk(entry, relPath, depth + 1);
        } else if (entry.kind === 'file') {
          try {
            const file = await entry.getFile();
            const size = file.size || 0;
            const cat = classifyFile(entry.name, relPath);

            stats.totalFiles++;
            stats.totalBytes += size;

            if (!stats.categories[cat.key]) {
              stats.categories[cat.key] = {
                key: cat.key,
                name: cat.name,
                color: cat.color,
                advice: cat.advice,
                bytes: 0,
                count: 0
              };
            }
            stats.categories[cat.key].bytes += size;
            stats.categories[cat.key].count++;

            const fileRecord = {
              name: entry.name,
              path: relPath,
              size,
              lastModified: file.lastModified,
              categoryName: cat.name,
              categoryColor: cat.color,
              advice: cat.advice
            };

            // 维护前 25 个最大文件
            if (stats.largestFiles.length < 25 || size > stats.largestFiles[stats.largestFiles.length - 1].size) {
              stats.largestFiles.push(fileRecord);
              stats.largestFiles.sort((a, b) => b.size - a.size);
              if (stats.largestFiles.length > 25) stats.largestFiles.pop();
            }

            // 识别超过 30 天且 > 5MB 的陈旧安装包或临时转储文件
            if ((cat.key === 'installer' || cat.key === 'temp') && size >= 5 * 1024 * 1024 && file.lastModified < thirtyDaysAgo) {
              stats.staleInstallers.push(fileRecord);
            }

            if (stats.totalFiles % 250 === 0 && typeof onProgress === 'function') {
              onProgress(stats.totalFiles, stats.totalBytes);
            }
          } catch (_) {
            // 忽略无权限文件
          }
        }
      }
    }

    await walk(dirHandle, '', 0);
    stats.staleInstallers.sort((a, b) => b.size - a.size);
    stats.hitLimit = stats.totalFiles >= MAX_FILES_GUARD;
    return stats;
  }

  return {
    isSupported: () => typeof window.showDirectoryPicker === 'function',
    formatBytes,
    scanDirectory
  };
})();
