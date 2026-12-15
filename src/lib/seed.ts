import type { Memory } from '../types';
import { seasonFromDate } from './garden';

export const DEMO_GARDEN_ID = 'demo-maple-creek-garden';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

function daysBefore(base: Date, days: number): string {
  return new Date(base.getTime() - days * MS_PER_DAY).toISOString();
}

function yearsBefore(base: Date, years: number): string {
  const d = new Date(base.getTime());
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString();
}

/** Pick a past date in the requested northern-hemisphere month/day at least minDaysAgo. */
function pastSeasonalDate(base: Date, monthZeroIndexed: number, day: number, minDaysAgo: number): string {
  let year = base.getUTCFullYear();
  let candidate = new Date(Date.UTC(year, monthZeroIndexed, day, 14, 0, 0));
  while ((base.getTime() - candidate.getTime()) / MS_PER_DAY < minDaysAgo) {
    year -= 1;
    candidate = new Date(Date.UTC(year, monthZeroIndexed, day, 14, 0, 0));
  }
  return candidate.toISOString();
}

/**
 * Procedural SVG illustrations for synthetic demo memories only.
 * No external URLs, no real people, no real family media.
 */
const SVG_FIRST_SNOW = encodeSvgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#8ca4bc"/>
        <stop offset="100%" stop-color="#dce6ef"/>
      </linearGradient>
    </defs>
    <rect width="640" height="420" fill="url(#sky)"/>
    <path d="M0 280 Q180 240 360 275 T640 260 L640 420 L0 420 Z" fill="#eef3f7"/>
    <path d="M90 270 L145 140 L200 270 Z" fill="#4f6d63"/>
    <path d="M470 268 L535 125 L600 268 Z" fill="#415b54"/>
    <circle cx="320" cy="296" r="46" fill="#ffffff" stroke="#cfdce6" stroke-width="3"/>
    <circle cx="320" cy="236" r="30" fill="#ffffff" stroke="#cfdce6" stroke-width="3"/>
    <rect x="298" y="258" width="44" height="10" rx="5" fill="#c95d4c"/>
    <circle cx="408" cy="252" r="18" fill="#f3c16c" opacity="0.9"/>
    <circle cx="408" cy="252" r="34" fill="#f3c16c" opacity="0.22"/>
    <g fill="#ffffff" opacity="0.85">
      <circle cx="110" cy="80" r="3"/><circle cx="240" cy="110" r="4"/>
      <circle cx="380" cy="70" r="3"/><circle cx="510" cy="95" r="4"/>
      <circle cx="290" cy="150" r="2.5"/><circle cx="445" cy="160" r="3"/>
    </g>
  </svg>
`);

const SVG_APRICOT_BLOSSOM = encodeSvgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
    <defs>
      <linearGradient id="springSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#c9e2ec"/>
        <stop offset="100%" stop-color="#f7efe3"/>
      </linearGradient>
    </defs>
    <rect width="640" height="420" fill="url(#springSky)"/>
    <path d="M0 320 Q220 285 430 310 T640 295 L640 420 L0 420 Z" fill="#9fbe82"/>
    <path d="M40 350 C170 250 300 210 540 120" stroke="#6c5243" stroke-width="14" fill="none" stroke-linecap="round"/>
    <path d="M240 230 C285 180 325 140 370 110" stroke="#6c5243" stroke-width="8" fill="none" stroke-linecap="round"/>
    <g fill="#f1b5ad">
      <circle cx="215" cy="235" r="22"/><circle cx="265" cy="200" r="26"/>
      <circle cx="330" cy="165" r="28"/><circle cx="385" cy="120" r="22"/>
      <circle cx="450" cy="145" r="25"/><circle cx="515" cy="122" r="20"/>
    </g>
    <g fill="#fbe7c4">
      <circle cx="215" cy="235" r="6"/><circle cx="265" cy="200" r="7"/>
      <circle cx="330" cy="165" r="7"/><circle cx="450" cy="145" r="6"/>
    </g>
  </svg>
`);

