(()=>{
 const domain=location.hostname.replace(/^www\./,'').split('.')[0].toLowerCase();
 const items=new Set();
 let bytes=0;
 function add(value){
   if(value&&items.size<10&&!items.has(value)&&bytes+value.length<420000){
     items.add(value);bytes+=value.length;
   }
 }
 for(const node of document.querySelectorAll('svg,img')){
   const rect=node.getBoundingClientRect();
   if(!rect.width||!rect.height||rect.top+scrollY>340||node.closest('footer,article,[itemtype*="Product"],[data-testid*="product" i]'))continue;
   const home=node.closest('a[href="/"]');
   const header=node.closest('header,[role=banner],[data-widget*="header" i]')||/header/i.test(node.getAttribute('elementtiming')||'');
   const named=node.closest('[class*="logo" i],[data-testid*="logo" i],[id*="logo" i]')||node.querySelector('[fill*="logo" i]');
   const match=domain.length>=3&&node.alt?.trim().toLowerCase()===domain;
   if(!match&&!named&&!(header&&home&&rect.width>rect.height*1.6))continue;
   if(node.localName==='svg'){
     const clone=node.cloneNode(true);
     for(const el of clone.querySelectorAll('script,style,foreignObject,image,metadata,title,desc'))el.remove();
     if(!clone.hasAttribute('viewBox'))clone.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);
     clone.setAttribute('class','logo');
     add(clone.outerHTML);
   }else if(node.complete&&node.naturalWidth){
     try{
       const canvas=document.createElement('canvas'),scale=Math.min(1,512/Math.max(node.naturalWidth,node.naturalHeight));
       canvas.width=Math.max(1,Math.round(node.naturalWidth*scale));
       canvas.height=Math.max(1,Math.round(node.naturalHeight*scale));
       canvas.getContext('2d').drawImage(node,0,0,canvas.width,canvas.height);
       add('<img class="logo" src="'+canvas.toDataURL()+'">');
     }catch{}
   }
 }
 return [...items].join('');
})();
