from pathlib import Path
import re, sys

root = Path(__file__).parent
html_path = root / "app" / "index.html"
css = (root / "pc.css").read_text(encoding="utf-8")
js = (root / "pc.js").read_text(encoding="utf-8")

s = html_path.read_text(encoding="utf-8")

def must_replace(text, old, new, label):
    if old not in text:
        raise SystemExit(f"missing anchor: {label}")
    return text.replace(old, new, 1)

# 1) icons
icon_anchor = '<symbol id="i-bolt" viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></symbol>'
new_icons = icon_anchor + (
    '<symbol id="i-pc" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2.5"/><path d="M8 22h8M12 18v4"/></symbol>'
    '<symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M10 3h4l1 4H9l1-4Z"/><path d="M6 7l1 14h10l1-14M10 11v6M14 11v6"/></symbol>'
    '<symbol id="i-home" viewBox="0 0 24 24"><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></symbol>'
    '<symbol id="i-file" viewBox="0 0 24 24"><path d="M6 2h9l4 4v16H6z"/><path d="M15 2v5h4"/></symbol>'
)
s = must_replace(s, icon_anchor, new_icons, "icon bolt")

# 2) navigation entry
nav_anchor = '<a class="nav-link" href="#automation" data-nav="automation"><span class="nav-ico"><svg class="icon"><use href="#i-bolt"/></svg></span><span class="nav-text">自动化</span></a>'
new_nav = nav_anchor + '<a class="nav-link" href="#pc" data-nav="pc"><span class="nav-ico"><svg class="icon"><use href="#i-pc"/></svg></span><span class="nav-text">电脑管理</span><span class="nav-count">本机</span></a>'
s = must_replace(s, nav_anchor, new_nav, "nav automation")

# 3) view names
s = must_replace(
    s,
    "const VIEW_NAMES=['overview','listing','crm','platforms','global','calendar','campaigns','accounts','projects','vault','assets','analytics','automation'];",
    "const VIEW_NAMES=['overview','listing','crm','platforms','global','calendar','campaigns','accounts','projects','vault','assets','analytics','automation','pc'];",
    "VIEW_NAMES",
)

# 4) titles in renderView
s = must_replace(
    s,
    "assets:'资产管理',analytics:'数据与收入',automation:'自动化'}",
    "assets:'资产管理',analytics:'数据与收入',automation:'自动化',pc:'电脑管理'}",
    "renderView titles",
)

# 5) render map in renderView
s = must_replace(
    s,
    "assets:renderAssets,analytics:renderAnalytics,automation:renderAutomation}[v]();",
    "assets:renderAssets,analytics:renderAnalytics,automation:renderAutomation,pc:renderPC}[v]();",
    "renderView map",
)

# 6) refresh map (same map string appears again)
s = must_replace(
    s,
    "assets:renderAssets,analytics:renderAnalytics,automation:renderAutomation}[v]();counts();",
    "assets:renderAssets,analytics:renderAnalytics,automation:renderAutomation,pc:renderPC}[v]();counts();",
    "refreshAfterModal map",
)

# 7) CSS before the last style close
style_close = s.rfind("</style>")
if style_close == -1:
    raise SystemExit("missing </style>")
s = s[:style_close] + "\n/* PC MODULE */\n" + css + "\n" + s[style_close:]

# 8) JS functions before renderView
view_anchor = "function renderView(opts={}){"
s = must_replace(s, view_anchor, js + "\n" + view_anchor, "renderView function")

# 9) load after view mounts
scroll_anchor = "if(!opts.keepScroll)window.scrollTo({top:0,left:0,behavior:'instant'});"
s = must_replace(
    s,
    scroll_anchor,
    scroll_anchor + "\n if(v==='pc')pcEnsureLoaded();",
    "scroll / pc load",
)

# 10) delegated click actions at the top of the existing click listener
click_anchor = "document.addEventListener('click',e=>{\n const t=e.target;"
pc_click = """document.addEventListener('click',e=>{
 const t=e.target;
 const pcActionNode=t.closest('[data-pc-action]');
 if(pcActionNode){pcAction(pcActionNode.dataset.pcAction,pcActionNode);return}
 const pcQuick=t.closest('[data-pc-quick]');
 if(pcQuick){pcLoadFolder(pcQuick.dataset.pcQuick);return}
 const pcEntry=t.closest('[data-pc-entry]');
 if(pcEntry){const p=pcEntry.dataset.pcEntry;if(pcEntry.dataset.pcType==='dir')pcLoadFolder(p);else pcApi()?.openPath(p).catch(pcToastError);return}
 const pcConfirm=t.closest('[data-pc-confirm-clean]');
 if(pcConfirm){pcCleanSelected(pcConfirm.dataset.pcConfirmClean);return}
"""
s = must_replace(s, click_anchor, pc_click, "click handler")

# 11) checkbox change handling at the top of the existing change listener
change_anchor = "document.addEventListener('change',e=>{\n const t=e.target;"
pc_change = """document.addEventListener('change',e=>{
 const t=e.target;
 if(t.matches('[data-pc-junk]')){
  if(t.checked)pcRuntime.selected.add(t.dataset.pcJunk);else pcRuntime.selected.delete(t.dataset.pcJunk);
  if(currentView()==='pc'){$('#appMain').innerHTML=renderPC()}
  return;
 }
"""
s = must_replace(s, change_anchor, pc_change, "change handler")

# 12) Chinese copy: navigation is single click, not double click
js = js.replace("双击文件夹进入下一级；点击文件用系统默认程序打开。", "点击文件夹进入下一级；点击文件用系统默认程序打开。")

# The copy replacement happened after the JS was already inserted. Apply a final
# targeted replacement so the inserted module gets the corrected sentence.
s = s.replace("双击文件夹进入下一级；点击文件用系统默认程序打开。", "点击文件夹进入下一级；点击文件用系统默认程序打开。")

html_path.write_text(s, encoding="utf-8")
print(f"integrated pc module into {html_path} ({html_path.stat().st_size} bytes)")
