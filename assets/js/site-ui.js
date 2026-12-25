/* Shared accessibility helpers. Existing page behavior is unchanged unless these methods are called. */
(()=>{"use strict";
const getLiveRegion=()=>{let node=document.getElementById("site-announcer");if(!node){node=document.createElement("div");node.id="site-announcer";node.className="ui-visually-hidden";node.setAttribute("aria-live","polite");node.setAttribute("aria-atomic","true");document.body.appendChild(node);}return node;};
const announce=(message,priority="polite")=>{const node=getLiveRegion();node.setAttribute("aria-live",priority==="assertive"?"assertive":"polite");node.textContent="";requestAnimationFrame(()=>{node.textContent=String(message??"");});};
const setBusy=(control,busy,busyLabel="در حال انجام…")=>{if(!control)return;if(busy){if(!("originalLabel"in control.dataset))control.dataset.originalLabel=control.textContent.trim();control.disabled=true;control.setAttribute("aria-busy","true");control.textContent=busyLabel;}else{control.disabled=false;control.removeAttribute("aria-busy");if("originalLabel"in control.dataset){control.textContent=control.dataset.originalLabel;delete control.dataset.originalLabel;}}};
const setStatus=(target,message,type="info")=>{if(!target)return;const safeType=["error","success","info"].includes(type)?type:"info";target.classList.add("ui-status",`ui-status--${safeType}`);target.setAttribute("role",safeType==="error"?"alert":"status");target.setAttribute("aria-live",safeType==="error"?"assertive":"polite");target.textContent=String(message??"");};
window.SeymariUI=Object.freeze({announce,setBusy,setStatus});
})();
