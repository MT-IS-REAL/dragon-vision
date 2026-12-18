// Frame selection for material the user explicitly shares in a browser.
// The tiny grid is only a motion sensor. Display images keep their aspect ratio.
export const WIDTH = 160, HEIGHT = 90
const MAX_AGE = 15000
const LIMIT = 10

// Each 8 x 9 tile stores a weighted change count and a signed RGB sum.
// Counts let a dim but wide change compete with a smaller high-contrast one.
// A full tile fits in 16 bits (72 * 383 for activity, +/-72 * 255 for drift).
const COLS = 20, ROWS = 10
const TILE_W = WIDTH / COLS, TILE_H = HEIGHT / ROWS
const AREA = TILE_W * TILE_H
const BIAS = 128, MAX = 255 + BIAS
const EVENT_MS = 480

function motionMap() {
  return {
    activity:new Uint16Array(COLS*ROWS),
    drift:new Int16Array(COLS*ROWS*3),
    mean:0,
  }
}

export function difference(a, b, map) {
  if (a.length !== WIDTH * HEIGHT * 4 || b.length !== a.length) throw Error('Invalid sample')
  let changed = 0, largest = 0, energy = 0
  for (let top=0, tile=0; top<HEIGHT; top+=TILE_H) {
    for (let left=0; left<WIDTH; left+=TILE_W, tile++) {
      let count=0, sum=0, red=0, green=0, blue=0
      for (let y=top; y<top+TILE_H; y++) {
        for (let p=(y*WIDTH+left)*4, end=p+TILE_W*4; p<end; p+=4) {
          const r=b[p]-a[p], g=b[p+1]-a[p+1], bl=b[p+2]-a[p+2]
          const d=Math.max(Math.abs(r), Math.abs(g), Math.abs(bl))
          if (d<23) continue
          sum+=d
          count++
          red+=r
          green+=g
          blue+=bl
        }
      }
      if (map) {
        map.activity[tile]=sum+BIAS*count
        map.drift[3*tile]=red
        map.drift[3*tile+1]=green
        map.drift[3*tile+2]=blue
      }
      energy+=sum
      changed+=count
      largest=Math.max(largest,count)
    }
  }
  if (map) map.mean=(energy+BIAS*changed)/(WIDTH*HEIGHT*MAX)
  return { changed, largest, energy, significant: changed>=100 || (changed>=18 && largest>=7) }
}

// Sum the strongest cell and the strongest contiguous 2 x 2 block.
// A thin line can cross a tile boundary at any position.
function spatialPeak(cells,weight) {
  let peak=0, cluster=0
  for (let i=0;i<cells.length;i++) {
    peak=Math.max(peak,cells[i])
    if (i>COLS && i%COLS)
      cluster=Math.max(cluster,cells[i]+cells[i-1]+cells[i-COLS]+cells[i-COLS-1])
  }
  return peak+weight*cluster
}

