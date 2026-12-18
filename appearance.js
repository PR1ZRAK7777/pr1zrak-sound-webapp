// Local visual preferences never affect playback, volume or access permissions.
const PALETTE = {white:[255,255,255],purple:[182,120,255],blue:[90,180,255],red:[255,90,115]};
const DEFAULTS = {
  color:"white", custom:"#89edff", background:"black", winter:"on", intensity:"bright",
  size:33, blur:36, opacity:23, speed:100, bass:100, light:100,
  shape:"circle", spin:"24", sparks:"on", orbit:"on"
};
const looks = {
  ice:{color:"custom",custom:"#88eaff",speed:65,winter:"dense",spin:"48"},
  sun:{color:"custom",custom:"#ff996f",background:"dusk",winter:"off",bass:130,shape:"tile",spin:"0"},
  minimal:{background:"oled",speed:35,bass:55,light:72,intensity:"calm",sparks:"off",orbit:"off",spin:"0",winter:"off"}
};
const KEY = "pr1zrak_appearance_v1";
export function createAppearance(visualizer) {
  let saved={};
  try { saved=JSON.parse(localStorage.getItem(KEY)||"{}"); } catch (_) {}
  const settings={...DEFAULTS};
  const ids={color:"aura-color",background:"player-background",intensity:"aura-intensity"};
  const controls={};
  for(const name of Object.keys(DEFAULTS)){
    const c=controls[name]=document.getElementById(ids[name] || name);
    const v=saved?.[name];
    if(c.type==="range"){
      if(Number.isFinite(v)) settings[name]=Math.min(+c.max,Math.max(+c.min,v));
    } else if(c.type==="color"){
      if(typeof v==="string" && /^#[0-9a-f]{6}$/i.test(v)) settings[name]=v;
    } else if([...c.options].some(o=>o.value===v)) settings[name]=v;
  }
  let cover="", sampled=null, generation=0;
  const backdrop=document.getElementById("cover-backdrop");
  const snow=document.getElementById("snow");
  function snowCount(count){
    while(snow.childElementCount>count) snow.lastElementChild.remove();
    for(let i=snow.childElementCount;i<count;i++){
      const dot=document.createElement("i");
      dot.style.cssText=`left:${(i*37)%100}%;--size:${1.5+i%4*.7}px;animation-duration:${13+i%9}s;animation-delay:-${(i*.618%1)*(13+i%9)}s;opacity:${.22+i%5*.1}`;
      snow.append(dot);
    }
  }
  document.getElementById("look-close").onclick=()=>{
    document.getElementById("appearance-panel").open=false;
  };
  const root=document.documentElement;
  function apply() {
    snow.hidden=settings.winter==="off";
    snowCount(settings.winter==="dense"?70:32);
    document.getElementById("custom-row").hidden=settings.color!=="custom";
    const rgb=settings.color==="custom" ? settings.custom.match(/../g).map(v=>parseInt(v,16))
      : PALETTE[settings.color] || sampled || PALETTE.purple;
    visualizer.setAppearance(rgb,settings.intensity,settings);
    for(const prop of ["background","shape","spin","orbit"]) root.dataset[prop]=settings[prop];
    root.style.setProperty("--cover-size",settings.size+"%");
    root.style.setProperty("--spin-time",settings.spin+"s");
    root.style.setProperty("--cover-opacity",settings.opacity/100);
    root.style.setProperty("--cover-blur",settings.blur+"px");
    root.style.setProperty("--aura-light",settings.light/100);
    document.documentElement.style.setProperty("--aura-rgb",rgb.join(", "));
    backdrop.style.backgroundImage=cover ? `url(${JSON.stringify(cover)})` : "none";
    backdrop.classList.toggle("visible",settings.background==="cover" && Boolean(cover));
    for(const [name,control] of Object.entries(controls)) control.value=settings[name];
  }
  async function sample(url,version) {
    try {
      const image=new Image(); image.crossOrigin="anonymous";
      await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
      if(version!==generation) return;
      const c=document.createElement("canvas");c.width=c.height=24;
      const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0,24,24);
      const pixels=ctx.getImageData(0,0,24,24).data;
      let sum=[0,0,0],weight=0;
      for(let i=0;i<pixels.length;i+=4){
        const rgb=[pixels[i],pixels[i+1],pixels[i+2]],max=Math.max(...rgb),min=Math.min(...rgb);
        const w=(max-min)/255;
        if(max<45 || w<0.12 || pixels[i+3]<128) continue;
        rgb.forEach((n,j)=>sum[j]+=n*w);weight+=w;
      }
      if(weight){sampled=sum.map(n=>Math.round(n/weight));const max=Math.max(...sampled);sampled=sampled.map(n=>Math.min(255,Math.round(n*235/max)));}
      if(settings.color==="auto") apply();
    } catch (_) { /* Covers without CORS use the purple fallback; playback is unaffected. */ }
  }
  function save() {
    try {localStorage.setItem(KEY,JSON.stringify(settings));}catch(_){}
    apply();
  }
  for(const [name,control] of Object.entries(controls)) {
    control.addEventListener(control.tagName==="SELECT"?"change":"input",()=>{
      settings[name]=control.type==="range"?control.valueAsNumber:control.value;
      save();
      if(name==="color" && settings.color==="auto" && cover && !sampled) sample(cover,generation);
    });
  }
  for(const button of document.querySelectorAll("[data-look]")) button.addEventListener("click",()=>{
    Object.assign(settings,DEFAULTS,looks[button.dataset.look]);
    save();
  });
  document.getElementById("appearance-reset").onclick=()=>{
    Object.assign(settings,DEFAULTS);try{localStorage.removeItem(KEY);}catch(_){}apply();
  };
  apply();
  return {setCover(value){
    let next="";
    if(value){
      try {
        const url=new URL(value,location.href);
        if(url.protocol==="https:" || url.origin===location.origin) next=url.href;
      } catch (_) { next=""; }
    }
    if(next===cover)return;
    cover=next;sampled=null;generation++;apply();
    if(settings.color==="auto" && cover)sample(cover,generation);
  }};
}
