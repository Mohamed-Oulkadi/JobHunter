/**
 * Builds the self-contained one-click browser bookmarklet snippet targeting
 * POST <appOrigin>/api/ingest/clip with Bearer Personal API Key authentication.
 */
export function buildJobClipperBookmarklet(appOrigin: string, apiKey: string): string {
  const cleanOrigin = appOrigin.trim().replace(/\/+$/, "");
  const cleanKey = apiKey.trim();

  // Keep payload compact and XSS-safe by creating DOM text nodes rather than innerHTML.
  const source = `(function(){
  var origin=${JSON.stringify(cleanOrigin)};
  var key=${JSON.stringify(cleanKey)};
  if(!key){alert("JobHunter Bookmarklet: No API key configured. Generate a key in Integrations.");return;}
  var id="jobhunter-clipper-toast";
  var prev=document.getElementById(id);
  if(prev)prev.remove();
  function show(bg,text,linkUrl,linkLabel){
    var el=document.getElementById(id);
    if(el)el.remove();
    el=document.createElement("div");
    el.id=id;
    el.style.cssText="position:fixed;top:16px;right:16px;z-index:2147483647;max-width:360px;padding:12px 16px;border-radius:10px;color:#fff;font-family:system-ui,-apple-system,sans-serif;font-size:13px;line-height:1.45;box-shadow:0 12px 30px rgba(0,0,0,0.28);display:flex;flex-direction:column;gap:6px;background:"+bg;
    var msg=document.createElement("div");
    msg.textContent=text;
    el.appendChild(msg);
    if(linkUrl){
      var a=document.createElement("a");
      a.href=linkUrl;
      a.target="_blank";
      a.rel="noopener noreferrer";
      a.textContent=linkLabel||"Open in JobHunter";
      a.style.cssText="color:#fff;font-weight:600;text-decoration:underline;font-size:12px;";
      el.appendChild(a);
    }
    document.body.appendChild(el);
    setTimeout(function(){if(el.parentNode)el.remove();},6500);
  }
  show("#1e293b","JobHunter: Clipping job posting...");
  var scripts=document.querySelectorAll('script[type="application/ld+json"]');
  var jsonBlocks=[];
  for(var i=0;i<scripts.length;i++){
    var txt=(scripts[i].textContent||"").trim();
    if(txt){
      try{jsonBlocks.push(JSON.parse(txt));}catch(e){}
    }
  }
  var jsonLdRaw=jsonBlocks.length>0?JSON.stringify(jsonBlocks).slice(0,120000):undefined;
  var ogTitle=(document.querySelector('meta[property="og:title"]')||{}).content||"";
  var ogSite=((document.querySelector('meta[property="og:site_name"]')||{}).content||"").trim();
  var h1=(document.querySelector("h1")||{}).textContent||"";
  var ignoredSites=/^(linkedin|indeed|glassdoor|greenhouse|lever|ashby|workday|wellfound)$/i;
  var companyName=ogSite&&!ignoredSites.test(ogSite)?ogSite:undefined;
  var title=(ogTitle||h1||document.title||"").trim().slice(0,255);
  var mainEl=document.querySelector("main,article,[role='main'],.jobs-description__content,#content")||document.body;
  var description=mainEl&&mainEl.innerText?mainEl.innerText.trim().slice(0,18000):undefined;
  fetch(origin+"/api/ingest/clip",{
    method:"POST",
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},
    body:JSON.stringify({
      url:window.location.href,
      title:title||undefined,
      companyName:companyName,
      description:description,
      jsonLdRaw:jsonLdRaw
    })
  }).then(function(res){
    return res.json().catch(function(){return{};}).then(function(data){return{ok:res.ok,status:res.status,data:data};});
  }).then(function(r){
    if(r.ok&&r.data.duplicate){
      show("#b45309","Already tracked: "+r.data.companyName+" — "+r.data.roleTitle,r.data.appUrl,"View Existing Card →");
      return;
    }
    if(r.ok){
      show("#047857","Saved to JobHunter: "+r.data.companyName+" — "+r.data.roleTitle,r.data.appUrl,"Open in Pipeline →");
      return;
    }
    show("#b91c1c","JobHunter error ("+r.status+"): "+(r.data.error||"Unable to save job."));
  }).catch(function(){
    show("#b91c1c","Blocked by site CSP or server unreachable. Copy this URL into JobHunter Auto-Fill instead.");
  });
})();`;

  return `javascript:${source.replace(/\n\s*/g, "")}`;
}