const SVG_OSMANTHUS_LANTERN = encodeSvgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
    <defs>
      <linearGradient id="autumnSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3c4c63"/>
        <stop offset="100%" stop-color="#b87856"/>
      </linearGradient>
    </defs>
    <rect width="640" height="420" fill="url(#autumnSky)"/>
    <path d="M0 315 Q200 285 440 320 T640 300 L640 420 L0 420 Z" fill="#5e493b"/>
    <line x1="210" y1="0" x2="210" y2="120" stroke="#2c2420" stroke-width="3"/>
    <ellipse cx="210" cy="160" rx="44" ry="52" fill="#e59b49"/>
    <ellipse cx="210" cy="160" rx="22" ry="50" fill="#f6cb78" opacity="0.7"/>
    <line x1="420" y1="0" x2="420" y2="155" stroke="#2c2420" stroke-width="3"/>
    <ellipse cx="420" cy="195" rx="38" ry="44" fill="#d87344"/>
    <ellipse cx="420" cy="195" rx="18" ry="42" fill="#f3b66f" opacity="0.65"/>
    <g fill="#f5d17a" opacity="0.85">
      <circle cx="110" cy="250" r="4"/><circle cx="320" cy="240" r="5"/>
      <circle cx="515" cy="260" r="4"/><circle cx="290" cy="285" r="3.5"/>
    </g>
  </svg>
`);

const SVG_TWO_WHEELS = encodeSvgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
    <rect width="640" height="420" fill="#e9f0df"/>
    <path d="M0 290 Q240 245 420 275 T640 250 L640 420 L0 420 Z" fill="#89aa6d"/>
    <path d="M40 420 C190 340 310 315 580 285 L640 315 C420 355 290 380 210 420 Z" fill="#d6c6ad"/>
    <g stroke="#3e4b45" stroke-width="6" fill="none">
      <circle cx="255" cy="295" r="42"/>
      <circle cx="395" cy="285" r="42"/>
      <path d="M255 295 L312 248 L380 250 L395 285 M312 248 L322 290 L255 295"/>
      <path d="M372 232 L392 232"/>
      <path d="M298 242 L322 242"/>
    </g>
    <circle cx="520" cy="96" r="38" fill="#f4cf7a"/>
  </svg>
`);

/**
 * Fictional Maple Creek Demo Family memories anchored relative to `referenceDate`
 * so all 4 kinds, 4 zones, 4 planted seasons, all 5 growth stages (0..4), and an
 * active anniversary bloom are immediately visible on any date.
 */
