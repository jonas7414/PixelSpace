local constructors=dom
dom=setmetatable({text=function(s) return tostring(s) end},{__index=function(_,tag)
  return function(spec)
    local el=constructors[tag](spec)
    el.appendChild=function(child) table.insert(el,child) end
    el.replaceChildren=function(child)
      for i=#el,1,-1 do el[i]=nil end
      el[1]=child
    end
    return el
  end
end})
space={listFiles=function()
  local files={}
  for _,row in ipairs(indexRows()) do table.insert(files,{name=row.name..".md"}) end
  return files
end}
