export interface NailStyle { id: string; rank: number; name: string; en: string; kind: string; tier: '雅'|'珍'|'绝'|'华' }
export interface NailLook { mode: 'same'|'alt'; styles: string[]; perFinger: number[]; shape: 'round'|'squoval'|'almond'|'ballerina'|'stiletto'; length: 's'|'m'|'l'; skin: number }
const rows = [
 ['rug','波斯地毯','Persian rug nails','手绘','华'],
 ['leopard','豹纹黑手党太太','Mob wife leopard nails','手绘','雅'],
 ['animal','动物纹混搭','Mixed animal print nails','手绘','雅'],
 ['jewelbox','古董珠宝盒','Antique jewelry box nails','混合','绝'],
 ['baroque','巴洛克金框','Baroque nails','混合','华'],
 ['nouveau','新艺术运动','Art Nouveau nails','手绘','华'],
 ['paisley','佩斯利花纹','Paisley nails','手绘','绝'],
 ['gothic','哥特十字链条','Gothic cross chain nails','堆叠','珍'],
 ['sweater','毛衣针织','Sweater knit nails','堆叠','雅'],
 ['celestial','日月星空','Celestial sun & moon nails','手绘','珍'],
 ['tortoise','玳瑁金箔','Tortoiseshell gold foil nails','混合','雅'],
 ['cameo','维多利亚浮雕','Victorian cameo nails','混合','绝'],
 ['stained','彩色玻璃窗','Stained glass nails','手绘','珍'],
 ['vintagexmas','复古圣诞卡','Vintage Christmas card nails','手绘','绝'],
 ['evileye','邪眼护身符','Evil eye talisman nails','手绘','雅'],
 ['masters','名画微缩','Art history nails','手绘','华'],
 ['botanical','复古植物图鉴','Vintage botanical nails','手绘','绝'],
 ['faberge','法贝热彩蛋','Fabergé egg nails','混合','绝'],
 ['folk','东欧民俗花','Folk floral nails','手绘','珍'],
 ['tarot','塔罗牌','Tarot card nails','手绘','华'],
] as const;
export const NAIL_STYLES: NailStyle[] = rows.map(([id,name,en,kind,tier],i)=>({id,rank:i+1,name,en,kind,tier}));
export const SKINS = ['#f3d6c2','#e2b598','#c58b68','#9a6347','#6e4330','#4a2c20'];
