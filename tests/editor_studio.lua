-- Run in a SilverBullet Space Lua session after installing either theme.
local commands=system.listCommands()
for _,name in ipairs({"Workspace: Editor Studio","Workspace: Comments","Revision: Page History",
  "Revision: Space History","Revision: Create snapshot","Comment: Add","Page: From Template"}) do
  assert(commands[name],"Missing command "..name)
end
local render=config.get("codeWidgets.studio-columns.render")
assert(type(render)=="function","Missing column renderer")
local expr=string.char(36).."{11+12}"
local node=markdown.renderToDom(render("**Left**\n---column---\n"..expr))
local cells=node.querySelectorAll(".jes-cell")
assert(cells.length==2,"Expected two columns")
assert(cells.item(0).textContent=="Left","Markdown formatting")
assert(cells.item(1).textContent==expr,"Expressions must stay literal")
local bad=markdown.renderToDom(render("Keep this text"))
assert(bad.textContent=="Keep this text","Fallback text")
return "Editor Studio OK"
