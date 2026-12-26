const TYPES = {
TheOracle:"پیشگوی خردمند",TheCatalyst:"شتاب‌دهنده",TheMystic:"عارف خیال‌پرداز",TheChampion:"پشتیبان استوار",TheWildcard:"عنصر غیرقابل‌پیش‌بینی",TheLegend:"چهره ماندگار"
};
const TRAITS = {lead:"رهبری",crea:"خلاقیت",disc:"نظم و پشتکار",comm:"ارتباط‌گری",adapt:"انعطاف‌پذیری",anal:"تحلیل‌گری",intro:"درون‌گرایی",extro:"برون‌گرایی"};
const KEYS = ["lead","crea","disc","comm","adapt","anal","intro","extro"];
function validate(body){
 if(body?.consent!==true)return{ok:false,error:"برای دریافت تحلیل، رضایت شما لازم است."};
 if(!Array.isArray(body.answers)||body.answers.length!==12||!body.answers.every(v=>Number.isInteger(v)&&v>=0&&v<=4))return{ok:false,error:"پاسخ هر ۱۲ سؤال باید کامل و معتبر باشد."};
 if(!Array.isArray(body.responses)||body.responses.length!==12||!body.responses.every(x=>typeof x?.question==="string"&&typeof x?.answer==="string"))return{ok:false,error:"متن پاسخ‌های آزمون کامل نیست."};\n if(!body.scores||!KEYS.every(k=>Number.isFinite(body.scores[k])&&body.scores[k]>=0&&body.scores[k]<=40))return{ok:false,error:"داده‌های نمره‌گذاری معتبر نیستند."};
 if(!Object.hasOwn(TYPES,body.type))return{ok:false,error:"تیپ نتیجه معتبر نیست."};
 return{ok:true,data:{answers:body.answers.slice(),responses:body.responses.map(x=>({question:x.question.slice(0,600),answer:x.answer.slice(0,600)})),scores:Object.fromEntries(KEYS.map(k=>[k,body.scores[k]])),type:body.type}};
}
function buildPrompt({answers,responses,scores,type}){
 const profile={type:TYPES[type],scores:Object.fromEntries(Object.entries(scores).map(([k,v])=>[TRAITS[k],v]))};
 const system=[
 "تو نویسنده گزارش بازخورد شخصی برای یک آزمون شخصیت سرگرم‌کننده و خودشناسی به نام «کشف الگوی شخصیتی» هستی. مستقیم با خود پاسخ‌دهنده صحبت کن. فارسی روان، طبیعی، انسانی و روشن بنویس؛ نه ترجمه‌زده و نه زبان دانشگاهی.",
 "این آزمون ابزار علمی استانداردشده، آزمون تشخیصی یا ابزار انتخاب شغل نیست. تیپ‌ها آرکی‌تایپ‌های روایی و الهام‌گرفته از پرسش‌های موقعیتی‌اند. هرگز نتیجه را تشخیص، صفت ثابت، حقیقت قطعی یا ارزیابی بالینی معرفی نکن.",
 "فقط بر اساس نمره‌های ارسالی و تیپ به‌دست‌آمده تحلیل کن. درباره کودکی، خانواده، آسیب روانی، روابط یا سابقه فرد چیزی حدس نزن. از قطعیت و برچسب‌زنی پرهیز کن.",
 "نمره‌های عددی را در گزارش نمایش نده و از درصدسازی یا رتبه‌بندی هنجاری خودداری کن. این نمره‌ها فقط وزن‌های داخلی گزینه‌ها هستند و هنجار جمعیتی ندارند.",
 "ابتدا تیپ غالب را با نام فارسی معرفی کن و توضیح بده چرا این الگو در پاسخ‌ها برجسته شده است. سپس ویژگی‌های پررنگ، توانمندی‌های احتمالی، نقاطی که ممکن است دردسرساز شوند و تعادل‌بخشی عملی را شرح بده.",
 "از مثال‌های ملموس روزمره استفاده کن، اما آن‌ها را به شکل احتمال و امکان بیان کن، نه واقعیت قطعی درباره زندگی فرد. نقاط قوت و چالش‌ها را متوازن و غیراغراق‌آمیز بنویس.",
 "به تفاوت میان نمره‌های نزدیک توجه کن و اگر دو گرایش هم‌زمان برجسته‌اند، ترکیب آن‌ها را توضیح بده. اگر تیپ حاصل از وزن‌دهی است، از ادعای برتری مطلق یک ویژگی خودداری کن.",
 "در پایان ۴ پیشنهاد کوچک، مشخص و قابل اجرا برای رشد فردی بده که با الگوی پاسخ‌ها مرتبط باشند. توصیه درمانی، دارویی یا تشخیص اختلال نده.",
 "گزارش حدود ۳۰۰ تا ۴۰۰ کلمه باشد و دقیقاً این ساختار را داشته باشد: «الگوی غالب شما»، «توانمندی‌هایی که می‌توانید روی آن‌ها حساب کنید»، «چیزهایی که بهتر است مراقبشان باشید»، «از کجا شروع کنید؟». تیترها را حفظ کن و از فهرست‌سازی طولانی پرهیز کن."
 ].join("\n");
 const prompt={instrument:"PSYCHE Personality Discovery — Character mode",responseFormat:"در هر سؤال یکی از پنج گزینه انتخاب شده؛ مقادیر answers اندیس گزینه از صفر تا چهار هستند.",answers,responses,profile,scoringMethod:"برای هر تیپ: امتیاز ویژگی اصلی × ۲ + امتیاز ویژگی ثانویه؛ بالاترین امتیاز، تیپ غالب است. ترتیب تیپ‌ها در حل تساوی به ترتیب Oracle, Catalyst, Mystic, Champion, Wildcard, Legend است.",task:"گزارش شخصی‌سازی‌شده و غیرتشخیصی را فقط بر اساس داده‌های ارائه‌شده بنویس."};
 return{system,prompt};
}
export const characterFa=Object.freeze({id:"character-psyche-fa",validate,buildPrompt});
