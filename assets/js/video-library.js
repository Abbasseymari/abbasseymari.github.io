/* فهرست ویدئوها؛ ترتیب نمایش مطابق داده‌های ثبت‌شده است. */
window.VIDEO_LIBRARY = window.VIDEO_LIBRARY || {youtube:[],aparat:[]};
(function(){
 const root=document.querySelector('[data-video-platform]');
 if(!root)return;
 const platform=root.dataset.videoPlatform;
 const items=(window.VIDEO_LIBRARY[platform]||[]).filter(v=>v&&v.title&&v.videoId);
 const grid=document.getElementById('videoGrid');
 const empty=document.getElementById('videoEmpty');
 if(!grid||!empty)return;
 if(!items.length){empty.hidden=false;return;}
 empty.hidden=true;
 const sorted=[...items].sort((a,b)=>{
  const da=Date.parse(a.publishedAt||'')||0;
  const db=Date.parse(b.publishedAt||'')||0;
  return db-da || (a.order||0)-(b.order||0);
 });
 sorted.forEach(video=>{
  const card=document.createElement('article');card.className='video-card';
  const frame=document.createElement('div');frame.className='video-frame';
  const cover=document.createElement('img');
  cover.className='video-cover';
  cover.src='https://i.ytimg.com/vi/'+encodeURIComponent(video.videoId)+'/hqdefault.jpg';
  cover.alt='کاور ویدئو: '+video.title;cover.loading='lazy';cover.decoding='async';
  const play=document.createElement('button');
  play.className='video-play';play.type='button';play.setAttribute('aria-label','پخش '+video.title);
  play.innerHTML='<span aria-hidden="true"></span>';
  play.addEventListener('click',()=>{
   const iframe=document.createElement('iframe');
   const start=Number.isFinite(video.startSeconds)&&video.startSeconds>0?'&start='+video.startSeconds:'';
   const origin='&origin='+encodeURIComponent(window.location.origin);
   iframe.src='https://www.youtube.com/embed/'+encodeURIComponent(video.videoId)+'?autoplay=1&rel=0&playsinline=1'+start+origin;
   iframe.title=video.title;iframe.loading='eager';
   iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
   iframe.allowFullscreen=true;
   /* ارسال نشانی ارجاع‌دهنده به پلیر برای شناسایی صحیح صفحه میزبان */
   iframe.referrerPolicy='no-referrer-when-downgrade';
   frame.replaceChildren(iframe);
   play.remove();
  },{once:true});
  frame.append(cover,play);
  const info=document.createElement('div');info.className='video-info';
  const title=document.createElement('h2');title.textContent=video.title;
  const open=document.createElement('a');
  open.className='video-open-link';
  open.href='https://www.youtube.com/watch?v='+encodeURIComponent(video.videoId)+(video.startSeconds?'&t='+video.startSeconds+'s':'');
  open.target='_blank';open.rel='noopener noreferrer';
  open.textContent='اگر پخش داخل سایت انجام نشد، ویدئو را در یوتیوب باز کنید';
  info.append(title,open);
  card.append(frame,info);grid.appendChild(card);
  if(video.fetchTitle){
   const endpoint='https://www.youtube.com/oembed?url='+encodeURIComponent('https://www.youtube.com/watch?v='+video.videoId)+'&format=json';
   fetch(endpoint).then(r=>{if(!r.ok)throw new Error('metadata unavailable');return r.json();})
    .then(data=>{if(data.title){title.textContent=data.title;play.setAttribute('aria-label','پخش '+data.title);cover.alt='کاور ویدئو: '+data.title;}})
    .catch(()=>{});
  }
 });
})();