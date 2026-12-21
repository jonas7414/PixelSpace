// Match only a command at the start of a Studio message. Keep paths and code intact.
const studioSkills=__STUDIO_SKILLS__
function explicitSkill(text){
  const token=/^\/([^\s/]+)(?:\s|$)/.exec(text)?.[1]?.toLowerCase()
  return token&&studioSkills.find(s=>s.name===token||s.title===token)
}
function attachSkills(input,list){
  let options=[],active=0,composing=false
  function close(){
    list.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
  }
  function highlight(n){
    active=(n+options.length)%options.length
    Array.from(list.children).forEach((row,i)=>row.setAttribute('aria-selected',String(i===active)))
    const row=list.children[active]
    input.setAttribute('aria-activedescendant',row.id)
    if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop
    else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight
  }
  function choose(index){
    const skill=options[index]
    if(!skill||list.hidden)return
    close()
    input.value='/'+skill.name+' '
    input.focus({preventScroll:true})
    input.setSelectionRange(input.value.length,input.value.length)
    input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  function show(){
    const query=/^[/／]([^/\s]*)$/u.exec(input.value)?.[1]?.toLowerCase()
    if(composing||query===undefined||input.disabled)return close()
    const rank=s=>s.name===query||s.title===query?0:s.name.startsWith(query)||s.title.startsWith(query)?1:2
    options=studioSkills.filter(s=>(s.name+' '+s.title+' '+s.description+' '+s.aliases).toLowerCase().includes(query))
      .sort((a,b)=>rank(a)-rank(b))
    if(!options.length)return close()
    list.replaceChildren()
    for(const [i,s] of options.entries()){
      const row=document.createElement('button')
      row.type='button'
      row.tabIndex=-1
      row.id='skill-'+s.name
      row.setAttribute('role','option')
      for(const [tag,label] of [['b',s.title],['code','/'+s.name],['small',s.description]]){
        const e=document.createElement(tag)
        e.textContent=label
        row.append(e)
      }
      row.onmousedown=e=>e.preventDefault()
      row.onclick=()=>choose(i)
      list.append(row)
    }
    list.hidden=false
    list.scrollTop=0
    input.setAttribute('aria-expanded','true')
    highlight(0)
  }
  input.addEventListener('compositionstart',()=>{composing=true;close()})
  input.addEventListener('compositionend',()=>{composing=false;show()})
  input.addEventListener('input',show)
  input.addEventListener('focus',show)
  input.addEventListener('blur',e=>{if(!list.contains(e.relatedTarget))close()})
  list.addEventListener('focusout',e=>{if(e.relatedTarget!==input&&!list.contains(e.relatedTarget))close()})
  return e=>{
    if(e.target!==input||list.hidden)return false
    if(e.key==='Escape')close()
    else if(e.key==='ArrowDown')highlight(active+1)
    else if(e.key==='ArrowUp')highlight(active-1)
    else if((e.key==='Enter'||e.key==='Tab')&&!e.shiftKey)choose(active)
    else return false
    e.preventDefault()
    return true
  }
}