// Compare motion immediately before and after a frame. A panel entering
// over video can briefly stop movement in its region. A one-sample flash
// can instead reverse the color shift on the very next sample.
function localPeak(incoming, outgoing, cells) {
  const a=incoming.mean, b=outgoing.mean
  let total=0
  for (let i=0; i<cells.length; i++) {
    const prev=incoming.activity[i]/(AREA*MAX)
    const next=outgoing.activity[i]/(AREA*MAX)
    const freeze=prev-next-.5*Math.max(0,a-b)+(b-next)
    const flash=Math.min(prev-a,next-b)
    let reversal=0
    for (let j=3*i; j<3*i+3; j++) {
      const x=incoming.drift[j], y=outgoing.drift[j]
      if (x*y<0) reversal=Math.max(reversal,Math.min(Math.abs(x),Math.abs(y)))
    }
    // A translucent panel can preserve motion underneath but still shift
    // the average brightness of a small region in a single direction.
    const j=3*i
    const r=incoming.drift[j], g=incoming.drift[j+1], blue=incoming.drift[j+2]
    const level=Math.max(0,Math.min(r,g,blue),-Math.max(r,g,blue))/(255*AREA)
    // Empirical weights favor abrupt, spatially coherent changes.
    // Fade this cue as the background stops. On a slow progress bar,
    // the bright-to-dark dismissal can otherwise outrank a one-frame flash.
    const tint=Math.min(1.1,level*9,b*20)*(1-.5*next)
    // A region that switches almost completely and then holds still
    // deserves more weight than isolated edges in a moving chart.
    const hold=2*Math.max(0,prev-next)**2
    cells[i]=Math.max(0,freeze,1.3*flash,2.45*reversal/(255*AREA),tint,hold)
    total+=cells[i]
  }
  // Subtract the uniform response (one cell plus a weighted 2 x 2 block).
  const weight=.35
  const score=spatialPeak(cells,weight)-(1+4*weight)*total/cells.length
  return score>.63 ? score : 0
}

// Keep the onset if the dismissal is nearly as strong. One popup should
// not use both interior slots of the four-frame contact sheet.
function highlights(items) {
  const local=[]
  for (const item of items) {
    if (!item.local) continue
    const prior=local.at(-1)
    if (prior && item.at-prior.at<=EVENT_MS) {
      if (item.local>prior.local*1.10) local[local.length-1]=item
    } else local.push(item)
  }
  if (local.length) {
    local.sort((a,b)=>b.local-a.local)
    const [best,second]=local
    return second && second.local>=best.local*.35 ? [best,second] : [best]
  }
  let best
  for (const item of items)
    if (item.transient && (!best || item.transient>=best.transient)) best=item
  return best ? [best] : []
}

// Look for a single, reliable translation on the 160 x 90 grid. Reject
// a static view, a scene cut or ambiguous movement. Never move the image.
const RADIUS=8, TOLERANCE=18
// Stagger 32 interior probes so no offset touches the image boundary.
const probes=Int32Array.from({length:32},(_,i)=>
  ((11+(i*19)%68)*WIDTH+11+(i*47)%138)*4)
const shifts=[]
for (let y=-RADIUS;y<=RADIUS;y++) for (let x=-RADIUS;x<=RADIUS;x++)
  if (x || y) shifts.push({x,y,offset:(y*WIDTH+x)*4})
shifts.sort((a,b)=>a.x*a.x+a.y*a.y-b.x*b.x-b.y*b.y)

function matches(a,b,p,q) {
  return Math.abs(a[q]-b[p])<=TOLERANCE &&
         Math.abs(a[q+1]-b[p+1])<=TOLERANCE &&
         Math.abs(a[q+2]-b[p+2])<=TOLERANCE
}

function mismatches(a,b,offset,limit) {
  let errors=0
  for (let i=0;i<probes.length;i++) {
    const p=probes[i]
    if (!matches(a,b,p,p+offset) && ++errors>=limit) break
  }
  return errors
}

function translation(a,b,prior) {
  const still=mismatches(a,b,0,12)
  if (still<5) return null
  // Require at least 28 matches, improving on zero shift by at least 3.
  let limit=Math.min(5,still-2)
  let best=null
  if (prior) {
    const errors=mismatches(a,b,prior.offset,limit)
    if (!errors) return prior
    if (errors<limit) {best=prior; limit=errors}
  }
  for (const shift of shifts) {
    const errors=mismatches(a,b,shift.offset,limit)
    if (errors<limit) {
      best=shift
      limit=errors
      if (!errors) break
    }
  }
  return best
}

