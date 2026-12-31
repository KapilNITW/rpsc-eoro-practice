// Static PDF downloads: exact pre-rendered PDF bytes are requested from small subject packs;
// all major/combined PDFs remain ordinary direct file downloads.
function packedHref(file,base=''){return window.EORO_PDF_PACKS?.[file]?base+'pdf-download.html?file='+encodeURIComponent(file):base+file+'?v=compact5'}
const packedCache=new Map();
async function downloadPackedPdf(file,base=''){
 const item=window.EORO_PDF_PACKS?.[file];if(!item)throw Error('Invalid PDF');
 let buf;
 if(item.gzip){
  const key=base+item.pack;
  if(!packedCache.has(key)){const task=(async()=>{const r=await fetch(key);if(!r.ok)throw Error('PDF unavailable: '+r.status);const raw=await r.arrayBuffer();const b=new Uint8Array(raw);return b[0]===31&&b[1]===139?new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():raw})();packedCache.set(key,task);task.catch(()=>packedCache.delete(key));if(packedCache.size>3)packedCache.delete(packedCache.keys().next().value)}
  buf=(await packedCache.get(key)).slice(item.offset,item.offset+item.size);
 }else{const response=await fetch(base+item.pack,{headers:{Range:'bytes='+item.offset+'-'+(item.offset+item.size-1)}});if(!response.ok)throw Error('PDF unavailable: '+response.status);buf=await response.arrayBuffer();if(response.status===200)buf=buf.slice(item.offset,item.offset+item.size)}
 const bytes=new Uint8Array(buf);
 if(bytes.length!==item.size||String.fromCharCode(...bytes.slice(0,4))!=='%PDF')throw Error('Incomplete PDF');
 if(crypto.subtle){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf))).map(v=>v.toString(16).padStart(2,'0')).join('');if(hash!==item.sha256)throw Error('PDF integrity check failed')}
 const url=URL.createObjectURL(new Blob([buf],{type:'application/pdf'}));let a=document.createElement('a');a.href=url;a.download=file;a.hidden=true;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
document.addEventListener('click',async e=>{
 let a=e.target.closest?.('a[href*="pdf-download.html?file="]');if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 const u=new URL(a.href);const file=u.searchParams.get('file');if(!window.EORO_PDF_PACKS?.[file])return;
 e.preventDefault();if(a.dataset.downloading)return;
 a.dataset.downloading='1';let prior=a.textContent;a.textContent='PDF डाउनलोड हो रही है…';a.setAttribute('aria-busy','true');
 try{await downloadPackedPdf(file,new URL('.',u).href)}
 catch(err){window.open(u.href,'_blank','noopener')}
 finally{a.textContent=prior;delete a.dataset.downloading;a.removeAttribute('aria-busy')}
});
