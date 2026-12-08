import json,sys,os,re,glob,shutil
root=sys.argv[1]; out=sys.argv[2]; theme=sys.argv[3] if len(sys.argv)>3 else None
t=json.load(open(os.path.join(root,'tokens.json')))
themes=[x['id'] for x in t['color']['themes']]; first=themes[0]
def conv(v):
    m=re.fullmatch(r'\{(.+)\}',v); return f'var(--{m.group(1)})' if m else v
css=''
for th in themes:
    sel=':root, [data-theme="%s"]'%th if th==first else '[data-theme="%s"]'%th
    lines=[]
    for fam in ('color','shadow'):
        for tok in t.get(fam,{}).get('tokens',[]):
            v=tok['value']
            if isinstance(v,dict): v=v.get(th, v.get(first) if th==first else None)
            elif th!=first and not v.startswith('{'): v=None
            if v: lines.append(f"--{tok['name']}:{conv(v)};")
    css+=sel+'{'+''.join(lines)+'}\n'
lines=[]
for fam,d in t.items():
    if fam in('color','shadow','type','name','version'): continue
    for tok in d['tokens']: lines.append(f"--{tok['name']}:{tok['value']};")
for k,v in t['type']['families'].items(): lines.append(f"--font-{k}:{v};")
css+=':root{'+''.join(lines)+'}\n'
for g in t['type']['groups']:
    for s in g['styles']:
        css+='.%s{font-size:%s;line-height:%s;font-weight:%s}\n'%(s['name'],s['fontSize'],s['lineHeight'],s['fontWeight'])
if os.path.exists(out): shutil.rmtree(out)
shutil.copytree(os.path.join(root,'components'),os.path.join(out,'components'))
open(os.path.join(out,'tokens.css'),'w').write(css)
for p in glob.glob(os.path.join(out,'components','*','preview.html')):
    h=open(p).read()
    h=re.sub(r'<html([^>]*)>',lambda m:'<html'+m.group(1)+f' data-theme="{theme or first}">',h,1)
    h=h.replace('<head>','<head><link rel="stylesheet" href="../../tokens.css">',1)
    open(p,'w').write(h)
print('ok',themes)
