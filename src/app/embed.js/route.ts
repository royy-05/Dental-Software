import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const hostOrigin = (process.env.APP_BASE_URL || req.nextUrl.origin).replace(/\/$/, "");
  const js = `(function(){
  var s=document.currentScript;
  if(!s)return;
  var clinic=s.getAttribute("data-clinic");
  if(!clinic)return;
  var mode=(s.getAttribute("data-mode")||"inline").toLowerCase();
  var targetSel=s.getAttribute("data-target")||"";
  var btnText=s.getAttribute("data-button-text")||"Book Online";
  var btnColor=s.getAttribute("data-color")||"#0D4F4B";
  var widgetOrigin=${JSON.stringify(hostOrigin)};
  var qp=new URLSearchParams();
  var loc=s.getAttribute("data-location"); if(loc)qp.set("location",loc);
  var rsn=s.getAttribute("data-reason"); if(rsn)qp.set("reason",rsn);
  var prv=s.getAttribute("data-provider"); if(prv)qp.set("provider",prv);
  try{
    var pUrl=new URLSearchParams(window.location.search);
    ["utm_source","utm_medium","utm_campaign"].forEach(function(k){
      var v=pUrl.get(k);
      if(v)qp.set(k,v.slice(0,120));
    });
    if(window.location.hostname)qp.set("ref",window.location.hostname.slice(0,200));
  }catch(_){}
  var iframeSrc=widgetOrigin+"/widget/"+encodeURIComponent(clinic)+(qp.toString()?("?"+qp.toString()):"");
  function makeFrame(minH){
    var f=document.createElement("iframe");
    f.src=iframeSrc;
    f.title="Book appointment";
    f.style.cssText="width:100%;border:0;display:block;min-height:"+minH+"px;border-radius:12px;background:#fff;";
    f.setAttribute("loading","lazy");
    return f;
  }
  var modal=null,lastFocus=null,modalFrame=null;
  function closeModal(){
    if(!modal)return;
    document.removeEventListener("keydown",onKey);
    modal.remove();
    modal=null;
    modalFrame=null;
    if(lastFocus&&typeof lastFocus.focus==="function"){lastFocus.focus();}
    lastFocus=null;
  }
  function onKey(e){
    if(e.key==="Escape"){e.preventDefault();closeModal();return;}
    if(e.key==="Tab"&&modal){
      var focusables=modal.querySelectorAll('button,iframe,[tabindex]:not([tabindex="-1"])');
      if(!focusables.length)return;
      var first=focusables[0],last=focusables[focusables.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
  }
  function openModal(triggerEl){
    if(modal)return;
    lastFocus=triggerEl||document.activeElement;
    modal=document.createElement("div");
    modal.setAttribute("role","dialog");
    modal.setAttribute("aria-modal","true");
    modal.setAttribute("aria-label","Book an appointment");
    modal.style.cssText="position:fixed;inset:0;z-index:2147483646;background:rgba(11,46,43,0.55);display:flex;align-items:center;justify-content:center;padding:16px;";
    var box=document.createElement("div");
    box.style.cssText="position:relative;width:min(680px,100%);max-height:92vh;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.28);display:flex;flex-direction:column;";
    var closeBtn=document.createElement("button");
    closeBtn.type="button";
    closeBtn.setAttribute("aria-label","Close booking modal");
    closeBtn.textContent="×";
    closeBtn.style.cssText="position:absolute;top:10px;right:12px;z-index:2;width:32px;height:32px;border-radius:999px;border:1px solid #e2e5e1;background:#fff;color:#1a2b2a;font-size:20px;line-height:1;cursor:pointer;";
    closeBtn.onclick=closeModal;
    modalFrame=makeFrame(620);
    modalFrame.style.height="min(760px,86vh)";
    box.appendChild(closeBtn);
    box.appendChild(modalFrame);
    modal.appendChild(box);
    modal.addEventListener("click",function(e){if(e.target===modal)closeModal();});
    document.body.appendChild(modal);
    document.addEventListener("keydown",onKey);
    closeBtn.focus();
  }
  var inlineFrame=null;
  if(mode==="inline"){
    inlineFrame=makeFrame(640);
    var hostEl=targetSel?document.querySelector(targetSel):null;
    if(hostEl){hostEl.innerHTML="";hostEl.appendChild(inlineFrame);}
    else if(s.parentNode){s.parentNode.insertBefore(inlineFrame,s.nextSibling);}
  }else if(mode==="button"){
    var b=document.createElement("button");
    b.type="button";
    b.textContent=btnText;
    b.setAttribute("aria-label",btnText);
    b.style.cssText="position:fixed;right:20px;bottom:20px;z-index:2147483645;background:"+btnColor+";color:#fff;border:0;border-radius:999px;padding:13px 22px;font:600 15px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.24);cursor:pointer;";
    b.onclick=function(){openModal(b);};
    document.body.appendChild(b);
  }else if(mode==="popup"){
    var triggers=targetSel?document.querySelectorAll(targetSel):[];
    triggers.forEach(function(el){
      el.addEventListener("click",function(ev){ev.preventDefault();openModal(el);});
    });
  }
  window.addEventListener("message",function(ev){
    if(ev.origin!==widgetOrigin)return;
    var d=ev.data;
    if(!d||typeof d!=="object"||typeof d.type!=="string"||d.type.indexOf("kivi:")!==0)return;
    if(d.type==="kivi:resize"&&typeof d.height==="number"&&inlineFrame&&ev.source===inlineFrame.contentWindow){
      inlineFrame.style.height=Math.max(420,Math.min(1800,Math.ceil(d.height)))+"px";
    }else if(d.type==="kivi:close"){
      closeModal();
    }else if(d.type==="kivi:booked"){
      try{document.dispatchEvent(new CustomEvent("kivi:booked",{detail:{clinic:clinic}}));}catch(_){}
    }
  });
})();`;

  return new Response(js, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=300, stale-while-revalidate=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
