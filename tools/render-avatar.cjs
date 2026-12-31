const {app,BrowserWindow}=require('electron'),fs=require('fs'),path=require('path')
app.setPath('userData',process.argv[2])
app.whenReady().then(async()=>{
 const w=new BrowserWindow({show:false})
 await w.loadURL('about:blank')
 const root=path.resolve(__dirname,'../src')+'/'
 const read=f=>fs.readFileSync(root+f+'.js','utf8')
 const art=read('renderer/heron-art')
 const part=(a,b)=>art.slice(art.indexOf(a),art.indexOf(b,art.indexOf(a)))
 const script=['core/util','data/species','renderer/mimic','renderer/heron-art'].map(read).join('\n;')+`
 ;(() => {
 const p=NH.HeronArt.poseTarget('walk',0,{moving:true,legPhase:0}),pal=NH.DATA.species.palette,
 U=NH.Util, outline=pal.outline, shape=NH.HeronArt.model(), flight=0, clamp01=x=>U.clamp(x,0,1),
 angle=NH.HeronArt.headAnchor(p).angle,hdx=0,hdy=0,faceX=0,faceY=0,TAU=2*Math.PI;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 canvas.width=canvas.height=2048;
 const ellipse=(c,x,y,a,b,r=0)=>{c.beginPath();c.ellipse(x,y,a,b,r,0,TAU)};
 ctx.translate(1012,1024);ctx.scale(10.6,10.6);ctx.rotate(p.tilt);ctx.scale(p.squashX,p.squashY);
 ctx.lineJoin=ctx.lineCap='round';
 ${part('    // 3.5) 繁殖羽','    ctx.lineWidth=11; ctx.strokeStyle=outline;')}
 ctx.lineWidth=11;ctx.strokeStyle=outline;
 ellipse(ctx,0,0,46,38,angle);ctx.stroke();ctx.fillStyle=pal.belly;ctx.fill();
 ctx.save();ctx.fillStyle=pal.crown;
 ${part('    ctx.save(); ctx.translate(hdx,hdy); ctx.rotate(angle);','    // 入睡后喙')}
 ${part('    // 4) 头组','    if (p.sleep || p.gripSide)')}
 const color=canvas.toDataURL();
 ctx.rotate(angle);ctx.globalCompositeOperation='destination-out';
 ellipse(ctx,13,-5,11,11);ctx.fill();
 ctx.globalCompositeOperation='source-over';ctx.fillStyle='black';ellipse(ctx,15,-5,4.7,4.7);ctx.fill();
 return [color,canvas.toDataURL()]
 })()`
 for(const [i,s] of (await w.webContents.executeJavaScript(script)).entries()){
 const img=require('electron').nativeImage.createFromDataURL(s)
 for(const size of (i?[32,64]:[1024,256])){
 const f={1024:'app-icon-1024',256:'icon',32:'tray',64:'tray@2x'}[size]||size
 fs.writeFileSync(path.join(__dirname,'../assets/icons',f+'.png'),img.resize({width:size,quality:'best'}).toPNG())
 }
 }
 app.quit()
}).catch(e=>{console.log(e);app.exit(1)})
