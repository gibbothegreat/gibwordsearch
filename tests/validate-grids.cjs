const fs=require('fs'),assert=require('assert'),read=f=>fs.readFileSync(f,'utf8'),N=18,norm=w=>w.replace(/[^A-Z]/g,'')
const s=read('cloud-preview/index.html'),data=JSON.parse(s.match(/const DATA=(\[.*?\]);/s)[1])
assert.equal(data.length,365)
let code=s.slice(s.indexOf('const locationCache'),s.indexOf('function draw()'))
let {locations,recognizeCircle}=Function('N','norm',code+';return {locations,recognizeCircle}')(N,norm)
let prev=new Set(),tests=0,old=0
for(let [i,p] of data.entries()){
 let loc=locations(p),paths=Object.values(loc).flat()
 assert.equal(p.grid.length,324)
 for(let w of p.words){
 let key=norm(w),matches=[]
 for(let k=0;k<324;k++)for(let step of [1,17,18,19]){
 let a=Array.from(key,(_,j)=>k+step*j)
 if(a.at(-1)>=324||a.some((v,j)=>j&&Math.abs(v%18-a[j-1]%18)>1))continue
 let letters=a.map(v=>p.grid[v]).join('')
 if(letters===key||[...letters].reverse().join('')===key)matches.push(a)
 }
 assert(matches.length&&matches.length===loc[w].length,w)
 if(i>=29){assert(!prev.has(key));assert.equal(matches.length,1);assert.deepEqual([...loc[w][0]].sort(),[...p.solutions[w]].sort());assert.equal(p.solutions[w].map(k=>p.grid[k]).join(''),key)}
 else old+=matches.length-1
 for(let a of matches){
 let x=a[0]%18+.5,y=Math.floor(a[0]/18)+.5,dx=a.at(-1)%18+.5-x,dy=Math.floor(a.at(-1)/18)+.5-y,L=Math.hypot(dx,dy),u=dx/L,v=dy/L
 let points=[]
 for(let j=0;j<=64;j++){
 let t=j*Math.PI/32,r=.43*Math.sin(t),q=(L/2+.43)*Math.cos(t)+L/2
 points.push({x:x+q*u-r*v,y:y+q*v+r*u})
 }
 let hit=recognizeCircle(points,paths,18)
 assert(hit&&hit.every(h=>a.includes(h))&&hit.length===a.length,[i,w])
 tests++
 }
 }
 prev=new Set(p.words.map(norm))
}
console.log({tests,old})
