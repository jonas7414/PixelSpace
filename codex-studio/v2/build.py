"""Assemble a private panel from a verified v1 install. Never print profiles."""
from pathlib import Path
import argparse
import hashlib
import os
import re

ROOT = Path(__file__).resolve().parent
UI = ROOT / 'browser'
THEME = ROOT.parents[1] / 'Library' / 'Jonas' / 'KnowledgeBase'
BASE = 'abd0da49f5ec73002922fce0ad4cb9eee2edc6a853602788c17d9be2ae342f11'


def replace(source, anchor, new, count=1):
    if source.count(anchor) != count:
        raise ValueError('Unexpected template structure')
    return source.replace(anchor, new)


def read(name):
    return (UI / name).read_text(encoding='utf-8').strip()


def figure_helpers():
    local = ROOT / 'figure.inc.js'
    if local.exists():
        return local.read_text(encoding='utf-8')
    def extract(theme):
        source = (theme / 'export.js').read_text(encoding='utf-8')
        start = source.index("const svgNS=")
        return source[start:source.index("function figureCode(", start)]
    shared = extract(THEME)
    if shared != extract(THEME.parent / 'CorgiSpace'):
        raise ValueError('Theme diagram helpers differ')
    return shared


def assemble(src):
    neutral, count = re.subn(r'^const profiles=.+$', 'const profiles={}', src, flags=re.M)
    if count != 1 or hashlib.sha256(neutral.encode()).hexdigest() != BASE:
        raise ValueError('Unreviewed Studio v1 sidebar. Check the source diff first.')
    original = re.search(r'^const profiles=.+$', src, re.M)[0]

    def edit(anchor, new, count=1):
        nonlocal src
        src = replace(src, anchor, new, count)

    edit('// Conversation content stays in this tab. Only the dock preference is persisted.',
         '// Studio 2.0. Generated locally. Keep site registration private.')
    edit('min(390px,38vw)', 'var(--cs-width,min(408px,43vw))', 3)
    edit('min(52dvh,530px)', 'min(70dvh,610px)', 2)
    edit('  </style>\n  <button id="tab"', read('panel.css') + '\n  </style>\n  <button id="tab"')
    edit('    </header>\n    <details>', '    </header>\n' + read('shell.html') + '\n    <details>')
    edit('    <footer><small>', read('composer.html') + '\n    <footer><small>')
    edit('<br>重新整理後清空。', '<span id="legacyHint"><br>重新整理後清空。</span><span id="progress"></span>')
    edit("const input=$('textarea')", "const input=$('section textarea')")
    # Older block-drag handlers use the first textarea. Place settings after
    # the composer in document order while the session bar stays at the top.
    edit("  const skillKey=attachSkills", "  $('main').append($('#options'))\n  const skillKey=attachSkills")
    edit('let busy=false,ready=false', 'let panel,busy=false,ready=false')
    edit('function forget(){\n    clear()', 'function forget(){\n    panel?.reset()\n    clear()')
    edit('await mcp.disconnect()\n      notice', 'await mcp.disconnect()\n      turns=[]\n      panel?.dropNotes()\n      notice')
    edit("$('#logout').hidden=!ready", "$('#logout').hidden=!ready\n    panel?.controls()")
    edit("$('#new').onclick=()=>{clear();", "$('#new').onclick=()=>{if(panel?.enabled)return panel.newChat();clear();")
    edit("JSON.stringify({action,user,prompt})",
         "JSON.stringify({action,user,prompt,studio:2,restore:action==='status'&&!panel?.enabled})")
    edit("const changed=ready&&(!data.ready||account!==next)",
         "const changed=ready&&(!data.ready||account!==next||panel?.changed(data))")
    edit("    busy=true\n    controls()\n    checkingStatus",
         "    if(action==='ask'&&panel?.enabled)return panel.send()\n    busy=true\n    controls()\n    checkingStatus")
    edit("    const same=sync(data)\n      notice.textContent=''",
         "    const same=sync(data)\n      notice.textContent=''\n      if(same)await panel?.sync(data)")
    edit('    if(skillKey(e))return', '    if(skillKey(e)||panel?.key(e))return')
    edit('host.dispose=()=>{discard();', 'host.dispose=()=>{panel?.dispose();discard();')
    edit('  d.body.append(host)\n  request(', '  d.body.append(host)\n  panel=createStudioPanel()\n  request(')
    edit("options=studioSkills.filter(s=>", "options=(input.imageSkill?[...studioSkills,input.imageSkill]:studioSkills).filter(s=>")
    edit("    const pos=line.to", "    const pos=typeof panel!=='undefined'&&panel?.cursor()?to:line.to")
    edit("label:'插入 · 第 '+job.block.line+' 行後'", "label:'插入 · 第 '+job.block.line+(typeof panel!=='undefined'&&panel?.cursor()?' 行游標處':' 行後')")
    edit('async function prepareNote(text,position){', 'async function prepareNote(text,position,local=false,limit=8000){')
    edit("筆記與問題超過 8,000 字元", "筆記與問題超過 '+(limit===8000?'8,000':'32,000')+' 字元")
    edit("draft.content.trim()&&draft.content.length<=50000,'缺少有效的新筆記內容。')",
         """draft.content.trim(),'缺少有效的新筆記內容。')
      ensure(draft.content.length<=50000,'草稿超過 50,000 字元，未寫入筆記。請縮短篇幅。')""")
    # A blank, saved page has a revision but no text the model can quote.
    # Derive this from the verified read, including when restoring a local draft.
    edit("    if(job.block){\n      ensure(job.block.doc", """    if(job.mode==='edit'&&!job.create&&!job.selection&&!job.note.text.trim())job.empty=true
    if(local)return job
    if(job.block){
      ensure(job.block.doc""")
    edit("job.create?'只輸出 JSON", "job.create||job.empty?'只輸出 JSON")
    edit("}else if(job.create){\n      ensure(typeof draft?.content",
         "}else if(job.create||job.empty){\n      ensure(typeof draft?.content")
    edit("      job.args={page:job.page+'.md',content:draft.content}",
         """      job.args={page:job.page+'.md',content:draft.content}
      if(job.empty)job.args.ifRevision=job.note.revision""")
    edit("write:'建立失敗。", "write:args.ifRevision?'寫入失敗。請重新確認筆記版本和寫入權限。':'建立失敗。")
    edit("    discard()\n    if(isNew()", "    discard()\n    panel?.clearRef()\n    if(isNew()")
    edit('<button id="connect" hidden>', '<select id="place" hidden aria-label="插入位置"><option value="line">本行下方</option><option value="cursor">游標位置</option><option value="paragraph">段落下方</option></select><button id="connect" hidden>')
    edit("$('#send').onclick=()=>request('ask')", "$('#send').onclick=()=>panel?.queueable?panel.enqueue():request('ask')")
    edit('finally{checkingStatus=false;busy=false;controls()}', 'finally{checkingStatus=false;busy=false;controls();panel?.resumed()}')
    edit('    <div id="notice"', '    <div class="strip" id="reviewQueue" hidden><button id="revert">預覽復原</button><button id="recoverDraft">重驗暫存</button><button id="removeDraft">清除暫存</button></div>\n    <div id="notice"')
    edit('<button id="apply">', '<button id="keepDraft" hidden>暫存 30 分鐘</button><button id="apply">')
    edit('    proposal=job\n', '    job.raw=answer\n    proposal=job\n')
    edit("    bubble((job.create?", "    if(typeof panel!=='undefined')panel?.rememberWrite(job,written)\n    bubble((job.create?")
    edit("    if(mcp.connected){\n      discard()", "    if(mcp.connected){\n      let clearFailed=false\n      try{await panel?.revokeDraft()}catch{clearFailed=true}\n      discard()")
    edit("      notice.textContent='已撤銷本次 MCP 授權。'", "      notice.textContent=clearFailed?'已中斷 MCP，未能清除暫存。暫存將自動到期。':'已撤銷本次 MCP 授權。'")
    edit('      const same=sync(data)', "      if(action==='logout')panel?.signedOut()\n      const same=sync(data)")
    edit("    if(changed)forget()", "    if(changed){forget();data.ready=false}")
    edit("    account=next\n", "    account=data.ready?next:''\n")
    edit("    const line=state.doc.lineAt(to>from?to-1:to)", r"""    let line=state.doc.lineAt(to>from?to-1:to)
    if(typeof panel!=='undefined'&&panel?.paragraph()){
      const contextLine=line
      while(line.to<state.doc.length){
        const next=state.doc.lineAt(line.to+1)
        if(!next.text.trim()||/^[ \t]*(?:#{1,6}(?:\s|$)|[`~]{3}|>|\d{1,9}[.)]\s|[-*+]\s)/.test(next.text))break
        line=next
      }
      if(line!==contextLine)line={text:contextLine.text,number:line.number,to:line.to}
    }""")

    edit('<option value="edit">編輯</option>', '<option value="edit">編輯</option><option value="page" hidden disabled>頁面 MCP</option>')
    edit('<div id="matches">', read('page.html') + '\n<div id="matches">')
    edit('    <div id="proposal"', '''    <div id="pageApproval" hidden role="region" aria-label="傳送範圍">
      <strong id="pageTotal"></strong><div id="pageList"></div>
      <div class="row"><button id="pageBack">返回</button><button id="pageAllow">允許這一次</button></div>
    </div>
    <div id="proposal"''')
    edit('<button id="cancel">', '<button id="pageRevise" hidden>續改</button><button id="cancel">')
    edit('mode.onchange=()=>{target', 'mode.onchange=()=>{panel?.pageReset();target')
    edit("    if(action==='ask'&&(proposal", "    if(action==='ask'&&panel?.enabled&&panel?.testPrompt(text)&&!proposal)return panel.send()\n    if(action==='ask'&&(proposal")
    edit('    const job=proposal\n    ensure(job&&', '    const job=proposal\n    if(job?.pageScope)return panel.pageApply(job)\n    ensure(job&&')
    edit('if(!job.block)button(', 'if(!job.block&&!job.pageScope)button(')
    edit("      card.scrollTop=0", "      if(job.pageScope)panel.pagePicture(job,body)\n      card.scrollTop=0")
    edit('return {connect,disconnect,tool,restore,', """return {connect,disconnect,tool,restore,get epoch(){return epoch},
    async check(){
      const list=await rpc('tools/list',{})
      return ['read','search','edit'].every(n=>list.tools?.some(t=>t.name===n))
    },""")
    # Use the same allow-list as the install's export and note widgets.
    cards = replace(read('cards.js'), '/* FIGURE_HELPERS */', figure_helpers())
    panel = read('panel.js')
    for name in ['history', 'edit', 'review', 'page-blocks', 'page-scope', 'page-review', 'generation', 'language']:
        panel = replace(panel, '/* ' + name.upper() + ' */', read(name + '.js'))
    code = '\n\n'.join([read('transport.js'), cards, panel])
    edit('  const skillKey=attachSkills', code + '\n  const skillKey=attachSkills')
    if src.count(original) != 1:
        raise ValueError('Registration changed')
    return src


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    output = assemble(args.source.read_text(encoding='utf-8'))
    with args.output.open('x', encoding='utf-8') as out:
        out.write(output)
    print('Studio 2.0 sidebar created. Registration unchanged.')


if __name__ == '__main__':
    main()