// Measure what the pan did not explain. Only score increases over
// recent local mismatch, so a persistent HUD cannot win every frame.
function residualPeak(a,b,shift,history,tiles) {
  const left=Math.max(0,-shift.x), right=Math.min(WIDTH,WIDTH-shift.x)
  const top=Math.max(0,-shift.y), bottom=Math.min(HEIGHT,HEIGHT-shift.y)
  tiles.fill(0)
  let total=0, peak=0, spread=0
  for (let y=top;y<bottom;y++) {
    for (let x=left,p=(y*WIDTH+left)*4;x<right;x++,p+=4) {
      if (matches(a,b,p,p+shift.offset)) continue
      tiles[Math.floor(y/TILE_H)*COLS+Math.floor(x/TILE_W)]++
    }
  }
  for(let i=0;i<tiles.length;i++){
    if (tiles[i]>=3) spread++
    const excess=Math.max(0,tiles[i]-history[i])
    peak=Math.max(peak,excess)
    total+=excess
    history[i]=Math.max(tiles[i],history[i]*.8)
  }
  // Parallax or a poor estimate scatters mismatches, even when sparse
  // probes happened to agree. Fall back to local evidence in that case.
  if (spread>tiles.length/4 || total<24 || peak<10 || total>WIDTH*HEIGHT*.16) return 0
  // Scale down edge slivers from persistent overlays (e.g. a status bar).
  const density=Math.min(1,total/Math.max(1,spread)/(AREA/3))
  return (1.25+density)*Math.min(1,total/AREA,peak/(AREA/4))
}

// Whole-frame fallback for a quick return to a previous scene. Stop once
// the remaining score cannot meet the threshold, without another tile map.
function returnStrength(edge, rgba, energy) {
  const a=edge.grid, threshold=.4*edge.item.energy
  let score=Math.min(edge.item.energy,energy)
  for (let p=0; p<a.length; p+=4) {
    const d=Math.max(Math.abs(a[p]-rgba[p]),Math.abs(a[p+1]-rgba[p+1]),Math.abs(a[p+2]-rgba[p+2]))
    if (d>=23) score-=d
    if (score<=threshold) return 0
  }
  return score
}

// Text over moving content may leave the background visible. Look for
// nearby new edges across scanlines, regardless of the text's polarity.
// Use the RGB sum (3 times mean intensity) without allocating another grid.
function horizontalEdge(p,i) {
  return p[i]+p[i+1]+p[i+2]-p[i+4]-p[i+5]-p[i+6]
}

function strokePeak(before,now,after,cells) {
  const threshold=3*22
  let total=0
  for(let top=0,k=0;top<HEIGHT;top+=TILE_H) {
    for(let left=0;left<WIDTH;left+=TILE_W,k++) {
      let ink=0
      const step=Math.min(TILE_W,WIDTH-1-left)*4
      for(let y=top;y<top+TILE_H;y++) {
        for(let i=(y*WIDTH+left)*4,end=i+step;i<end;i+=4) {
          const b=horizontalEdge(now,i)
          if (Math.abs(b)<=threshold) continue
          const a=Math.abs(horizontalEdge(before,i))
          const onset=Math.abs(b)-a-threshold
          if (onset<=0) continue
          if (!after) { ink+=onset; continue }
          // Prefer a stroke that persists in place. A stroke present in
          // just one sample still counts if both neighbors lack it.
          const c=horizontalEdge(after,i)
          const held=Math.min(onset,(b<0?-c:c)-a-threshold)
          const flash=Math.abs(b)-Math.max(a,Math.abs(c))-threshold
          ink+=Math.max(0,held,.78*flash)
        }
      }
      cells[k]=ink/(AREA*3)
      total+=cells[k]
    }
  }
  const mean=total/cells.length
  const score=spatialPeak(cells,.4)-2.6*mean
  if (score<=9) return 0
  // Repeating chart lines can swamp a notice. Compress high scores
  // without tying all strong candidates at a hard ceiling.
  const strength=score/(10+mean)
  const excess=Math.max(0,strength-2)
  return Math.min(strength,2)+excess/(1+1.5*excess)
}

