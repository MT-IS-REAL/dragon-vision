// Deterministic 160 x 90 test inputs. The selector receives pixels and times only.
const width=160, height=90
function box(p,x,y,w,h,r,g,b) {
  for(let row=y;row<y+h;row++) {
    for(let i=(row*width+x)*4,end=i+w*4;i<end;i+=4) {
      p[i]=r
      p[i+1]=g
      p[i+2]=b
    }
  }
}

export function scene({background='stripes',start=1500,duration=350,x=60,y=15,w=40,h=15,
    color=[240,240,240],speed=3,fps=12,length=6000,second,texture=false}) {
  const frames=[]
  for(let i=0;i<=Math.floor(length*fps/1000);i++) {
    const at=i*1000/fps
    const p=new Uint8ClampedArray(width*height*4)
    if (background==='progress') box(p,20,75,Math.floor(at*120/length),5,140,140,140)
    if (background==='stripes' || background==='scroll' || background==='pan' || background==='noise') {
      for(let row=0,k=0;row<height;row++) for(let col=0;col<width;col++,k+=4) {
        if (background==='stripes') p[k]=(col+speed*i+24000)%24<12 ? 140 : 0
        else if (background==='scroll') {
          const z=row+i*speed+9000
          const ink=z%12<5 && (col+Math.floor(z/12)*7)%33<26
          p[k]=p[k+1]=p[k+2]=ink ? 34 : 210
        } else if (background==='pan') {
          const u=col+speed*i, v=row+Math.floor(i*speed/2)
          p[k]=(u*5+v*2)&255
          p[k+1]=((u^v)*13)&255
          p[k+2]=((u>>3)^(v>>3))&1 ? 174 : 38
        } else {
          let z=Math.imul(i+1,2654435761)^Math.imul(k+1,1597334677)
          z=Math.imul(z^(z>>>16),2246822507)
          p[k]=z&255
          p[k+1]=(z>>>8)&255
          p[k+2]=(z>>>16)&255
        }
      }
    }
    const active=at>=start && at<start+duration
    const other=second!=null && at>=second && at<second+duration
    if (active) {
      box(p,x,y,w,h,...color)
      if (texture) for(let j=2;j<w-2;j+=4) box(p,x+j,y+2,2,h-4,125,125,125)
    }
    if (other) box(p,10,53,48,14,25,46,72)
    frames.push({at,p,active,other})
  }
  return frames
}

export function* original(background) {
  for (let start=500;start<=5000;start+=100) yield {background,start}
}

// Change direction, speed, position, size, contrast and the alignment to tiles.
export function* variations() {
  for(const background of ['scroll','pan','noise']) {
    for(const speed of [-5,-2,1,4]) for (let j=0;j<6;j++)
      yield {background,speed,start:520+j*770,w:[16,25,40][j%3],h:[9,12,18][j%3],
        x:[0,54,117,142,32,78][j],y:[0,49,18,80,5,68][j],texture:true,
        color:j%2 ? [16,21,30] : [250,231,160]}
  }
}

export function replay(Keyframes,frames) {
  const f=new Keyframes()
  let count=0,live=0,peak=0
  for (const frame of frames) {
    f.sample(frame.p,frame.at,()=>{
      count++
      peak=Math.max(peak,++live)
      return {release(){ live-- }}
    })
    if (frame.at===0) f.acknowledge(f.sequence)
    if (live>10) throw Error('Too many retained images')
  }
  const last=frames.at(-1).at
  const selected=f.select(last)
  const times=selected.map(item=>item.at)
  const hit=frames.some(frame=>frame.active && times.includes(frame.at))
  const other=frames.some(frame=>frame.other && times.includes(frame.at))
  f.acknowledge(f.sequence)
  if (f.select(last).length) throw Error('Replayed an acknowledged image')
  f.clear()
  if (live) throw Error('Leaked image')
  return {hit,other,count,peak,times}
}

