// Rasterized overlays with antialiasing and browser downsampling.
// This function runs in a headless page, on a separate synthetic canvas.
// Each clip is reset. Interval labels are used only after frame selection.
export async function renderedOverlays(extra=false) {
  const {Keyframes,WIDTH,HEIGHT}=await import('/vision-frame.mjs')
  function canvas(w,h) {
    const c=document.createElement('canvas')
    c.width=w
    c.height=h
    return c.getContext('2d',{willReadFrequently:true,alpha:false})
  }
  const screen=canvas(960,540), mini=canvas(WIDTH,HEIGHT)
  const gradient=screen.createLinearGradient(0,0,930,410)
  gradient.addColorStop(0,'#172941')
  gradient.addColorStop(.66,'#385e82')
  gradient.addColorStop(1,'#a07155')
  function background(kind,t) {
    const g=screen
    g.fillStyle=gradient
    g.fillRect(0,0,960,540)
    if (kind==='editor') {
      g.fillStyle='#142030'
      g.fillRect(0,0,960,540)
      g.font='18px Consolas, monospace'
      const offset=190*t+16*Math.sin(t*5)
      for(let i=0;i<65;i++) {
        const y=i*29-offset
        if(y<0 || y>569) continue
        g.fillStyle=i%4 ? '#91abbc' : '#85d5b4'
        g.fillText('  '+(i+1)+'   |    '+['render pass','apply layer','parse frames'][i%3]+
          '    sample_'+(17*i)+'   '+(i%3?'complete':'pending'),24+36*(i%5),y)
      }
      g.fillStyle='#293748'
      g.fillRect(717,0,243,540)
      for(let i=0;i<16;i++) {
        g.fillStyle=i%3?'#5c83a1':'#55adab'
        g.fillRect(752,36+29*i,89+47*Math.sin(3*t+i),12)
      }
    } else if(kind==='map') {
      g.save()
      g.translate(-200*t,36*Math.sin(t*1.75))
      for (let i=0;i<30;i++) for(let j=-1;j<10;j++) {
        g.fillStyle=['#50667d','#273c4c','#4f8093','#254752'][(i*3+j*5+40)%4]
        g.fillRect(i*72,j*70,60,57)
        g.fillStyle='#92b5bd'
        g.fillRect(i*72+8,j*70+6,39,7)
      }
      g.restore()
      g.beginPath()
      g.arc(460+105*Math.sin(t*3),220+103*Math.cos(t*4),18,0,2*Math.PI)
      g.fillStyle='#d4933d'
      g.fill()
    } else if (kind==='skyline') {
      // Parallax skyline, illuminated windows, foreground rail and lights.
      for (let layer=0;layer<3;layer++) {
        const pan=t*[42,108,187][layer], w=[61,87,133][layer]
        for(let i=Math.floor(pan/w);i*w-pan<960;i++) {
          const x=i*w-pan
          const y=103+layer*93+Math.sin(17*i+layer)*66
          g.fillStyle=['#576680','#364764','#212d42'][layer]
          g.fillRect(x,y,w-3,540-y)
          for (let row=0;row<7;row++) for(let col=0;col<4;col++) {
            const bright=(i*7+row*11+col*19+layer)%9
            g.fillStyle=bright>4?'#eebf70':bright===3?'#96b6d9':'#273449'
            g.fillRect(x+7+col*(w-8)/4,y+15+row*22,7+layer*2,11)
          }
        }
      }
      g.fillStyle='#122332'
      g.fillRect(0,468,960,72)
      for(let i=0;i<17;i++) {
        g.fillStyle=i%2?'#ff945b':'#fff5df'
        g.fillRect((i*191+t*(240+12*i))%965,479+29*(i%2),22,6)
      }
    } else if (kind==='board') {
      // A slowly zooming board with moving connectors and a fixed inspector.
      g.fillStyle='#ecebe6'
      g.fillRect(0,0,960,540)
      g.save()
      g.translate(162*Math.sin(t*1.4),86*Math.cos(t*1.4))
      const zoom=1+.12*Math.sin(t)
      g.scale(zoom,zoom)
      for(let y=-1;y<6;y++) for(let x=-1;x<6;x++) {
        const u=x*214+24, v=y*159+47
        g.strokeStyle='#a9abab'
        g.beginPath()
        g.moveTo(u+100,v+54)
        g.lineTo(u+285,v+182)
        g.stroke()
        g.fillStyle='#fafbfc'
        g.fillRect(u,v,172,105)
        g.fillStyle=['#6486bc','#d09376','#6fafa3'][(x+y+6)%3]
        g.fillRect(u,v,172,21)
        g.fillStyle='#708194'
        g.font='16px Segoe UI'
        g.fillText('Node '+(20+x+y*6),u+15,v+53)
        g.fillRect(u+15,v+72,89+27*Math.cos(x+t*2),6)
      }
      g.restore()
      g.fillStyle='#fdfefe'
      g.fillRect(812,30,148,510)
      g.fillStyle='#485264'
      g.fillRect(832,54,102,12)
      g.beginPath()
      g.arc(411+220*Math.cos(t*2),209+175*Math.sin(t*3),11,0,2*Math.PI)
      g.fill()
    } else {
      for (let i=0;i<120;i++) {
        const x=i*8
        const h=19+Math.abs(Math.sin(i*.13+t*6)*143+Math.cos(i*.47-t*2)*66)
        g.fillStyle=i%3 ? '#93d9d3' : '#839cbf'
        g.fillRect(x,270-h,6,h*2)
      }
      g.fillStyle='#f7c36a'
      g.fillRect((t*273)%960,32,3,470)
    }
    g.fillStyle='#101b29'
    g.fillRect(0,0,960,30)
    g.font='16px Consolas, monospace'
    g.fillStyle='#e9f4f8'
    g.fillText('Preview      '+t.toFixed(2)+' s',22,21)
  }
  const stats={}
  for (const kind of ['editor','map','signal','skyline','board']) {
    const late=kind==='skyline' || kind==='board'
    // A separate batch changes timing, script, palette, motion speed and
    // position together. Keep the inputs fixed for reproducible comparisons.
    const first=extra?32:0
    for(let k=first;k<first+32;k++) {
      const bare=late && k%4===3
      const group=bare ? kind+'-text' : kind
      const row=stats[group]??={hits:0,clips:0}
      const frames=new Keyframes()
      const fps=late?8+(k*3)%5:7+k%6
      const start=late?650+(k*863)%2880:430+(k*347)%2920
      const duration=late?[200,310,475][k%3]:[155,245,350,490][k%4]
      const opacity=late?[.31,.49,.68,.84][(k+(k>>2))%4]:[.27,.44,.62,.8][Math.floor(k/4)%4]
      const dark=bare ? kind==='skyline' : k%5<3
      const left=late?17+(k*211)%696:42+(k*97)%615
      const top=late?40+(k*197)%429:56+(k*137)%380
      const visible=t=>t>=start && t<start+duration
      for(let i=0;i<=4.5*fps;i++) {
        const t=i*1000/fps
        background(kind,extra ? .43+t*(.00074+.00011*(k%6)) : t/1000)
        if(visible(t)) {
          const x=left+(k%3===0?10*(1-(t-start)/duration):0)
          const g=screen
          g.globalAlpha=bare?0:opacity
          g.fillStyle=extra ? (dark?'#162240':'#edf7fa') : (dark?'#0a0d10':'#f8f5ec')
          g.beginPath()
          g.roundRect(x,top,242,58,12)
          g.fill()
          g.globalAlpha=Math.min(1,opacity+.17)
          g.fillStyle=dark?'#f6f6f8':'#191c1f'
          g.font='bold '+(17+k%7)+'px Segoe UI, sans-serif'
          const message=extra ? '文件已保存  ' : (late?'Build finished  ':'Check output  ')
          g.fillText(message+(53+k),x+18,top+36)
          g.globalAlpha=1
        }
        mini.drawImage(screen.canvas,0,0,WIDTH,HEIGHT)
        frames.sample(mini.getImageData(0,0,WIDTH,HEIGHT).data,t,()=>({release(){}}))
        if (!i) frames.acknowledge(1)
      }
      const chosen=frames.select(4500)
      if (chosen.length>4) throw Error('Too many returned frames')
      if (chosen.some(item=>visible(item.at))) row.hits++
      row.clips++
      frames.clear()
      if(k%4===3) await new Promise(resolve=>setTimeout(resolve,0))
    }
  }
  return stats
}
