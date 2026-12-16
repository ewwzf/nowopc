const pcRuntime = {
  overview: null,
  junk: null,
  folder: null,
  loading: false,
  ready: false,
  error: '',
  folderLoading: false,
  selected: new Set(),
};

function pcApi() {
  return window.adsopcDesktop && typeof window.adsopcDesktop.getOverview === 'function'
    ? window.adsopcDesktop
    : null;
}

function pcBytes(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  let v = n;
  do {
    v /= 1024;
    i += 1;
  } while (v >= 1024 && i < units.length - 1);
  return `${v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2)} ${units[i]}`;
}

function pcDate(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function pcOsLabel(overview) {
  if (!overview) return '读取中';
  if (overview.platform === 'win32') {
    const build = Number(String(overview.release).split('.')[2] || 0);
    return `${build >= 22000 ? 'Windows 11' : 'Windows 10'} · ${overview.release}`;
  }
  return `${overview.platform} · ${overview.release}`;
}

function renderPC() {
  const api = pcApi();
  if (!api) {
    return `${pageHead('COMPUTER CARE', '电脑也要<br><em>定期减负。</em>', '磁盘、临时文件和本地目录，应该有一个自己的入口。','')}
      <section class="card pc-desktop-only">${icon('pc')}<h2>电脑管理只在 Windows 桌面版可用</h2><p>浏览器不能读取本地文件夹，也不能安全清理临时文件。安装 adsopc 桌面版后，这里会显示磁盘容量、常用目录、垃圾扫描和只读文件浏览。</p><span class="demo-chip"><i></i>桌面版专属 · 不读取浏览器隐私</span></section>`;
  }

  const overview = pcRuntime.overview;
  const junk = pcRuntime.junk;
  const folder = pcRuntime.folder;
  const disks = overview?.disks || [];
  const folders = overview?.folders || [];
  const memory = overview?.memory;
  const totalFree = disks.reduce((sum, disk) => sum + disk.free, 0);
  const temp = junk?.categories.find((item) => item.id === 'temp') || { bytes: 0, count: 0 };
  const downloads = junk?.categories.find((item) => item.id === 'downloads') || { bytes: 0, count: 0 };
  const selectedBytes = (junk?.categories || []).filter((item) => pcRuntime.selected.has(item.id)).reduce((sum, item) => sum + item.bytes, 0);
  const selectedCount = (junk?.categories || []).filter((item) => pcRuntime.selected.has(item.id)).reduce((sum, item) => sum + item.count, 0);
  const memoryPct = memory ? Math.round(memory.used / memory.total * 100) : 0;
  const diskCards = disks.length ? disks.map((disk) => {
    const warn = disk.usedPct >= 85 ? ' warn' : '';
    return `<div class="pc-disk">
      <div class="pc-disk-top"><div class="pc-disk-name"><span class="pc-disk-letter">${esc(disk.letter)}</span><span class="pc-disk-copy"><strong>${esc(disk.letter)} 盘</strong><span>${esc(disk.root)}</span></span></div><span class="pc-disk-free"><b>${pcBytes(disk.free)}</b> 可用</span></div>
      <div class="pc-bar"><i${warn ? ' class="warn"' : ''} style="width:${disk.usedPct}%"></i></div>
      <div class="pc-disk-foot"><span>已用 ${pcBytes(disk.used)} / ${pcBytes(disk.total)}</span><span>${disk.usedPct}%</span></div>
    </div>`;
  }).join('') : '<div class="pc-empty">没有读取到磁盘信息。</div>';
  const folderCards = folders.length ? folders.map((folder) => `<button class="pc-folder" type="button" data-pc-quick="${esc(folder.path)}" title="${esc(folder.path)}"><span class="pc-folder-ico">${icon('folder')}</span><span class="pc-folder-copy"><strong>${esc(folder.label)}</strong><span>${folder.exists ? `${pcBytes(folder.bytes)} · ${folder.files} 个文件${folder.truncated ? ' · 已截断' : ''}` : '目录不存在'}</span></span></button>`).join('') : '';
  const junkRows = junk ? junk.categories.map((item) => `<label class="pc-junk-row"><span class="pc-junk-check"><input type="checkbox" data-pc-junk="${esc(item.id)}" ${pcRuntime.selected.has(item.id) ? 'checked' : ''}></span><span class="pc-junk-copy"><strong>${esc(item.label)}</strong><span>${item.id === 'temp' ? '7 天前的临时文件' : item.id === 'crash' ? '.dmp 崩溃转储' : '30 天前的 exe / msi / zip / iso'} · ${item.permanent ? '永久删除' : '移到回收站'}</span><span class="path">${esc(item.root)}</span></span><span class="pc-junk-size"><strong>${pcBytes(item.bytes)}</strong><span>${item.count} 项</span></span></label>`).join('') : '<div class="pc-loading"><i></i><i></i><i></i> 正在扫描本机垃圾</div>';
  const browserRows = folder ? folder.items.map((item) => {
    const ext = item.isDir ? 'DIR' : (item.ext ? item.ext.replace('.', '').slice(0, 4).toUpperCase() : 'FILE');
    return `<button class="pc-file-row" type="button" data-pc-entry="${esc(item.path)}" data-pc-type="${item.isDir ? 'dir' : 'file'}" title="${esc(item.path)}"><span class="pc-file-ico ${item.isDir ? 'dir' : ''}">${item.isDir ? icon('folder') : esc(ext)}</span><span class="pc-file-name"><strong>${esc(item.name)}</strong><span>${item.isDir ? '文件夹' : esc(ext)}</span></span><span class="pc-file-size">${item.isDir ? '文件夹' : pcBytes(item.size)}</span><span class="pc-file-date">${pcDate(item.mtime)}</span></button>`;
  }).join('') : '';
  const parentRow = folder && folder.parent ? `<button class="pc-file-row" type="button" data-pc-entry="${esc(folder.parent)}" data-pc-type="dir"><span class="pc-file-ico dir">${icon('chev')}</span><span class="pc-file-name"><strong>上一级</strong><span>返回父文件夹</span></span><span class="pc-file-size">文件夹</span><span class="pc-file-date">—</span></button>` : '';
  const folderCopy = !folder ? '<div class="pc-loading"><i></i><i></i><i></i> 正在读取文件夹</div>' : folder.items.length ? `${parentRow}${browserRows}` : `${parentRow}<div class="pc-empty">这个文件夹是空的。</div>`;
  const systemRows = overview ? [
    ['用户名', overview.user],
    ['电脑名', overview.host],
    ['系统', pcOsLabel(overview)],
    ['处理器', overview.cpu],
    ['内存', `${pcBytes(memory?.used)} / ${pcBytes(memory?.total)}`],
    ['本地目录', overview.home],
  ].map(([k, v]) => `<div class="pc-sys-row"><span>${k}</span><strong title="${esc(v)}">${esc(v)}</strong></div>`).join('') : '<div class="pc-loading"><i></i><i></i><i></i> 正在读取系统信息</div>';
  const subtitle = overview ? `${overview.user} · ${overview.host} · ${pcOsLabel(overview)}。只读浏览本地文件夹，清理前会再次确认。` : '正在读取磁盘、常用文件夹与本机垃圾……';

  return `${pageHead('COMPUTER CARE', '电脑也要<br><em>定期减负。</em>', subtitle, `<button class="btn btn-ghost" data-pc-action="choose">${icon('folder')}选择文件夹</button><button class="btn btn-primary" data-pc-action="rescan">${icon('refresh')}重新扫描</button>`)}
  <section class="kpi-grid pc-kpis">
    <div class="kpi"><div class="kpi-top"><span>磁盘可用</span>${icon('server')}</div><div class="kpi-val"><strong>${overview ? pcBytes(totalFree) : '—'}</strong></div><div class="kpi-foot"><span class="up">${disks.length ? `${disks.length} 个本地盘` : '读取中'}</span><span>${overview ? `${pcBytes(memory?.free)} 内存空闲` : '本机'}</span></div>${sparkBars([8, 7, 9, 6, 10, 8, 11], 'soft')}</div>
    <div class="kpi"><div class="kpi-top"><span>临时文件</span>${icon('clock')}</div><div class="kpi-val"><strong>${junk ? pcBytes(temp.bytes) : '—'}</strong></div><div class="kpi-foot"><span class="up">${junk ? `${temp.count} 个 · 7 天前` : '扫描中'}</span><span>可永久删除</span></div>${sparkBars([4, 9, 5, 10, 8, 12, 7], 'warn')}</div>
    <div class="kpi"><div class="kpi-top"><span>旧安装包</span>${icon('download')}</div><div class="kpi-val"><strong>${junk ? pcBytes(downloads.bytes) : '—'}</strong></div><div class="kpi-foot"><span class="up">${junk ? `${downloads.count} 个 · 30 天前` : '扫描中'}</span><span>移入回收站</span></div>${sparkBars([7, 5, 9, 6, 12, 8, 10], 'soft')}</div>
    <div class="kpi"><div class="kpi-top"><span>内存占用</span>${icon('chart')}</div><div class="kpi-val"><strong>${memory ? `${memoryPct}%` : '—'}</strong></div><div class="kpi-foot"><span class="up">${memory ? `${pcBytes(memory.used)} 已用` : '读取中'}</span><span>${memory ? `${pcBytes(memory.total)} 总量` : '本机'}</span></div>${sparkBars([8, 8, 9, 7, 9, 8, 10], 'warn')}</div>
  </section>
  <div class="pc-layout">
    <div class="pc-main">
      <section class="card pc-disks-card"><div class="card-head"><div><span class="sec-kicker">STORAGE</span><h3>磁盘与常用文件夹</h3><p>常用目录只读统计，点击任意文件夹进入浏览。</p></div><span class="status green"><i></i>只读浏览</span></div><div class="pc-disks">${disks.length ? diskCards : '<div class="pc-loading"><i></i><i></i><i></i> 正在读取磁盘</div>'}</div><div class="pc-folders">${folderCards || '<div class="pc-empty">没有读取到常用文件夹。</div>'}</div></section>
      <section class="card pc-junk-card"><div class="card-head"><div><span class="sec-kicker">CLEANUP</span><h3>本机垃圾扫描</h3><p>只扫描固定安全目录；临时文件、崩溃转储和旧安装包。</p></div><span class="mini-count">${junk ? junk.categories.length : '—'}</span></div><div class="pc-junk-summary"><div><strong>${junk ? pcBytes(junk.totalBytes) : '扫描中'}</strong><span>本机可清理候选 · ${junk ? `${junk.totalCount} 项` : '等待扫描'}</span></div><em>${junk ? `已扫描 ${pcDate(junk.scannedAt)}` : '正在读取…'}</em></div><div class="pc-junk-list">${junkRows}</div><div class="pc-junk-foot"><span>${junk ? `已选 ${selectedCount} 项 · ${pcBytes(selectedBytes)}` : '正在扫描'}；临时文件永久删除，旧安装包移到回收站。</span><button class="btn btn-primary" type="button" data-pc-action="clean" ${selectedBytes ? '' : 'disabled'}>${icon('trash')}清理所选</button></div></section>
      <section class="card pc-browser-card"><div class="card-head"><div><span class="sec-kicker">FILES</span><h3>本地文件浏览</h3><p>只读查看，不在文件浏览里直接删除。</p></div><div class="pc-browser-actions"><button class="mini-action" type="button" data-pc-action="choose">${icon('folder')}选择文件夹</button><button class="mini-action" type="button" data-pc-action="explorer" ${folder ? '' : 'disabled'}>${icon('arrow')}资源管理器</button></div></div><div class="pc-path">${icon('folder')}<span>${esc(folder?.path || '选择一个文件夹开始浏览')}</span><em>${folder ? `${folder.items.length} 项` : '只读'}</em></div><div class="pc-file-list">${folderCopy}</div><div class="pc-junk-foot"><span>双击文件夹进入下一级；点击文件用系统默认程序打开。</span><button class="link" type="button" data-pc-action="home">返回用户目录 ${icon('arrow')}</button></div></section>
    </div>
    <aside class="pc-side">
      <section class="card pc-system"><div class="card-head"><div><span class="sec-kicker">THIS MACHINE</span><h3>这台电脑</h3><p>只在本机读取，不上传。</p></div></div><div class="pc-system-list">${systemRows}</div></section>
      <section class="card pc-safety"><div class="safety-title">${icon('shield')}<h3>安全边界</h3></div><p>这个模块不会扫描文档内容、浏览器密码或保险箱；删除操作只覆盖固定目录。</p><ul><li><i></i><span>临时文件：7 天前，永久删除</span></li><li><i></i><span>崩溃转储：.dmp，永久删除</span></li><li><i></i><span>旧安装包：30 天前，移到回收站</span></li><li><i></i><span>文件浏览：只读，不提供任意删除</span></li></ul></section>
      <section class="card pc-tip"><span class="sec-kicker">HOUSEKEEPING</span><h3>先清能确定的，<br>再处理想留的。</h3><p>不要为了“干净”删掉正在用的东西。每次只处理扫描结果，清完再刷新一次看实际释放了多少。</p><div class="tip-line">${icon('info')}清完建议重启一次资源管理器或电脑。</div></section>
    </aside>
  </div>
  <footer class="page-foot"><span>电脑管理 · 只在本机读取 · 清理前二次确认</span><span>ADSOPC · Computer Care</span></footer>`;
}

function pcEnsureLoaded(force = false) {
  const api = pcApi();
  if (!api || pcRuntime.loading || (pcRuntime.ready && !force)) return;
  pcRuntime.loading = true;
  pcRuntime.error = '';
  const safe = (promise, fallback) => promise.catch((error) => ({ ...(fallback || {}), error: error?.message || String(error) }));
  Promise.all([
    safe(api.getOverview()),
    safe(api.scanJunk()),
    safe(api.listFolder(pcRuntime.folder?.path || null)),
  ]).then(([overview, junk, folder]) => {
    if (!overview?.error) pcRuntime.overview = overview;
    if (!junk?.error) pcRuntime.junk = junk;
    if (!folder?.error) pcRuntime.folder = folder;
    pcRuntime.loading = false;
    pcRuntime.ready = true;
    pcRuntime.error = overview?.error || junk?.error || folder?.error || '';
    if (currentView() === 'pc') {
      $('#appMain').innerHTML = renderPC();
      counts();
    }
  }).catch((error) => {
    pcRuntime.loading = false;
    pcRuntime.error = error?.message || String(error);
    if (currentView() === 'pc') {
      $('#appMain').innerHTML = renderPC();
      toast(`电脑管理读取失败：${pcRuntime.error}`);
    }
  });
}

function pcLoadFolder(target, silent = false) {
  const api = pcApi();
  if (!api || !target) return;
  pcRuntime.folderLoading = true;
  api.listFolder(target).then((folder) => {
    pcRuntime.folder = folder;
    pcRuntime.folderLoading = false;
    if (currentView() === 'pc') {
      $('#appMain').innerHTML = renderPC();
    }
  }).catch((error) => {
    pcRuntime.folderLoading = false;
    if (!silent) toast(`无法打开文件夹：${error?.message || error}`);
  });
}

function pcToastError(error) {
  toast(`操作失败：${error?.message || error}`);
}

function pcAction(action) {
  const api = pcApi();
  if (!api) return;
  if (action === 'rescan') {
    pcRuntime.ready = false;
    pcEnsureLoaded(true);
    return;
  }
  if (action === 'choose') {
    api.chooseFolder().then((target) => {
      if (target) pcLoadFolder(target);
    }).catch(pcToastError);
    return;
  }
  if (action === 'home') {
    if (pcRuntime.overview?.home) pcLoadFolder(pcRuntime.overview.home);
    return;
  }
  if (action === 'explorer') {
    if (pcRuntime.folder?.path) api.openPath(pcRuntime.folder.path).catch(pcToastError);
    return;
  }
  if (action === 'clean') {
    pcConfirmClean();
  }
}

function pcConfirmClean() {
  const junk = pcRuntime.junk;
  if (!junk) return;
  const selected = junk.categories.filter((item) => pcRuntime.selected.has(item.id));
  const bytes = selected.reduce((sum, item) => sum + item.bytes, 0);
  const count = selected.reduce((sum, item) => sum + item.count, 0);
  if (!count || !bytes) {
    toast('没有可清理的文件');
    return;
  }
  const permanent = selected.filter((item) => item.permanent).map((item) => item.label).join('、') || '无';
  const trash = selected.filter((item) => !item.permanent).map((item) => item.label).join('、') || '无';
  openModal({
    eyebrow: 'CLEAN COMPUTER',
    title: '清理这些文件？',
    sub: '清理前请确认，临时文件删除后不能恢复。',
    body: `<div class="detail-copy"><p>将处理 <strong>${count}</strong> 项，共 <strong>${pcBytes(bytes)}</strong>。</p><div class="access-note">永久删除：${esc(permanent)}。移到回收站：${esc(trash)}。旧安装包可以在 Windows 回收站中恢复。</div></div>`,
    footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" style="background:#d34a4a;box-shadow:none" data-pc-confirm-clean="${selected.map((item) => item.id).join(',')}">${icon('trash')}确认清理</button>`,
  });
}

function pcCleanSelected(ids) {
  const api = pcApi();
  if (!api) return;
  const list = String(ids || '').split(',').filter((id) => ['temp', 'crash', 'downloads'].includes(id));
  if (!list.length) return;
  pcRuntime.loading = true;
  api.cleanJunk(list).then((result) => {
    closeModal();
    const failed = result.failed ? `，${result.failed} 项被占用跳过` : '';
    toast(`已处理 ${result.removed} 项，共 ${pcBytes(result.bytes)}${failed}`);
    pcRuntime.junk = null;
    pcRuntime.overview = null;
    pcRuntime.ready = false;
    pcRuntime.loading = false;
    pcEnsureLoaded(true);
  }).catch((error) => {
    pcRuntime.loading = false;
    toast(`清理失败：${error?.message || error}`);
  });
}