// A translucent panel can introduce a cluster of blended colors even
// over scrolling text. Use a five-bit index per channel. Widespread
// changes (scene cuts, illumination) do not earn a local bonus.
function colorPeak(p,prior,current,cells) {
  current.fill(0)
  let total=0
  for(let top=0,k=0;top<HEIGHT;top+=TILE_H) {
    for(let left=0;left<WIDTH;left+=TILE_W,k++) {
      let count=0
      for(let y=top;y<top+TILE_H;y++) {
        for(let i=(y*WIDTH+left)*4,end=i+TILE_W*4;i<end;i+=4) {
          // Pack 32 x 32 x 32 presence bits into a 4 KiB palette.
          const key=((p[i]>>3)<<7)|((p[i+1]>>3)<<2)|(p[i+2]>>6)
          const bit=(p[i+2]>>3)&7
          count+=1-((prior[key]>>bit)&1)
          current[key]|=1<<bit
        }
      }
      cells[k]=count
      total+=count
    }
  }
  const density=total/(WIDTH*HEIGHT)
  if (density>.12 || total<12) return 0
  const score=spatialPeak(cells,.5)/(3*AREA)-2*density
  // Small clusters of antialiased text rarely fill a tile.
  return score>.05 ? Math.max(6*score,Math.sqrt(score)*5.2) : 0
}

// Compare against the current and preceding time slices, so repeating
// scenery does not look new on every pass. Only accepted samples advance
// this reference. No extra display image or source-sized grid is stored.
const COLOR_MS=480
class RecentColors {
  constructor() {
    this.recent=new Uint8Array(4096)
    this.block=new Uint8Array(4096)
    this.incoming=new Uint8Array(4096)
    this.since=-Infinity
  }
  update(rgba,at,cells) {
    if (at-this.since>=COLOR_MS) {
      if (at-this.since>=2*COLOR_MS) {
        this.recent.fill(0)
        this.since=at
      } else {
        this.recent.set(this.block)
        this.since+=COLOR_MS
      }
      this.block.fill(0)
    }
    const fresh=colorPeak(rgba,this.recent,this.incoming,cells)
    for(let i=0;i<this.recent.length;i++) {
      this.block[i]|=this.incoming[i]
      this.recent[i]|=this.incoming[i]
    }
    return fresh
  }
  clear() {
    this.recent.fill(0)
    this.block.fill(0)
    this.incoming.fill(0)
    this.since=-Infinity
  }
}

export class Keyframes {
  constructor() {
    this.seen = 0
    this.sequence = 0
    this.delivered = 0
    this.recent = []
    this.last = null
    this.colors=new RecentColors()
    this.scratch=motionMap()
    this.prior=motionMap()
    this.cells=new Float32Array(COLS*ROWS)
    this.history=new Float32Array(COLS*ROWS)
    this.shift=null
    this.pendingScore=false
  }

