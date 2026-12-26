local events,store,ids,attributes={}, {}, {}, {}
local function node(t)
  t=t or {}
  t.isConnected=true
  t.style={setProperty=function(k,v) attributes[k]=v end,removeProperty=function(k) attributes[k]=nil end}
  t.replaceChildren=function(v) for i=#t,1,-1 do t[i]=nil end; t[1]=v end
  t.appendChild=function(v) table.insert(t,v); if v.id then ids[v.id]=v end end
  t.prepend=t.appendChild
  t.setAttribute=function(k,v) t[k]=v end
  t.getAttribute=function(k) return t[k] end
  t.removeAttribute=function(k) t[k]=nil end
  t.remove=function() if t.id then ids[t.id]=nil end; t.isConnected=false end
  if t.tag=="article" then t.textContent=""; t.querySelector=function() return nil end end
  t.querySelectorAll=function() return {length=0} end
  t.addEventListener=function(k,fn) t[k]=fn end
  t.dispatchEvent=function() end
  return t
end
local col=node()
ids["sb-editor"]=col
local document=node{body=node(),documentElement=node{["data-sb-theme"]=themeName.."/Dark"}}
document.getElementById=function(id) return ids[id] end
local frame
js={window=node{document=document,requestAnimationFrame=function(cb) frame=cb end},
 new=function() return {signal={},abort=function() end,observe=function() end,disconnect=function() end} end}
dom=setmetatable({text=function(s) return s end},{__index=function(_,tag) return function(t) t.tag=tag;return node(t) end end})
clientStore={get=function(k) return store[k] end,set=function(k,v) store[k]=v end}
event={listen=function(t) events[t.name]=t.run end}
