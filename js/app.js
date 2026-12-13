/**
 * 净盘透明舱 (ClearDisk) - 前端交互主控制器
 */

(function () {
  const state = {
    activeView: 'cleaner',
    activeCategory: 'all',
    searchQuery: '',
    selectedIds: new Set(
      (window.CLEANUP_ITEMS || []).filter((i) => i.defaultChecked).map((i) => i.id)
    ),
    activePreset: 'recommended',
    previewTab: 'plain', // 'plain' | 'code'
    options: {
      mode: 'confirm_recycle', // 'confirm_recycle' | 'readonly_scan'
      protectDays: 3,
      dataDrive: 'D',
      largeFileMinMB: 200
    }
  };

  const PRESETS = {
    recommended: {
      ids: ['user_temp', 'win_temp', 'win_update_cache', 'wer_crash_dumps', 'win_old_recycle_check', 'browser_web_cache', 'wechat_safe_clean', 'd_large_files_top', 'd_duplicate_finder'],
      mode: 'confirm_recycle'
    },
    cdrive_rescue: {
      ids: ['user_temp', 'win_temp', 'win_update_cache', 'wer_crash_dumps', 'thumb_cache', 'win_old_recycle_check', 'browser_web_cache', 'wechat_safe_clean', 'qq_dingtalk_cache', 'downloads_old_installers'],
      mode: 'confirm_recycle'
    },
    ddrive_focus: {
      ids: ['wechat_safe_clean', 'd_large_files_top', 'd_duplicate_finder', 'd_temp_and_installers', 'd_empty_folders'],
      mode: 'confirm_recycle'
    },
    developer: {
      ids: ['user_temp', 'wer_crash_dumps', 'browser_web_cache', 'd_large_files_top', 'dev_pkg_caches', 'dev_stale_node_modules', 'dev_wsl_docker_vhdx'],
      mode: 'confirm_recycle'
    },
    readonly_all: {
      ids: (window.CLEANUP_ITEMS || []).map((i) => i.id),
      mode: 'readonly_scan'
    }
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function adaptDriveText(text) {
    const drv = state.options.dataDrive || 'D';
    if (drv === 'D') return text;
    return String(text)
      .replace(/D盘/g, `${drv}盘`)
      .replace(/D 盘/g, `${drv} 盘`)
      .replace(/D:\\/g, `${drv}:\\`)
      .replace(/默认 D:/g, `当前 ${drv}:`);
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3200);
  }

  // ==================== 渲染顶部分类与清理项目卡片 ====================
  function renderCategoryTabs() {
    const container = document.getElementById('categoryTabs');
    if (!container) return;

    container.innerHTML = (window.CLEANUP_CATEGORIES || [])
      .map((cat) => {
        const count =
          cat.id === 'all'
            ? window.CLEANUP_ITEMS.length
            : window.CLEANUP_ITEMS.filter((i) => i.category === cat.id).length;
        const activeCls = state.activeCategory === cat.id ? 'active' : '';
        return `
          <button type="button" class="cat-tab ${activeCls}" data-cat="${cat.id}">
            <span>${escapeHtml(adaptDriveText(cat.name))}</span>
            <span class="cat-count">${count}</span>
          </button>
        `;
      })
      .join('');

    container.querySelectorAll('.cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.getAttribute('data-cat');
        renderCategoryTabs();
        renderCleanupItems();
      });
    });
  }

  function renderCleanupItems() {
    const listEl = document.getElementById('itemsList');
    if (!listEl) return;

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = (window.CLEANUP_ITEMS || []).filter((item) => {
      if (state.activeCategory !== 'all' && item.category !== state.activeCategory) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.title,
        item.whatIsIt,
        item.whyClean,
        item.impact,
        ...(item.pathsDisplay || [])
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="cleanup-card" style="text-align:center;color:#64748b;padding:36px;">
          未找到匹配的清理项目，请尝试清空搜索词或切换上方分类。
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((item) => {
        const checked = state.selectedIds.has(item.id);
        const safetyPillCls =
          item.safetyLevel === 'safe'
            ? 'pill-safe'
            : item.safetyLevel === 'confirm'
            ? 'pill-confirm'
            : 'pill-readonly';
        const safetyDot =
          item.safetyLevel === 'safe' ? '🟢' : item.safetyLevel === 'confirm' ? '🟡' : '🔵';

        const pathsHtml = (item.pathsDisplay || [])
          .map((p) => `<span class="path-chip">${escapeHtml(adaptDriveText(p))}</span>`)
          .join('');

        return `
          <article class="cleanup-card ${checked ? 'selected' : ''}" data-card-id="${item.id}">
            <div class="card-top">
              <label class="card-check-label">
                <input type="checkbox" class="card-checkbox" data-id="${item.id}" ${checked ? 'checked' : ''} />
                <div>
                  <div class="card-title-row">
                    <span class="card-title">${escapeHtml(adaptDriveText(item.title))}</span>
                    <span class="pill pill-drive">${escapeHtml(adaptDriveText(item.driveTag))}</span>
                    <span class="pill ${safetyPillCls}">${safetyDot} ${escapeHtml(item.safetyLabel)}</span>
                    ${item.requiresAdmin ? '<span class="pill pill-admin">需管理员运行</span>' : ''}
                  </div>
                </div>
              </label>
              <div class="est-space">预计 ${escapeHtml(item.estSpace)}</div>
            </div>

            <div class="path-chips">${pathsHtml}</div>

            <div class="explain-grid">
              <div class="explain-box">
                <strong>📌 这是什么：</strong>${escapeHtml(adaptDriveText(item.whatIsIt))}
              </div>
              <div class="explain-box">
                <strong>💡 为什么能清理：</strong>${escapeHtml(adaptDriveText(item.whyClean))}
              </div>
              <div class="explain-box">
                <strong>🛡️ 清理后影响与安全边界：</strong>${escapeHtml(adaptDriveText(item.impact))}
              </div>
              <div class="explain-box">
                <strong>⚠️ 何时不建议清理：</strong>${escapeHtml(adaptDriveText(item.whenNotToClean))}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('.card-checkbox').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const id = e.target.getAttribute('data-id');
        if (e.target.checked) {
          state.selectedIds.add(id);
        } else {
          state.selectedIds.delete(id);
        }
        state.activePreset = '';
        updatePresetButtons();
        const card = listEl.querySelector(`[data-card-id="${id}"]`);
        if (card) card.classList.toggle('selected', e.target.checked);
        renderWorkbench();
      });
    });
  }

  // ==================== 渲染右侧透明生成与安全自检工作台 ====================
  function renderWorkbench() {
    const selectedArr = Array.from(state.selectedIds);
    const selectedItems = (window.CLEANUP_ITEMS || []).filter((i) => state.selectedIds.has(i.id));
    const recycleCount = selectedItems.filter((i) => i.actionType === 'recycle').length;
    const readonlyCount = selectedItems.filter((i) => i.actionType === 'readonly').length;

    const counterEl = document.getElementById('selectedCounter');
    if (counterEl) {
      counterEl.textContent = `已选 ${selectedItems.length} 项（清理 ${recycleCount} / 体检 ${readonlyCount}）`;
    }

    const { psCode } = window.ScriptGenerator.buildPowerShellCode(selectedArr, state.options);
    state._latestPsCode = psCode;

    // 1. 渲染自动化静态安全审计
    const audits = window.ScriptGenerator.auditScript(psCode);
    const auditContainer = document.getElementById('auditBadges');
    if (auditContainer) {
      auditContainer.innerHTML = audits
        .map(
          (a) => `
          <div class="audit-item" title="${escapeHtml(a.desc)}">
            <span>${a.passed ? '✅' : '⚠️'}</span>
            <span>${escapeHtml(a.label)}</span>
          </div>
        `
        )
        .join('');
    }

    // 2. 渲染预览区（白话逐段解读 vs 完整透明源码）
    const previewBox = document.getElementById('previewContainer');
    if (previewBox) {
      if (selectedItems.length === 0) {
        previewBox.innerHTML = `
          <div style="padding:36px 20px;text-align:center;color:#64748b;font-size:13.5px;">
            请在左侧至少勾选 1 个需要清理或体检的项目，这里将实时生成透明脚本与白话解读。
          </div>
        `;
      } else if (state.previewTab === 'plain') {
        const blocks = window.ScriptGenerator.generatePlainExplanation(selectedArr, state.options);
        previewBox.innerHTML = `
          <div class="plain-explain-list">
            ${blocks
              .map(
                (b) => `
              <div class="plain-step-card">
                <div class="plain-step-head">
                  <strong>${escapeHtml(adaptDriveText(b.step))}</strong>
                  <span class="plain-step-tag">${escapeHtml(b.tag)}</span>
                </div>
                <p>${escapeHtml(adaptDriveText(b.detail))}</p>
              </div>
            `
              )
              .join('')}
          </div>
        `;
      } else {
        previewBox.innerHTML = `<pre class="code-preview-pre">${escapeHtml(psCode)}</pre>`;
      }
    }

    // 3. 按钮禁用态与管理员提示
    const hasSelection = selectedItems.length > 0;
    const needsAdmin = selectedItems.some((i) => i.requiresAdmin);
    ['btnDownloadBat', 'btnDownloadPs1', 'btnCopyCode'].forEach((btnId) => {
      const btn = document.getElementById(btnId);
      if (btn) btn.disabled = !hasSelection;
    });

    const adminHintEl = document.getElementById('adminRunHint');
    if (adminHintEl) {
      adminHintEl.innerHTML = needsAdmin
        ? '<strong>💡 运行小贴士（全程透明可控）：</strong>1. 下载 <code>.bat</code> 后可先右键“用记事本编辑”随时查验源码；<br>2. 因勾选了 Windows 系统更新/系统 Temp，建议右键该文件选择<strong>「以管理员身份运行」</strong>（普通双击也能跑，系统级项会自动温和跳过）；<br>3. 第一阶段<strong>只扫描算大小绝不删文件</strong>，看到明细满意后输入 <code>Y</code> 才会安全移入回收站！'
        : '<strong>💡 运行小贴士（全程透明可控）：</strong>1. 下载后直接双击运行即可（也可右键用记事本打开查验中文注释源码）；<br>2. 第一阶段<strong>只扫描算大小绝不删文件</strong>，确认清单无误输入 <code>Y</code> 后才会移入桌面【回收站】，随时可还原！';
    }
  }

  function updatePresetButtons() {
    document.querySelectorAll('.preset-btn[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === state.activePreset);
    });
  }

  function applyPreset(presetKey) {
    const preset = PRESETS[presetKey];
    if (!preset) return;
    state.selectedIds = new Set(preset.ids);
    state.options.mode = preset.mode;
    state.activePreset = presetKey;

    const modeSelect = document.getElementById('optMode');
    if (modeSelect) modeSelect.value = preset.mode;

    updatePresetButtons();
    renderCleanupItems();
    renderWorkbench();
    showToast('已套用方案预设，右侧已实时更新透明脚本');
  }

  // ==================== 下载与复制动作 ====================
  function triggerDownload(content, filename, withBom) {
    const payload = withBom ? '\uFEFF' + content : content;
    const blob = new Blob([payload], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ==================== 渲染视图 3：Windows 原生瘦身百科 ====================
  function renderGuides() {
    const grid = document.getElementById('guidesGrid');
    if (!grid) return;
    grid.innerHTML = (window.WINDOWS_BUILT_IN_GUIDES || [])
      .map(
        (g) => `
        <article class="guide-card">
          <span class="guide-tag">${escapeHtml(g.tag)}</span>
          <h3>${escapeHtml(g.title)}</h3>
          <p class="guide-summary">${escapeHtml(g.summary)}</p>
          <ol class="guide-steps">
            ${g.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ol>
        </article>
      `
      )
      .join('');
  }

  // ==================== 视图 2：浏览器本地文件夹只读快检 ====================
  function initFolderInspector() {
    const pickBtn = document.getElementById('btnPickFolder');
    const statusEl = document.getElementById('inspectorStatus');
    const resultsEl = document.getElementById('inspectorResults');

    if (!pickBtn || !statusEl) return;

    if (!window.FolderInspector.isSupported()) {
      statusEl.innerHTML =
        '⚠️ 您当前的浏览器暂不支持本地文件夹授权读取 API（建议使用桌面版 Microsoft Edge 或 Google Chrome），您仍可直接使用「定制透明清理方案」生成全盘体检脚本。';
      pickBtn.disabled = true;
      return;
    }

    pickBtn.addEventListener('click', async () => {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        pickBtn.disabled = true;
        resultsEl.classList.remove('visible');
        statusEl.innerHTML = `🔍 正在浏览器本地只读扫描文件夹 <strong>${escapeHtml(dirHandle.name)}</strong>（零上传、零修改），请稍候...`;

        const stats = await window.FolderInspector.scanDirectory(dirHandle, (count, bytes) => {
          statusEl.innerHTML = `🔍 正在扫描 <strong>${escapeHtml(dirHandle.name)}</strong>：已分析 ${count} 个文件（累计 ${window.FolderInspector.formatBytes(bytes)}）...`;
        });

        statusEl.innerHTML = `✅ 只读扫描完成！目录 <strong>${escapeHtml(stats.rootName)}</strong> 共分析 ${stats.totalFiles} 个文件，总计占用 <strong>${window.FolderInspector.formatBytes(stats.totalBytes)}</strong>${stats.hitLimit ? '（已达单次网页快检 40,000 文件上限，超大盘建议使用主功能脚本扫描）' : ''}。全程未修改任何文件。`;
        renderInspectorResults(stats);
        resultsEl.classList.add('visible');
      } catch (err) {
        if (err && err.name === 'AbortError') {
          statusEl.textContent = '已取消选择文件夹。您可以随时选择 D 盘某个文件夹或“下载 (Downloads)”目录进行只读空间透视。';
        } else {
          statusEl.textContent = '无法读取该系统受保护目录（浏览器安全沙箱禁止直接选 C:\\Windows 等系统目录，系统级缓存请使用切页 1 的透明脚本清理；普通 D 盘子文件夹或下载目录可正常选择）。';
        }
      } finally {
        pickBtn.disabled = false;
      }
    });
  }

  function renderInspectorResults(stats) {
    const fmt = window.FolderInspector.formatBytes;
    const summaryEl = document.getElementById('inspectorSummary');
    const distBarEl = document.getElementById('inspectorDistBar');
    const catGridEl = document.getElementById('inspectorCatGrid');
    const staleWrapEl = document.getElementById('inspectorStaleWrap');
    const topFilesBody = document.getElementById('inspectorTopFilesBody');

    const staleBytes = stats.staleInstallers.reduce((acc, f) => acc + f.size, 0);

    summaryEl.innerHTML = `
      <div class="stat-tile">
        <span>所选目录</span>
        <strong>${escapeHtml(stats.rootName)}</strong>
      </div>
      <div class="stat-tile">
        <span>总占用空间</span>
        <strong>${fmt(stats.totalBytes)}</strong>
      </div>
      <div class="stat-tile">
        <span>扫描文件总数</span>
        <strong>${stats.totalFiles.toLocaleString()} 个</strong>
      </div>
      <div class="stat-tile">
        <span>超30天旧安装包/临时转储</span>
        <strong style="color:#d97706;">${fmt(staleBytes)} (${stats.staleInstallers.length}个)</strong>
      </div>
    `;

    const catList = Object.values(stats.categories).sort((a, b) => b.bytes - a.bytes);
    distBarEl.innerHTML = catList
      .map((c) => {
        const pct = stats.totalBytes > 0 ? Math.max((c.bytes / stats.totalBytes) * 100, 0.8) : 0;
        return `<div style="width:${pct.toFixed(2)}%;background:${c.color};" title="${escapeHtml(c.name)}: ${fmt(c.bytes)}"></div>`;
      })
      .join('');

    catGridEl.innerHTML = catList
      .map((c) => {
        const pct = stats.totalBytes > 0 ? ((c.bytes / stats.totalBytes) * 100).toFixed(1) : '0.0';
        return `
          <div class="cat-stat-card">
            <div class="cat-stat-head">
              <span><i class="dot" style="background:${c.color};"></i>${escapeHtml(c.name)}</span>
              <span>${fmt(c.bytes)} (${pct}%)</span>
            </div>
            <p>共 ${c.count} 个文件 · ${escapeHtml(c.advice)}</p>
          </div>
        `;
      })
      .join('');

    if (stats.staleInstallers.length > 0) {
      staleWrapEl.innerHTML = `
        <h3 style="font-size:16px;margin-bottom:6px;">🧹 发现可优先清理的陈旧安装包与临时文件（>30天且>5MB）</h3>
        <p style="font-size:13px;color:#64748b;margin-bottom:8px;">以下通常是早已安装完软件后遗留的旧安装包或崩溃日志，确认不再需要后可在资源管理器中移入回收站：</p>
        <div class="file-table-wrap" style="margin-bottom:24px;">
          <table class="file-table">
            <thead>
              <tr>
                <th>相对路径</th>
                <th>类型说明</th>
                <th>占用大小</th>
                <th>最后修改日期</th>
              </tr>
            </thead>
            <tbody>
              ${stats.staleInstallers
                .slice(0, 15)
                .map(
                  (f) => `
                <tr>
                  <td style="font-family:Consolas,monospace;word-break:break-all;">${escapeHtml(f.path)}</td>
                  <td>${escapeHtml(f.categoryName)}</td>
                  <td style="font-weight:700;color:#b45309;white-space:nowrap;">${fmt(f.size)}</td>
                  <td style="white-space:nowrap;">${new Date(f.lastModified).toISOString().slice(0, 10)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      staleWrapEl.innerHTML = '';
    }

    topFilesBody.innerHTML = stats.largestFiles
      .map(
        (f, idx) => `
        <tr>
          <td>#${idx + 1}</td>
          <td style="font-family:Consolas,monospace;word-break:break-all;">${escapeHtml(f.path)}</td>
          <td><span class="dot" style="background:${f.categoryColor};"></span>${escapeHtml(f.categoryName)}</td>
          <td style="font-weight:700;white-space:nowrap;">${fmt(f.size)}</td>
          <td style="white-space:nowrap;">${new Date(f.lastModified).toISOString().slice(0, 10)}</td>
        </tr>
      `
      )
      .join('');
  }

  // ==================== 事件绑定初始化 ====================
  function initEvents() {
    // 顶部主导航切页
    document.querySelectorAll('.nav-tab[data-view]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const view = tab.getAttribute('data-view');
        state.activeView = view;
        document.querySelectorAll('.nav-tab[data-view]').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll('.view-section').forEach((sec) => {
          sec.classList.toggle('active', sec.id === `view-${view}`);
        });
      });
    });

    // 快捷预设按钮
    document.querySelectorAll('.preset-btn[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPreset(btn.getAttribute('data-preset'));
      });
    });

    const clearAllBtn = document.getElementById('btnClearSelection');
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', () => {
        state.selectedIds.clear();
        state.activePreset = '';
        updatePresetButtons();
        renderCleanupItems();
        renderWorkbench();
      });
    }

    // 搜索框
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value || '';
        renderCleanupItems();
      });
    }

    // 右侧安全参数设置
    document.getElementById('optMode')?.addEventListener('change', (e) => {
      state.options.mode = e.target.value;
      renderWorkbench();
    });

    document.getElementById('optProtectDays')?.addEventListener('change', (e) => {
      state.options.protectDays = Number(e.target.value);
      renderWorkbench();
    });

    document.getElementById('optDataDrive')?.addEventListener('change', (e) => {
      state.options.dataDrive = e.target.value;
      renderCategoryTabs();
      renderCleanupItems();
      renderWorkbench();
    });

    // 白话解读 vs 完整源码 Tab 切换
    document.querySelectorAll('.preview-tab[data-ptab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.previewTab = btn.getAttribute('data-ptab');
        document.querySelectorAll('.preview-tab[data-ptab]').forEach((b) => b.classList.toggle('active', b === btn));
        renderWorkbench();
      });
    });

    // 下载与复制按钮
    document.getElementById('btnDownloadBat')?.addEventListener('click', () => {
      if (!state._latestPsCode) return;
      const batText = window.ScriptGenerator.wrapAsBatLauncher(state._latestPsCode);
      const drv = state.options.dataDrive || 'D';
      // 注意：.bat 采用纯 ASCII CRLF 引导头 + UTF-8 无 BOM，避免 cmd.exe 识别 BOM 报错
      triggerDownload(batText, `ClearDisk_Safe_C_and_${drv}.bat`, false);
      showToast('✅ 已下载透明清理脚本 (.bat)！先扫描预览，确认输入 Y 后才移入回收站');
    });

    document.getElementById('btnDownloadPs1')?.addEventListener('click', () => {
      if (!state._latestPsCode) return;
      const drv = state.options.dataDrive || 'D';
      // 注意：.ps1 附带 UTF-8 BOM，确保中文 Windows PowerShell 5.1 读取中文注释永不乱码
      triggerDownload(state._latestPsCode, `ClearDisk_Safe_C_and_${drv}.ps1`, true);
      showToast('✅ 已下载纯 PowerShell 源码 (.ps1，UTF-8 BOM 防乱码编码)');
    });

    document.getElementById('btnCopyCode')?.addEventListener('click', async () => {
      if (!state._latestPsCode) return;
      try {
        await navigator.clipboard.writeText(state._latestPsCode);
        showToast('✅ 已复制完整透明 PowerShell 代码！打开 PowerShell 窗口粘贴即可执行');
      } catch (_) {
        showToast('请切换到“完整透明源码”标签手动全选复制');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderCategoryTabs();
    renderCleanupItems();
    renderWorkbench();
    renderGuides();
    initFolderInspector();
    initEvents();
  });
})();