export function createDemoSeedMemories(referenceDate: Date = new Date()): Memory[] {
  // Ensure an explicit winter date exists even if referenceDate is outside winter
  const anniversaryDate = yearsBefore(referenceDate, 3);
  const currentSeason = seasonFromDate(referenceDate, 'north');
  const springDate = pastSeasonalDate(referenceDate, 3, 18, 130); // Apr 18
  const summerDate = pastSeasonalDate(referenceDate, 6, 22, 130); // Jul 22
  const autumnDate = pastSeasonalDate(referenceDate, 9, 8, 130);  // Oct 8
  const winterOrFallbackDate =
    currentSeason === 'winter'
      ? pastSeasonalDate(referenceDate, 6, 4, 400) // evergreen summer pond memory
      : pastSeasonalDate(referenceDate, 0, 14, 400); // evergreen winter pond memory

  return [
    {
      id: 'demo-mem-first-snow',
      gardenId: DEMO_GARDEN_ID,
      kind: 'milestone',
      titleEn: 'Lantern Evening at Maple Creek',
      titleCn: '枫溪提灯夜',
      bodyEn:
        'Grandpa Jun hung a brass lantern by the porch while Maya counted drifting petals and frost along the hedge. Every year on this anniversary the grove tree glows first.',
      bodyCn:
        '俊爷爷在门廊旁挂起铜灯笼，小玛雅顺着树篱细数飘落的花影与微霜。每年这一天，林间这棵大树都会最先亮起暖光。',
      mediaKey: SVG_FIRST_SNOW,
      anchorId: 'grove-heart',
      plantSeed: 1215,
      plantedAt: anniversaryDate,
      authorLabel: 'Grandpa Jun (Demo)',
      waterings: [
        {
          id: 'w-snow-1',
          memoryId: 'demo-mem-first-snow',
          kind: 'note',
          body: 'Still keep that brass lantern by the mudroom door. · 那盏铜灯笼还放在门厅。',
          createdAt: yearsBefore(referenceDate, 2),
        },
        {
          id: 'w-snow-2',
          memoryId: 'demo-mem-first-snow',
          kind: 'note',
          body: 'Ginger cocoa tonight to celebrate the anniversary. · 今晚煮了姜味热可可纪念这一天。',
          createdAt: yearsBefore(referenceDate, 1),
        },
      ],
    },
    {
      id: 'demo-mem-two-wheels',
      gardenId: DEMO_GARDEN_ID,
      kind: 'milestone',
      titleEn: 'Two Wheels Down the Brick Path',
      titleCn: '第一次松手骑车',
      bodyEn:
        'Three wobbly starts and then a full turn past the maple hedge without a single hand on the saddle.',
      bodyCn:
        '晃晃悠悠起步三次，第四次一口气拐过了枫树篱，后座再也没人扶着。',
      mediaKey: SVG_TWO_WHEELS,
      anchorId: 'grove-west',
      plantSeed: 4120,
      plantedAt: pastSeasonalDate(referenceDate, 3, 12, 420), // Spring, Evergreen
      authorLabel: 'Maya & Dad (Demo)',
      waterings: [
        {
          id: 'w-bike-1',
          memoryId: 'demo-mem-two-wheels',
          kind: 'note',
          body: 'She rang the little brass bell all the way to the corner store. · 一路按着小铜铃骑到了街角小店。',
          createdAt: daysBefore(referenceDate, 200),
        },
      ],
    },
    {
      id: 'demo-mem-apricot',
      gardenId: DEMO_GARDEN_ID,
      kind: 'photo',
      titleEn: 'Apricot Blossoms by the Porch',
      titleCn: '门廊杏花开',
      bodyEn:
        'The branch finally leaned past the porch rail this spring; pink petals drifted straight into morning porridge.',
      bodyCn:
        '今年春天枝桠终于探过了门廊栏杆，粉白花瓣轻轻飘进了早饭的粥碗里。',
      mediaKey: SVG_APRICOT_BLOSSOM,
      bloomColor: '#e08a7e',
      anchorId: 'bed-sunlit',
      plantSeed: 4189,
      plantedAt: springDate, // Spring
      authorLabel: 'Aunt Lian (Demo)',
      waterings: [],
    },
    {
      id: 'demo-mem-cicadas',
      gardenId: DEMO_GARDEN_ID,
      kind: 'voice',
      titleEn: 'Cicadas After Summer Rain',
      titleCn: '夏雨后的蝉鸣',
      bodyEn:
        'Recorded on the back steps right after a July cloudburst while Grandma Mei hummed an old Suzhou folk tune.',
      bodyCn:
        '七月阵雨刚停时在后院台阶录下，梅奶奶轻哼着老家的江南小调。',
      transcriptZh:
        '“听，雨刚把青石板浇凉。等你长得比芦苇还高时，夏夜再放来听听。”',
      transcriptEn:
        '"Listen — the rain just cooled the flagstones. When you grow taller than the reeds, play this back on a hot evening."',
      isDemoVoice: true,
      anchorId: 'pond-reeds',
      plantSeed: 7221,
      plantedAt: summerDate, // Summer
      authorLabel: 'Grandma Mei (Demo)',
      waterings: [],
    },
    {
      id: 'demo-mem-osmanthus',
      gardenId: DEMO_GARDEN_ID,
      kind: 'photo',
      titleEn: 'Paper Lanterns & Osmanthus Tea',
      titleCn: '桂花茶与纸灯笼',
      bodyEn:
        'Hung two warm paper lanterns over the garden path and shared sweet osmanthus tea under a crisp October moon.',
      bodyCn:
        '在小径上方挂起两盏暖黄纸灯笼，十月的清凉月色下分喝一壶甜桂花茶。',
      mediaKey: SVG_OSMANTHUS_LANTERN,
      bloomColor: '#d99043',
      anchorId: 'path-bend',
      plantSeed: 1008,
      plantedAt: daysBefore(referenceDate, 55), // Always Stage 2 Blooming
      authorLabel: 'Maple Creek Family (Demo)',
      waterings: [],
    },
    {
      id: 'demo-mem-dumplings',
      gardenId: DEMO_GARDEN_ID,
      kind: 'note',
      titleEn: "Grandma Mei's Dumpling Folding Rule",
      titleCn: '梅奶奶的包饺子口诀',
      bodyEn:
        '"Thin rim, sturdy center, five little pleats facing north — then none of them open in the boiling pot."',
      bodyCn:
        '“边薄心厚，五个小褶朝北捏，下锅一个也不会破。”',
      anchorId: 'bed-herb',
      plantSeed: 1128,
      plantedAt: daysBefore(referenceDate, 14), // Always Stage 1 Seedling
      authorLabel: 'Grandma Mei (Demo)',
      waterings: [],
    },
    {
      id: 'demo-mem-stars',
      gardenId: DEMO_GARDEN_ID,
      kind: 'voice',
      titleEn: 'Bedtime Counting in Two Languages',
      titleCn: '睡前双语数星星',
      bodyEn:
        'Leo invented "seven-and-a-half stars" between English and Mandarin before nodding off by the window.',
      bodyCn:
        '利奥在窗边困得直点头，用中英文混着数出了“七颗半星星”。',
      transcript:
        '"One, two, 三, 四... seven and a half stars, goodnight garden." · “一、二、three、four……七颗半星星，晚安小花园。”',
      isDemoVoice: true,
      anchorId: 'path-lantern',
      plantSeed: 1211,
      plantedAt: daysBefore(referenceDate, 3), // Always Stage 0 Sprout
      authorLabel: 'Leo (Demo)',
      waterings: [],
    },
    {
      id: 'demo-mem-boats',
      gardenId: DEMO_GARDEN_ID,
      kind: 'note',
      titleEn: 'Origami Boats on the Pond',
      titleCn: '池塘里的纸船',
      bodyEn:
        'Folded four newsprint boats and raced them from the stepping stone to the lily cove before the breeze turned.',
      bodyCn:
        '用旧报纸折了四只小船，趁着风还没转向，从汀步石一路赛到了静莲小湾。',
      anchorId: 'pond-stone',
      plantSeed: 7045,
      plantedAt: autumnDate, // Autumn (Stage 3 Mature or Evergreen depending on date; ensure Mature is covered!)
      authorLabel: 'Leo & Maya (Demo)',
      waterings: [
        {
          id: 'w-boats-1',
          memoryId: 'demo-mem-boats',
          kind: 'note',
          body: 'Boat #3 reached the reeds first! · 三号小船最先漂到芦苇边！',
          createdAt: daysBefore(referenceDate, 20),
        },
      ],
    },
    {
      id: 'demo-mem-pond-frost',
      gardenId: DEMO_GARDEN_ID,
      kind: 'note',
      titleEn: 'Quiet Winter Tea by the Cove',
      titleCn: '冬日池畔清茶',
      bodyEn:
        'Steam curled off two porcelain cups while thin ice traced silver rings around the stepping stones.',
      bodyCn:
        '两只青瓷杯冒着热气，薄冰在汀步石边勾出细细的银环。',
      anchorId: 'pond-cove',
      plantSeed: 1140,
      plantedAt: winterOrFallbackDate, // Guarantees winter + evergreen regardless of current month
      authorLabel: 'Grandpa Jun (Demo)',
      waterings: [],
    },
  ];
}