// Extra cases with different rates, transparency, text-only strokes and cuts.
// Report misses as well as hits. A hit only means at least one selected frame
// contains the signal, not that any text in it can be read by a model.
export function* stress() {
  for (const variant of ['translucent','cut','smallText','lowContrast']) {
    for (let k=0;k<12;k++) {
      const fps=[8,10,12][k%3]
      const start=777+k*328
      const frames=scene({background:'pan',start,fps,speed:k%2?-3:6,w:0})
      const other=variant==='cut'?scene({background:'scroll',start,fps,speed:3,w:0}):null
      const x=6+(k*47)%112, y=4+(k*23)%65
      for (let i=0;i<frames.length;i++) {
        const f=frames[i]
        if (other && f.at>=start-100 && f.at<start+475) f.p=other[i].p
        const p=f.p
        if (!f.active) continue
        for(let dy=0;dy<12;dy++) for(let dx=0;dx<34;dx++) {
          if (variant==='smallText' && (dy>6 || (dx%5!==0 && dy!==0 && dy!==3))) continue
          const j=((y+dy)*width+x+dx)*4
          for(let c=0;c<3;c++) {
            const contrast=variant==='lowContrast' ? .22 : variant==='translucent' ? .60 : 1
            p[j+c]=p[j+c]*(1-contrast)+(k%2?26:232)*contrast
          }
        }
      }
      yield {variant,frames}
    }
  }
}

// Independent evaluation: a permanent status strip, irregular pan, slight
// color jitter and a second layer moving at a different rate. Vary the
// starting phase of a 280 ms notice across a five-second clip.
export function* mixedMotion() {
  for (let k=0;k<48;k++) {
    const fps=[9,11,12][k%3]
    const start=430+(k*937)%3700
    const frames=scene({background:'still',length:5000,start,duration:280,fps,w:0})
    const opacity=k%2===0 ? 1 : .58
    const left=3+(31*k)%117, top=13+(17*k)%57
    for (let i=0;i<frames.length;i++) {
      const {p,active}=frames[i]
      const offset=Math.round(i*(k%2?2.36:-3.65)+Math.sin(i*.52)*3)
      for(let y=0,j=0;y<height;y++) for(let x=0;x<width;x++,j+=4) {
        const u=x+(y<51?offset:-2*i), v=y+Math.floor(i/3)
        const jitter=(x*7+13*y+i*5)%13-6
        p[j]=((u*3+v*2)&127)+jitter
        p[j+1]=((u*5-v*7)&191)+jitter
        p[j+2]=((u^v)&127)+72+jitter
      }
      box(p,3,3,41,7,25,30,41)
      box(p,5,5,5+i%35,2,52,215,140)
      if(!active) continue
      for (let y=top;y<top+13;y++) for(let x=left;x<left+36;x++) {
        const j=(y*width+x)*4
        const value=y>top+3 && y<top+9 && x%5<2 ? 26 : 236
        for(let c=0;c<3;c++) p[j+c]=value*opacity+p[j+c]*(1-opacity)
      }
    }
    yield {variant:opacity===1?'opaque':'translucent',frames}
  }
}

// Evaluation clips, generated separately from the development cases.
// Fractional camera motion, independent foreground, and a fixed HUD.
export function* camera() {
  const strip=new Uint8ClampedArray(512*height*3)
  for (let y=0,i=0;y<height;y++) for (let x=0;x<512;x++) {
    strip[i++]=83+54*Math.sin(.14*x+y*.24)+((x*7+y*13)%31)
    strip[i++]=80+((x^y*3)%79)+40*Math.sin(x/19-y/8)
    strip[i++]=70+((x*(y+3))%113)+32*Math.cos(y/6)
  }
  for (let k=0;k<60;k++) {
    const fps=9+k%4, start=610+(k*919)%3670
    const frames=scene({background:'still',length:5400,start,duration:[230,350,510][k%3],fps,w:0})
    const alpha=k%2 ? .5 : 1
    const w=18+(k*11)%26, h=7+(k*7)%11
    const left=(k*43)%(width-w), top=(k*37)%(height-h)
    for (let i=0;i<frames.length;i++) {
      const {at,active,p}=frames[i]
      const t=at/1000
      for(let y=0,j=0;y<height;y++) {
        const u=167+(y<58?1:-.65)*(Math.sin(t*1.4+k)*29+16*t)+k%13
        const x0=Math.floor(u), frac=u-x0
        for(let x=0;x<width;x++,j+=4) {
          const pos=((x+x0)+y*512)*3
          for(let c=0;c<3;c++) p[j+c]=strip[pos+c]*(1-frac)+strip[pos+c+3]*frac
        }
      }
      box(p,120,4,36,6,80,50,50)
      box(p,(i*4+k)%140,41,18,17,60,180,220)
      if (!active) continue
      for (let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const j=((top+y)*width+left+x)*4
        const ink=y>1 && y<h-2 && x%5===2
        const value=ink!==!!(k%5<2)?22:234
        for(let c=0;c<3;c++) p[j+c]=value*alpha+p[j+c]*(1-alpha)
      }
    }
    yield {variant:alpha===1?'opaque':'translucent',frames}
  }
}

