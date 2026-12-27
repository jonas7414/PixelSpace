"""Apply the Codex-only changes to the two reviewed themes, keeping site customizations."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / 'library' if (ROOT / 'library').is_dir() else ROOT.parents[1] / 'Library' / 'Jonas'
THEMES = {'KnowledgeBase':'jonasKB', 'CorgiSpace':'corgiSpace'}


def once(src, anchor, new):
    if src.count(anchor) != 1:
        raise ValueError('Unexpected theme structure')
    return src.replace(anchor, new)


def chunk(src, start, end, new):
    left = src.index(start)
    right = src.index(end, left)
    return once(src, src[left:right], new)


def adapt(theme, name, src):
    app = THEMES[theme]
    if name == theme + '.md':
        if '- codex-tools.js' in src:
            raise ValueError('Already installed')
        return once(src, 'files:\n', 'files:\n- codex-tools.js\n')
    if name in ('codex-tools.js', theme + '/AI.md'):
        return (SOURCES / name).read_text(encoding='utf-8')
    # Both reviewed releases use the same image and research modules.
    # site.py already verifies the exact previous file hashes.
    if name == 'study-desk.js':
        return (SOURCES / name).read_text(encoding='utf-8')
    if name == theme + '/image-tools.js':
        return (SOURCES / 'KnowledgeBase/image-tools.js').read_text(encoding='utf-8')
    if name == theme + '/Editor.md':
        src = once(src,'pcall(system.invokeFunction,"silverbullet-ai.chat",{','pcall('+app+'.codexAsk,{')
        src = src.replace('將選取的文字傳送至目前的 AI 供應商？','只將選取的文字傳送至 Codex Studio？')
        src = src.replace('AI 未回傳結果，請檢查 silverbullet-ai 與模型設定。','請確認 Codex Studio 綁定、模型或縮短選取範圍。')
        src = once(src,'if result.response:find(tick..tick..tick.."[ \\t]*space%-") then',
                   '''if result.response:lower():find("space%-lua") or result.response:lower():find("space%-style")
      or result.response:lower():find("space%-script") or result.response:find("${",1,true) then''')
        if '  if kind=="codex" then' in src:
            src = chunk(src, '  if kind=="codex" then', '  if kind=="undo" then', '')
        src = once(src,'  if kind=="undo" then','  if kind=="codex" then return '+app+'.openCodex() end\n  if kind=="undo" then')
        if 'local aiGroups=' in src:
            src = chunk(src,'  local aiGroups=', '  add(dom.span{class="ps-write-space"})',
                        '  if hasAI then\n    add(dropdown("ai","AI",tr("AI 文字工具","AI writing tools"),{{tr("選取文字","Selected text"),table.unpack(ai)}}))\n  end\n')
        src = once(src,'{{tr("選取文字","Selected text"),table.unpack(ai)}}','{{tr("助理","Assistant"),{"codex","Codex"}},{tr("選取文字","Selected text"),table.unpack(ai)}}')
        if 'local function hasAssistant(win)' in src:
            src = chunk(src,'-- Use the same live registry as system.listCommands.', '-- Keep the toolbar outside', '')
        src = once(src,'local dispose\nlocal function mount()', 'local dispose, mounted\nlocal function mount()')
        src = once(src,'  local function retire()\n    saveStatus=nil', '  local function retire()\n    mounted=nil\n    saveStatus=nil')
        src = once(src,'  col.prepend(host)\n', '  col.prepend(host)\n  mounted={host=host,page=page,theme=active,hasAI=hasAI,p=p,dom=view and view.dom}\n')
        reuse = '''  -- Same-page notifications and theme reassertions must not tear down
  -- the active popover, image menu or chart editor. Recheck permissions
  -- above and only reuse a live toolbar for this editor and settings.
  local view=win.client and win.client.editorView
  local previous=mounted
  if previous and view and view.dom and previous.dom and previous.page==page
      and previous.theme==active and previous.hasAI==hasAI
      and previous.host.isConnected and col.contains(previous.host)
      and view.dom.isSameNode(previous.dom)
      and previous.p.tabs==p.tabs and previous.p.top==p.top
      and previous.p.floating==p.floating and previous.p.folded==p.folded
      and previous.p.font==p.font and previous.p.size==p.size then
    ctrl.abort()
    updateSave("sync")
    return
  end
'''
        src = chunk(src,'  local hasAI=(p.top or p.floating) and ', '  if p.top then\n    host.appendChild(dom.div{class="ps-write-row"',
                    '  local hasAI=(p.top or p.floating) and '+app+'.codexAvailable and '+app+'.codexAvailable()\n'+reuse)
        return once(src,'image-tools.js?v=measure4-','image-tools.js?v=codex2-')
    if name == theme + '/Workspace.md':
        src = once(src,'pcall(system.invokeFunction,"silverbullet-ai.chat",{','pcall(app.codexAsk,{')
        src = src.replace('以下資料會送至目前的 AI 供應商，可能產生費用。','以下資料將送至 Codex Studio。')
        src = src.replace('未取得回答，請檢查 AI 插件或模型設定。','未取得回答，請檢查 Codex 綁定與模型或減少片段。')
        src = src.replace('AI 建議 · 未更動筆記','Codex 建議 · 未更動筆記')
        src = src.replace('AI 工作區','Codex 工作區').replace('AI workspace','Codex workspace')
        return once(src,'study-desk.js?v=2"', 'study-desk.js?v=codex2"')
    if name == theme + '/Core.md':
        src = once(src,'pcall(system.invokeFunction,"silverbullet-ai.chat",{','pcall(app.codexAsk,{')
        src = src.replace('以下內容會送往 AI 供應商，可能產生費用。','以下內容會送至 Codex Studio。')
        src = src.replace('無法取得回答，請檢查插件和模型設定。','無法取得回答，請檢查 Codex 綁定、模型或縮小範圍。')
        src = src.replace('AI 工作區','Codex 工作區').replace('AI workspace','Codex workspace')
        src = src.replace('最多 12000 字元','最多 6000 字元').replace('#s.value>12000','#s.value>6000')
        src = once(src,'btn(tr("費用","Usage"),billing)','btn(tr("用量","Usage"),billing)')
        src = chunk(src,'  local ok,usage=pcall(function()', 'local function contextPicker',
                    '''  body.appendChild(dom.p{tr("只統計本機工作區操作。實際額度請查看 Codex 帳號。","Local workspace requests only. Check your Codex account for usage limits.")})
  panel(tr("工作區用量","Workspace usage"),body)
end

''')
        return src
    raise ValueError('Unsupported theme component')


def files(theme):
    return [theme+'.md','study-desk.js','codex-tools.js']+[theme+'/'+base for base in ['AI.md','Editor.md','Core.md','Workspace.md','image-tools.js']]
