A='/home/user/mizumiru/app/'
css=open(A+'style.css').read(); html=open(A+'index.html').read()
scenes=[('connect','未接続（はじめて開いた）'),('ok','順調'),('soon','そろそろ水やり'),('water','タンクの水切れ'),('sensor','センサー1本が異常'),('stale','古いデータ（50分前）'),('offline','連絡なし（5時間前）'),('empty','鉢なし → 登録の流れ'),('neterror','通信できない')]
opts=''.join(f'<option value="{k}">{v}</option>' for k,v in scenes)
switch=f'<div class="scene"><label for="scene">デザイン確認用：</label><select id="scene">{opts}</select><span>見本データ・12/7 10:30の画面。通信はしません。合言葉は16文字以上なら何でも通ります。</span></div>'
extra_css='''
/* デザイン確認用の切り替え（本番にはない） */
.scene{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:calc(8px + env(safe-area-inset-top)) 16px 8px;background:#17201B;color:#fff;font-size:14px}
.scene select{font-size:16px;min-height:40px;border-radius:10px;padding:0 8px;color:#17201B;background:#fff;border:0}
.scene span{opacity:.8;font-size:13px}
header.top{padding-top:10px}
'''
sc=''.join(f'<script>\n{open(A+f).read()}\n</script>\n' for f in ['logic.js','tasks.js','demo.js'])
sc+=f'<script>\n{open(A+"../tools/design_mock.js").read()}\n</script>\n'
sc+='<script>window.MZ_PHOTO="../photos/radish.jpg";window.MZ_PHOTO_NOTE="写真は見本";</script>\n'
sc+='<script>\n{var s=document.getElementById("scene");s.value=(location.hash||"#ok").slice(1);s.onchange=function(){location.hash=s.value;location.reload()};window.addEventListener("hashchange",function(){location.reload()});}\n</script>\n'
sc+=f'<script>\n{open(A+"app.js").read()}\n</script>\n'
out=html
for x in ['<link rel="manifest" href="manifest.webmanifest">\n','<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n','<link rel="icon" type="image/png" href="../favicon-32.png">\n']: out=out.replace(x,'')
out=out.replace('<title>ミズミル</title>','<title>ミズミル デザイン確認</title>')
out=out.replace('<link rel="stylesheet" href="style.css">','<style>\n'+css+extra_css+'</style>')
out=out.replace('<header class="top">',switch+'\n<header class="top">')
a=out.index('<script src="config.js"></script>'); b=out.index('<script type="module" src="push.js"></script>\n')+len('<script type="module" src="push.js"></script>\n')
out=out[:a]+sc+out[b:]
open(A+'../mock/index.html','w').write(out); print(len(out))
