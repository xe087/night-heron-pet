"""Build a standalone local Mac app into a new directory."""
import json, plistlib, shutil, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
name = '夜鹭桌宠'
out = (Path(sys.argv[1]) if len(sys.argv)>1 else root/'dist') / (name+'.app')
if out.exists():
    raise SystemExit(f'目标已存在，请指定新的输出目录：{out}')
shutil.copytree(root/'node_modules/electron/dist/Electron.app',out,symlinks=True)
contents = out/'Contents'
res = contents/'Resources'
app = res/'app'
app.mkdir()
for directory in ['src','assets']:
    shutil.copytree(root/directory,app/directory,ignore=shutil.ignore_patterns('.DS_Store'))
(app/'native').mkdir()
shutil.copy2(root/'native/perches',app/'native/perches')
shutil.copy2(root/'native/stage.node',app/'native/stage.node')
meta = dict(name='night-heron-pet',productName=name,version='0.2.2',main='src/main.cjs')
(app/'package.json').write_text(json.dumps(meta,ensure_ascii=False))
shutil.copy2(root/'assets/icons/AppIcon.icns',res/'HeronWalk.icns')
(res/'default_app.asar').unlink()
plist = contents/'Info.plist'
info = plistlib.loads(plist.read_bytes())
info.pop('ElectronAsarIntegrity',None)
info.update(CFBundleName=name,CFBundleDisplayName=name,CFBundleIdentifier='com.nightheron.studio',
            CFBundleVersion='4',CFBundleShortVersionString=meta['version'],CFBundleIconFile='HeronWalk.icns',
            LSApplicationCategoryType='public.app-category.graphics-design')
plist.write_bytes(plistlib.dumps(info))
subprocess.run(['codesign','--force','--deep','--sign','-',str(out)],check=True)
print(out)
