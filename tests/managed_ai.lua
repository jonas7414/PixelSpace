-- Codex Studio is optional. Public controls must not depend on an AI plug or
-- load a provider config. Exercise both launcher and one-shot adapter.
do
  local oldjs,oldspace,oldsys,kit=js,space,system,jonasWorkspaceKit
  jonasWorkspaceKit=nil
  local available=false
  local base=prefix=="jkb" and "/jonas-notes/" or "/clay-notes/"
  local launches,calls=0,0
  system={getProfile=function() return {username="tester"} end,
    listCommands=function() error("unnecessary lookup") end,
    invokeFunction=function() error("unexpected plug call") end}
  space={fileExists=function(path) assert(path=="Library/Jonas/codex-studio.js");return available end}
  js={window={location={pathname=base.."Demo"},client={}},importFromSpace=function(path)
    if path=="Library/Jonas/codex-studio.js" then
      return {openStudio=function(name,scope)
        assert(name=="tester" and scope==base); launches=launches+1
      end}
    end
    assert(path=="Library/Jonas/codex-tools.js?v=studio2")
    return {askCodex=function(client,instruction,payload)
      calls=calls+1
      assert(client==js.window.client and instruction=="rewrite" and payload=="only selection")
      return "result"
    end}
  end}
  assert(not adapter.aiControls(true) and not adapter.aiControls(false))
  available=true
  local button=adapter.aiControls(true)
  assert(button.title=="Codex Studio")
  button.onclick()
  adapter.aiControls(false)[1].onclick()
  assert(launches==2)
  local args={systemPrompt="rewrite",messages={{role="user",content="only selection"}},useTools=false}
  assert(adapter.codexAsk(args).response=="result")
  args.useTools=true
  assert(not pcall(adapter.codexAsk,args))
  assert(calls==1)
  js,space,system,jonasWorkspaceKit=oldjs,oldspace,oldsys,kit
end
print("PASS: Codex launcher, per-space registration and one-shot tool contract")