// Fixed validation batch. Smooth waves, scrolling blocks, a moving
// foreground cursor and a small piece of fixed UI. No desktop inputs.
export function* independent() {
  for (let k=0;k<80;k++) {
    const start=590+(k*653)%3180
    const fps=8+(k%5), alpha=k%2 ? .52 : 1
    const frames=scene({background:'still',length:4800,start,duration:350,fps,w:0})
    const left=8+(k*19)%104, top=9+(k*29)%56
    for(let i=0;i<frames.length;i++) {
      const {p,active}=frames[i]
      for(let y=0,j=0;y<height;y++) {
        const y0=y+i*1.6
        const flow=Math.sin((y+i)/13)*7
        for(let x=0;x<width;x++,j+=4) {
          const x0=x+flow+(k%3-1)*i*2.7
          p[j]=93+59*Math.cos(.13*x0+.18*y0)
          p[j+1]=92+(((x0/11|0)^(y0/7|0))&1)*74
          p[j+2]=154+64*Math.sin(.1*x0-.12*y0)
        }
      }
      box(p,0,0,160,5,22,33,39)
      box(p,(i*5+k)%150,(i+k)%76,9,12,218,137,67)
      if(!active) continue
      const w=19+k%20,h=8+k%9
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const j=((top+y)*width+left+x)*4
        const ink=x%4===1 && y>1 && y<h-2
        const rgb=ink!==!!(k%4<2)?[33,38,48]:[248,211,129]
        for(let c=0;c<3;c++) p[j+c]=p[j+c]*(1-alpha)+rgb[c]*alpha
      }
    }
    yield {variant:alpha===1?'opaque':'translucent',frames}
  }
}

// Very short text, a faint panel, dark and light modes. A moving object,
// the video and a fixed counter have different speeds. The selector only
// sees the resulting grid, never the area or the visibility interval.
const glyphs=[
  ['10101','10101','10101','10101','01010'],
  ['01110','10001','11111','10001','10001'],
  ['01110','00100','00100','00100','01110'],
  ['11111','00100','00100','00100','00100']
]

export function* notices() {
  for (let k=0;k<60;k++) {
    const fps=8+k%5, start=540+(k*233)%3160, duration=[100,210,340,430][k%4]
    const frames=scene({background:'still',length:4700,fps,start,duration,w:0})
    const variant=['video','page','layers'][k%3]
    const alpha=[.34,.52,.68][Math.floor(k/3)%3]
    const left=2+(k*53)%123, top=4+(k*31)%68, dark=k%7<3
    for (let i=0;i<frames.length;i++) {
      const {p,active}=frames[i]
      const move=Math.round(72+Math.sin(i*.35)*10+i*2.5)
      for (let y=0,j=0;y<height;y++) for (let x=0;x<width;x++,j+=4) {
        const u=x+move, v=y+2*i
        if(variant==='video') {
          const n=((13*u+17*v+u*v)%23)-11
          p[j]=22+(u+v)%123+n
          p[j+1]=52+(2*u-v+512)%152+n
          p[j+2]=74+((u>>3)^(v>>2))%123+n
        } else if(variant==='page') {
          const col=x%64
          const ink=v%12<5 && col>4 && col<44+((v/12|0)%5)*4 && (x+(v/12|0)*3)%5!==1
          p[j]=ink?52:215
          p[j+1]=ink?78:232
          p[j+2]=ink?104:236
        } else {
          const t=y<40 ? u : x+3*i
          const level=(t+v)%20>5?115:46
          p[j]=level
          p[j+1]=level+((t*11+y*7)%57)
          p[j+2]=128+((x+4*i)^y)%65
        }
      }
      box(p,1,1,54,5,16,22,30)
      box(p,3,2,1+i%47,2,184,203,240)
      box(p,(130+163-3*i)%142,19+(i*3)%54,15,11,208,76,49)
      if(!active) continue
      for(let y=0;y<13;y++) for(let x=0;x<33;x++) {
        const col=x-5, row=y-4
        const ink=col>=0 && col<24 && row>=0 && row<5 &&
          glyphs[Math.floor(col/6)][row][col%6]==='1'
        const tone=ink!==dark ? 242 : 16
        const opacity=ink ? Math.min(1,alpha+.22) : alpha
        const j=((top+y)*width+left+x)*4
        for(let c=0;c<3;c++)p[j+c]=p[j+c]*(1-opacity)+tone*opacity
      }
    }
    yield {variant,frames}
  }
}
