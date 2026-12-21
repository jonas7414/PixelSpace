from pathlib import Path
ROOT=Path(__file__).resolve().parent
import json,re

def with_skills(src):
    aliases={'svg':'向量 繪圖 網路 架構','html':'html-diagram 排版 卡片','flowchart':'流程图 mermaid','sequence':'序列圖 時序 mermaid','mindmap':'腦圖 心智 mermaid','gantt':'排程 甘特 mermaid','animation':'JS js-animation 動態 播放','summary':'重點 總結','polish':'改寫 修飾','translate':'英文 中文','todo':'task checklist 任務','table':'表格','organize':'歸納 排版'}
    records=[]
    for name,terms in aliases.items():
        raw=(ROOT/'skills'/name/'SKILL.md').read_text()
        match=re.fullmatch(r'---\nname: ([a-z0-9-]+)\ndescription: (.+?)\n---\n\n# ([^\n]+)\n\n(.+)',raw,re.S)
        if not match or match[1]!=name:raise ValueError('Invalid skill '+name)
        records.append(dict(name=name,description=match[2],title=match[3],body=match[4].strip(),aliases=terms))
    src=src.replace('  </style>',(ROOT/'slash.css').read_text()+'  </style>')
    src=src.replace('<section><textarea','''<section><div id="skills" role="listbox" aria-label="選擇技能" hidden></div><textarea aria-autocomplete="list" aria-controls="skills" aria-expanded="false"''')
    src=src.replace('輸入訊息，Shift + Enter 換行','輸入 / 選技能，Shift + Enter 換行')
    src=src.replace('  input.oninput=controls',"""  const skillKey=attachSkills(input,$('#skills'))
  input.oninput=controls""").replace("    if(e.key==='Escape')minimize()", "    if(skillKey(e))return\n    if(e.key==='Escape')minimize()")
    src=src.replace('    input.value=\'\'\n    notice.', '''    input.value=''
    input.dispatchEvent(new Event('input'))
    notice.''')
    src=src.replace('        if(!job&&turns.length&&message===text){','''        if(!job&&explicitSkill(text)&&(!guide||prompt===message))throw new NoteError('技能與問題過長，請縮短輸入。')
        if(!job&&turns.length&&message===text){''')
    return src+'\n'+(ROOT/'slash.js').read_text().replace('__STUDIO_SKILLS__',json.dumps(records,ensure_ascii=False))


def upgrade(src):
    # Accept a pre-skills sidebar and preserve the deployment-specific profile.
    markers = ['  </style>', '<section><textarea', '  input.oninput=controls',
               "    if(e.key==='Escape')minimize()", '        if(!job&&turns.length&&message===text){',
               'function guideFor(text,excerpt,budget,chat=false){', 'const editorGuide=']
    if 'const studioSkills=' in src or any(src.count(m)!=1 for m in markers):
        raise ValueError('Expected a compatible pre-skills Codex Studio sidebar')
    prefix, body = src.split('function guideFor(',1)
    end = body.find('\n}\n')
    if end<0 or 'let out=base+' not in body[:end]:
        raise ValueError('Unexpected guideFor implementation')
    replacement=(ROOT/'guide.js').read_text().split('function guideFor(',1)[1].rstrip()
    return with_skills(prefix+'function guideFor('+replacement+body[end+2:])


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    result=upgrade(args.source.read_text(encoding='utf-8'))
    with args.output.open('x',encoding='utf-8') as target:
        target.write(result)
