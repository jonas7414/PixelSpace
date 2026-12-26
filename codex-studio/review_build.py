"""Patch a local post-inline Codex sidebar without copying its site settings into Git."""
from pathlib import Path
import os
import sys


def build(source):
    def replace(old, new):
        nonlocal source
        if source.count(old) != 1:
            raise ValueError("Unsupported Codex Studio revision")
        source = source.replace(old, new)

    if "function selectReview(" in source:
        raise ValueError("Review controls already installed")
    replace("  async function preview(job,answer){", r"""  function selectReview(job){
    const host=$('#diff'),doc=host.ownerDocument
    const edits=job.args.edits
    if(!edits||job.block||job.create)return
    const boxes=[]
    const summary=doc.createElement('strong')
    summary.setAttribute('role','status')
    const update=()=>{
      const count=boxes.filter(box=>box.checked).length
      summary.textContent='保留 '+count+' / '+edits.length
      $('#apply').textContent=count===edits.length?'確認寫入':'重新預覽選取項目'
    }
    const all=doc.createElement('button')
    all.type='button'
    all.textContent='全選 / 清除'
    all.onclick=()=>{
      if(busy||proposal!==job)return
      const checked=boxes.some(box=>!box.checked)
      for(const box of boxes)box.checked=checked
      update()
    }
    const details=doc.createElement('details')
    const title=doc.createElement('summary')
    title.textContent='查看伺服器差異'
    details.append(title,host.textContent)
    host.replaceChildren(all,' ',summary,details)
    edits.forEach(({oldText,newText},i)=>{
      const label=doc.createElement('label'),box=doc.createElement('input')
      box.type='checkbox'
      box.checked=true
      box.onchange=update
      boxes.push(box)
      label.style.cssText='display:block;padding:8px 0;border-bottom:1px solid #8885;white-space:pre-wrap;overflow-wrap:anywhere'
      const number=edits.length-i
      label.append(box,' 保留第 '+number+' 處\n')
      for(const [prefix,body,tint] of [['− ',oldText,'#da484820'],['+ ',newText||'（刪除）','#27996724']]){
        const line=doc.createElement('span')
        line.style.cssText='display:block;background:'+tint
        line.textContent=prefix+body.split('\n').join('\n'+prefix)
        label.append(line)
      }
      summary.after(label)
    })
    job.selectedEdits=()=>edits.filter((_,i)=>boxes[i].checked)
    job.togglePart=index=>{
      const box=boxes[boxes.length-1-index]
      box.checked=!box.checked
      update()
    }
    const cleanup=job.cleanup
    job.cleanup=()=>{cleanup?.();$('#apply').textContent='確認寫入'}
    update()
  }
  async function preview(job,answer){""")
    replace("    $('#diff').textContent=diff\n    waiting.hidden=false",
            "    $('#diff').textContent=diff\n    selectReview(job)\n    waiting.hidden=false")
    replace("    discard()\n    const [status]=await Promise.all([api('status'),identify()])", """    const chosen=job.selectedEdits?.()
    if(chosen)ensure(chosen.length,'請至少保留一處修改，或取消。')
    checkPage(job)
    discard()
    const [status]=await Promise.all([api('status'),identify()])""")
    replace("    const written=await mcp.tool(job.create||job.empty?'write':'edit',job.args)", """    if(chosen&&chosen.length!==job.args.edits.length){
      // Re-run all original range, uniqueness and inert-content checks. The
      // MCP dry run must accept the original revision before final approval.
      const retry={...job,cleanup:null,parts:null,selectedEdits:null,togglePart:null,locate:null}
      await preview(retry,JSON.stringify({edits:chosen}))
      notice.textContent='已重新驗證選取的修改，尚未寫入。請再次確認。'
      return
    }
    const written=await mcp.tool(job.create||job.empty?'write':'edit',job.args)""")
    replace("    button(job.parts.length>1?'全部套用':'套用',()=>$('#apply').click())", """    if(!job.block)button('保留 / 排除這處',()=>{job.togglePart(index);show(0)})
    button(job.parts.length>1?'確認所選':'套用',()=>$('#apply').click())""")
    replace("      caption.textContent=part.label+", """      const excluded=job.selectedEdits&&!job.selectedEdits().includes(job.args.edits[job.parts.length-1-index])
      caption.textContent=(excluded?'已排除 · ':'')+part.label+""")
    return source


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("review_build.py INPUT_JS NEW_JS")
    src, dst = map(Path, sys.argv[1:])
    os.umask(0o077)
    out = build(src.read_text())
    with dst.open("x") as stream:
        stream.write(out)