  sample(rgba, at, snapshot) {
    this.seen++
    this.expire(at)
    const d = this.last && difference(this.last.grid, rgba, this.scratch)
    // Score the previous image even if this sample is too similar to keep.
    // This check never waits for a new sample or another client request.
    if (this.pendingScore) {
      const latest=this.recent.at(-1)
      if (latest && latest.id>this.delivered && at-latest.at<=420) {
        const local=localPeak(this.prior,this.scratch,this.cells)
        const strokes=this.previous ? strokePeak(this.previous.grid,this.last.grid,rgba,this.cells) : 0
        // Prefer events supported by spatial and color changes together.
        const spatial=Math.max(latest.local??0,local,strokes)
        latest.local=Math.max(spatial,latest.color)+.6*Math.min(spatial,latest.color)
      } else if (latest && latest.id>this.delivered) {
        latest.local=Math.max(latest.local??0,latest.color)
      }
      this.pendingScore=false
    }
    if (d && !d.significant) return false
    // Thin out modest motion unless new strokes could disappear by the
    // next sample. Only accepted frames update the color reference.
    if (d && at - this.last.at < 270 && d.changed < 2200 && this.previous &&
        at - this.previous.at < 420 && difference(this.previous.grid,rgba).significant &&
        strokePeak(this.last.grid,rgba,null,this.cells)<1.5)
      return false
    const image = snapshot()
    const fresh=this.colors.update(rgba,at,this.cells)
    this.pendingScore=!!d
    const prior=this.prior
    this.prior=this.scratch
    this.scratch=prior
    const before = this.last
    this.previous = before
    this.last = { grid: rgba.slice(), at }
    const item = { id: ++this.sequence, at, image, energy: d?.energy ?? 0, color:fresh }
    this.shift=d && at-before.at<=420 && d.changed>=900 ? translation(before.grid,rgba,this.shift) : null
    if (this.shift) item.local=residualPeak(before.grid,rgba,this.shift,this.history,this.cells)
    else this.history.fill(0)
    // A short return close to the pre-change image identifies the frame
    // *before* dismissal. Keep only one extra 160 x 90 grid for this check.
    const edge = this.edge
    if (edge && item.energy >= edge.item.energy * .5) {
      const strength=returnStrength(edge,rgba,item.energy)
      if (strength) edge.item.transient=strength
    }
    if (before && (!edge || item.energy >= edge.item.energy || edge.item.transient))
      this.edge = {grid:before.grid,item}
    this.recent.push(item)
    if (this.recent.length > LIMIT) {
      // Drop consumed frames first. During constant motion, thin out dense
      // intervals instead of losing the entire start of a long tool round trip.
      let remove = 0, best = Infinity
      const r = this.recent
      if (r[0].id > this.delivered) {
        const pinned = highlights(r.slice(1,-1))
        for (let i=1;i<r.length-1;i++) {
          if (pinned.includes(r[i])) continue
          const span = r[i+1].at - r[i-1].at
          const cost = span * (1+Math.min(1,r[i].energy/800000))
          if (cost < best) { remove=i; best=cost }
        }
      }
      const [removed] = r.splice(remove,1)
      if (removed === this.edge?.item) this.edge = null
      removed.image.release()
    }
    return true
  }

  expire(at) {
    while (this.recent.length && at - this.recent[0].at > MAX_AGE)
      this.recent.shift().image.release()
    if (this.edge && at - this.edge.item.at > 1200) this.edge = null
    if (this.previous && at - this.previous.at > 420) this.previous = null
  }

  // Old and superseded images have no downstream handle. Acknowledge only
  // after the consuming process accepts a complete delivery.
  acknowledge(id) {
    if (Number.isInteger(id) && id > this.delivered && id <= this.sequence)
      this.delivered = id
    if (this.edge?.item.id <= this.delivered) this.edge = null
  }

  select(at) {
    this.expire(at)
    const pending = this.recent.filter(f => f.id > this.delivered)
    if (pending.length <= 4) return pending
    const middle = pending.slice(1, -1)
    const [event, second] = highlights(middle)
    const peak = event ?? middle.reduce((a, b) => a.energy >= b.energy ? a : b)
    const spacing = f => Math.min(Math.abs(f.at-peak.at),f.at-pending[0].at,pending.at(-1).at-f.at)
    const far = second ?? middle.filter(f => f !== peak).sort((a,b) => spacing(b)-spacing(a))[0]
    return [pending[0], peak, far, pending.at(-1)].sort((a,b) => a.at - b.at)
  }

  clear() {
    for (const f of this.recent) f.image.release()
    this.recent = []
    this.last = null
    this.previous = this.edge = null
    this.pendingScore=false
    for (const map of [this.prior,this.scratch]) {
      map.activity.fill(0)
      map.drift.fill(0)
      map.mean=0
    }
    this.shift=null
    this.history.fill(0)
    this.colors.clear()
    this.cells.fill(0)
  }
}
