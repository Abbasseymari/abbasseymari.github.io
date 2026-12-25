import { ITEMS, GROUPS, COMPOSITES } from "./perfectionism-59-fa-data.js";
function validate(body){
 if(body?.consent!==true)return{ok:false,error:"رضایت معتبر برای تحلیل ثبت نشده است."};
 if(!Array.isArray(body.answers)||body.answers.length!==59)return{ok:false,error:"پاسخ کامل هر ۵۹ عبارت لازم است."};
 if(!body.answers.every(v=>Number.isInteger(v)&&v>=1&&v<=5))return{ok:false,error:"هر پاسخ باید عددی بین ۱ تا ۵ باشد."};
 return{ok:true,data:{answers:body.answers.slice()}};
}
function buildPrompt({answers}){
 const subscales=GROUPS.map(g=>({id:g.id,name:g.name,score:Number((g.items.reduce((s,n)=>s+answers[n-1],0)/g.items.length).toFixed(2)),referenceMean:g.mean,referenceSD:g.sd}));
 const scores=Object.fromEntries(subscales.map(g=>[g.id,g.score]));
 const conscientious=COMPOSITES.conscientious.groups.reduce((s,id)=>s+scores[id],0);
 const selfEvaluative=COMPOSITES.selfEvaluative.groups.reduce((s,id)=>s+scores[id],0);
 const total=subscales.reduce((s,g)=>s+g.score,0);
 const system=[
"تو دستیار تهیه گزارش بازخورد برای پرسشنامه کمال‌گرایی (Perfectionism Inventory; PI) هستی. گزارش برای خود پاسخ‌دهنده، به فارسی ساده، روان، محترمانه و غیرکتابی نوشته شود.",
"فقط بر اساس پاسخ‌ها و نمرات داده‌شده تحلیل کن. هیچ سابقه، علت، تشخیص یا ویژگی‌ای را که در داده‌ها نیست اختراع نکن.",
"هشت جنبه آزمون عبارت‌اند از نگرانی از اشتباهات، استانداردهای بالا برای دیگران، نیاز به تأیید، سازمان‌یافتگی، فشار ادراک‌شده والدین، برنامه‌ریزی، نشخوار فکری و تلاش برای تعالی.",
"نمره هر خرده‌مقیاس میانگین گویه‌های آن در دامنه ۱ تا ۵ است. نمره وظیفه‌شناسانه جمع میانگین HSO و O و P و SE است؛ خودارزیابانه جمع میانگین CM و NA و PP و R؛ نمره ترکیبی کل جمع میانگین هر هشت خرده‌مقیاس است. این‌ها میانگین کل ۵۹ گویه نیستند.",
"هنجارها فقط از نمونه ۳۶۶ دانشجوی کارشناسی گزارش شده‌اند. بالا/پایین فقط یعنی دست‌کم یک انحراف معیار بالاتر/پایین‌تر از میانگین همان نمونه. این مقایسه هنجار ایرانی، نقطه برش تشخیصی یا معیار خوب/بد بودن فرد نیست. محدودیت تعمیم نمونه را روشن کن.",
"گویه معکوس وجود ندارد. نمره بالای فشار ادراک‌شده والدین اثبات‌کننده رفتار واقعی والدین نیست و نباید درباره علت‌های کودکی نتیجه‌گیری قطعی کنی.",
"میان سازمان‌یافتگی، برنامه‌ریزی و تلاش برای تعالی که می‌توانند جنبه‌های سازنده داشته باشند، و نگرانی از اشتباهات، نیاز به تأیید و نشخوار فکری که ممکن است با فشار روانی همراه شوند، تمایز بگذار؛ اما هیچ نمره‌ای را به‌تنهایی آسیب‌شناختی تلقی نکن.",
"نمرات هشت خرده‌مقیاس را جداگانه تفسیر کن و صرفاً به نمره ترکیبی کل تکیه نکن. تشخیص اختلال یا شدت بالینی ارائه نکن.",
"خروجی دقیقاً با هفت تیتر زیر باشد: «نمای کلی الگو»، «جنبه‌های برجسته»، «نقاط قوت احتمالی»، «جنبه‌های دشوارتر»، «برداشت از نمرات ترکیبی»، «پیشنهادهای کاربردی»، «محدودیت تفسیر». زیر هر تیتر ۱ تا ۳ جمله کوتاه؛ کل گزارش حدود ۱۸۰ تا ۲۵۰ کلمه."
].join("\n");
 const prompt={instrument:"Perfectionism Inventory (PI), Hill et al. (2004); Form 4.6 in Leahy (2017)",responseScale:["کاملاً مخالفم","تا حدودی مخالفم","نه موافقم، نه مخالفم","تا حدودی موافقم","کاملاً موافقم"],itemResponses:answers.map((score,i)=>({item:i+1,text:ITEMS[i],score})),subscaleScores:subscales,compositeScores:[{name:COMPOSITES.conscientious.name,score:Number(conscientious.toFixed(2)),referenceMean:12.83,referenceSD:2.41},{name:COMPOSITES.selfEvaluative.name,score:Number(selfEvaluative.toFixed(2)),referenceMean:11.68,referenceSD:2.61},{name:COMPOSITES.total.name,score:Number(total.toFixed(2)),referenceMean:24.51,referenceSD:4.40}],normativeSample:"۳۶۶ دانشجوی کارشناسی؛ نه هنجار جمعیت ایران",task:"گزارش بازخورد فردمحور و مبتنی بر الگوی واقعی پاسخ‌ها بنویس؛ بدون تشخیص‌گذاری یا علت‌تراشی."};
 return{system,prompt};
}
export const perfectionism59Fa=Object.freeze({id:"perfectionism-59-fa",validate,buildPrompt});
