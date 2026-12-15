-- Test-only binary store, never connected to a SilverBullet space.
local function installBinaryMock()
  local copies,nonce={},0
  js=js or {}; js.window=js.window or {}
  js.window.crypto={randomUUID=function() nonce=nonce+1; return tostring(nonce) end,
    subtle={digest=function(_,data)
      local bytes={}
      for i=1,#data do bytes[i]=data:byte(i) end
      return table.concat(bytes,"-")
    end}}
  js.new=function(_,hash) return {join=function() return hash end} end
  local exists=space.fileExists
  space.fileExists=function(path)
    if path:match("^PS%-Recycle/") then return copies[path]~=nil end
    return exists(path)
  end
  space.readFile=function(path)
    if path:match("^PS%-Recycle/") then return assert(copies[path]) end
    assert(exists(path))
    return "fixture"
  end
  space.writeFile=function(path,data) copies[path]=data; return {} end
  return copies
end
