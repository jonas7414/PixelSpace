async function localize(){
  const theme=base==='/clay-notes/'?'CorgiSpace':'PixelSpace'
  const lang=await window.client?.ds?.get?.(['client','jonas.'+theme+'.language.v1'])
  english=(lang||d.querySelector('.ps-language')?.value||'zh-Hant').startsWith('en')
  main.lang=english?'en':'zh-Hant'
  if(!english)return
  const labels=new Map(Object.entries({
    '對話紀錄':'History','切換對話':'Switch conversation','新對話':'New chat','臨時':'Temporary',
    '個人設定':'Settings','已封存':'Archived','關閉紀錄':'Close history','搜尋標題':'Search titles',
    '搜尋對話標題':'Search titles','更多對話':'More conversations','關閉個人設定':'Close settings',
    '儲存後，個人偏好只用於目前帳號與 Space。下方模型和推理也會設為新對話預設。':'Only for this account and space. Save the current model and reasoning as defaults for new chats.',
    '回答語言':'Response language','依提問':'Match prompt','長度':'Length','精簡':'Brief','標準':'Normal','詳細':'Detailed',
    '圖表風格':'Diagram style','白底技術圖':'Technical','單色':'Monochrome','自動':'Automatic','個人前置提示詞':'Custom instructions',
    '例如：保留英文技術名詞，先給結論':'Example: lead with the conclusion.',
    '只填偏好，請勿放密碼或金鑰。內容將隨請求送給 Codex。':'Sent to Codex with each request. Do not enter passwords or keys.',
    '更新模型':'Refresh models','重設':'Reset','儲存':'Save','調整側欄寬度':'Resize sidebar','回到最新 ↓':'Latest ↓',
    '加到筆記':'Add to note','取消插入':'Cancel insertion','先預覽，確認後才寫入。必須先連接 MCP。':'Connect MCP to preview. Confirm to apply.',
    '插在游標':'At cursor','放在段落下方':'Below paragraph','取代選取文字':'Replace selection','另存新頁':'Save to a new page',
    '模型':'Model','推理程度':'Reasoning effort','快速設定':'Preset','自訂':'Custom','快速':'Quick','平衡':'Balanced','深入':'Deep',
    '畫面比例':'Aspect ratio','圖片風格':'Image style','極簡插畫':'Minimal illustration','寫實':'Realistic','扁平向量風':'Flat vector',
    '自行描述':'Custom','使用圖片額度':'Uses image allowance','移除參考':'Remove reference','編輯':'Edit','取消':'Cancel',
    '插入位置':'Insertion point','本行下方':'Below line','游標位置':'At cursor','對話':'Chat','唯讀':'Read','插入區塊':'Insert',
    '只送選取段落':'Selection only','建立新筆記':'New page','搜尋':'Search','記住此裝置':'Remember device','重新檢查':'Refresh',
    '綁定我的帳號':'Link account','解除綁定':'Unlink','訊息':'Message','送出':'Send','輸入 / 選技能，Shift + Enter 換行':'Type / for skills, Shift + Enter for a line break',
    '預覽復原':'Preview undo','暫存 30 分鐘':'Keep for 30 min','重驗暫存':'Review draft','清除暫存':'Clear draft','段落下方':'Below paragraph',
    '頁面 MCP':'Page MCP','工具權限':'Tool access','只讀提問':'Ask only','修改提案':'Propose edit','專案待辦':'Tasks',
    '允許範圍':'Scope','僅選取':'Selection','游標小節':'Section','本頁':'Page','檢查連線':'Check MCP',
    '新增區塊類型':'Insert as','新增文字':'Insert text','新增流程圖':'Insert flowchart','新增時序圖':'Insert sequence',
    '新增心智圖':'Insert mind map','新增甘特圖':'Insert Gantt','新增 SVG':'Insert SVG','新增 HTML 圖卡':'Insert HTML',
    '附加節錄':'Attach excerpts','搜尋筆記或輸入資料夾/':'Search notes or type folder/','續改':'Revise','傳送範圍':'Review scope',
    '返回':'Back','允許這一次':'Allow once',
    '收合':'Minimize','切換停靠位置':'Switch side','拖曳至左側或右側':'Drag to either side',
  }))
  const walker=d.createTreeWalker(main,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
  while(walker.nextNode()){
    const n=walker.currentNode
    if(n.closest?.('#log,#identity')||n.parentElement?.closest('#log,#identity'))continue
    if(n.nodeType===3&&labels.has(n.data.trim()))n.data=labels.get(n.data.trim())
    if(n.nodeType===1)for(const attr of ['aria-label','title','placeholder']){
      if(labels.has(n.getAttribute(attr)))n.setAttribute(attr,labels.get(n.getAttribute(attr)))
    }
  }
}
localize().catch(()=>{main.lang='zh-Hant'})
