/* فهرست ویدئوها: پس از آماده شدن هر ویدئو، یک مورد به آرایه همان بستر اضافه شود.
نمونه یوتیوب: {title:"عنوان",description:"توضیح کوتاه",embedUrl:"https://www.youtube-nocookie.com/embed/VIDEO_ID"}
نمونه آپارات: {title:"عنوان",description:"توضیح کوتاه",embedUrl:"https://www.aparat.com/video/video/embed/videohash/VIDEO_HASH"}
*/
window.VIDEO_LIBRARY = window.VIDEO_LIBRARY || {youtube:[],aparat:[]};
(function(){
 const root=document.querySelector('[data-video-platform]');
 if(!root)return;
 const platform=root.dataset.videoPlatform;
 const items=(window.VIDEO_LIBRARY[platform]||[]).filter(v=>v&&v.title&&v.embedUrl);
 const grid=document.getElementById('videoGrid');
 const empty=document.getElementById('videoEmpty');
 if(!items.length){empty.hidden=false;return;}
 empty.hidden=true;
 items.forEach(video=>{
  const card=document.createElement('article');card.className='video-card';
  const frame=document.createElement('div');frame.className='video-frame';
  const iframe=document.createElement('iframe');
  iframe.src=video.embedUrl;iframe.title=video.title;iframe.loading='lazy';
  iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
  iframe.allowFullscreen=true;iframe.referrerPolicy='strict-origin-when-cross-origin';
  frame.appendChild(iframe);
  const info=document.createElement('div');info.className='video-info';
  const title=document.createElement('h2');title.textContent=video.title;info.appendChild(title);
  if(video.description){const desc=document.createElement('p');desc.textContent=video.description;info.appendChild(desc);}
  card.append(frame,info);grid.appendChild(card);
 });
})();
