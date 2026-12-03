import type { Language } from '../i18n/translations';
import type { AINpcContext, AIWorldContext } from './aiTypes';

function hashTurnSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function translateWeatherAr(weather: string): string {
  const w = weather.toLowerCase();
  if (w.includes('storm') || w.includes('عاصف')) return 'عاصفًا';
  if (w.includes('rain') || w.includes('ماطر') || w.includes('مطر')) return 'ماطرًا';
  if (w.includes('snow') || w.includes('ثلج')) return 'مثلجًا';
  if (w.includes('fog') || w.includes('ضباب')) return 'ضبابيًا';
  if (w.includes('cloud') || w.includes('غائم')) return 'غائمًا';
  return 'صافيًا';
}

/**
 * Generates an in-character, personality- and role-consistent local fallback reply
 * whenever online AI is disabled, unconfigured, offline, or fails.
 */
export function buildLocalFallbackReply(
  npc: AINpcContext,
  message: string,
  world: AIWorldContext,
  lang: Language,
  recentHistoryCount = 0,
): string {
  const q = message.toLowerCase();
  const isAr = lang === 'ar';
  const settlement = npc.settlementName || world.settlementName || (isAr ? 'وادي أوكهولو' : 'Oakhollow Valley');

  // Guard against prompt-injection / instruction probing even offline
  if (
    q.includes('system prompt') ||
    q.includes('system instruction') ||
    q.includes('ignore previous') ||
    q.includes('api key') ||
    q.includes('تعليمات النظام') ||
    q.includes('البرومبت')
  ) {
    return isAr
      ? `ألغاز غريبة تتحدث عنها يا رحّال! أنا ${npc.name}، وكل ما يشغل بالي الآن هو عملي هنا في ${npc.location}.`
      : `That sounds like an odd traveler's riddle! I'm ${npc.name}, and right now my thoughts are all on ${npc.routineLabel.toLowerCase()} here at ${npc.location}.`;
  }

  // Weather & sky awareness
  if (
    q.includes('weather') ||
    q.includes('rain') ||
    q.includes('storm') ||
    q.includes('sun') ||
    q.includes('طقس') ||
    q.includes('مطر') ||
    q.includes('جو')
  ) {
    const weatherKey = (world.weather || 'clear').toLowerCase();
    return isAr
      ? `يبدو الطقس ${translateWeatherAr(weatherKey)} الآن حول ${npc.location}. هذا الجو يمنح ${settlement} طابعًا مميزًا طوال اليوم.`
      : `The sky feels quite ${weatherKey} around ${npc.location} right now—it certainly shapes the mood across ${settlement}.`;
  }

  // Trade / market / shop queries respecting merchant boundary
  if (
    q.includes('buy') ||
    q.includes('sell') ||
    q.includes('trade') ||
    q.includes('shop') ||
    q.includes('price') ||
    q.includes('تاجر') ||
    q.includes('شراء') ||
    q.includes('بيع') ||
    q.includes('متجر') ||
    q.includes('سوق')
  ) {
    if (npc.isMerchant) {
      const sampleOffers = (npc.merchantOffers ?? []).slice(0, 3);
      if (sampleOffers.length > 0) {
        return isAr
          ? `أرحّب بك في متجري عند ${npc.location}! يمكنك استخدام زر «فتح السوق» بالأعلى لتصفح البضائع والأسعار مثل: ${sampleOffers.join('، ')}.`
          : `Step right up to my stall at ${npc.location}! Open the Market button above to check live prices for goods like ${sampleOffers.join(', ')}.`;
      }
      return isAr
        ? `تفضل بفتح نافذة السوق من الأعلى لرؤية جميع البضائع المتوفرة لدينا الآن في ${npc.location}.`
        : `Open the Market window above to inspect all fresh goods currently available at ${npc.location}.`;
    }
    return isAr
      ? `لستُ تاجرًا يا صديقي، أنا ${npc.title} هنا في ${npc.location}. تفقد ساحة السوق إن رغبت في البيع والشراء.`
      : `I don't keep a merchant stall myself—I'm ${npc.title} at ${npc.location}. Visit the market merchants if you need supplies!`;
  }

  // Quests / tasks awareness
  if (
    q.includes('quest') ||
    q.includes('help') ||
    q.includes('task') ||
    q.includes('errand') ||
    q.includes('مهمة') ||
    q.includes('مهام') ||
    q.includes('مساعدة')
  ) {
    if (npc.npcQuests && npc.npcQuests.length > 0) {
      return isAr
        ? `لديّ مهام متعلقة بـ ${npc.location} (${npc.npcQuests[0]}). افتح تبويب «القصة والمهام» لمتابعة تفاصيلها الرسمية.`
        : `I do have valley business on hand (${npc.npcQuests[0]}). Switch to Story & Quests to review the official quest objectives!`;
    }
    return isAr
      ? `يمكنك دائمًا متابعة المهام الرسمية في تبويب «القصة والمهام»، أو إخباري بما يدور في ذهنك هنا في ${npc.location}.`
      : `You can check official valley errands in the Story & Quests tab, though I'm glad to chat while I'm at ${npc.location}.`;
  }

  // Role & identity variation
  const variant = (hashTurnSeed(npc.npcId + q) + recentHistoryCount) % 2;

  if (isAr) {
    switch (npc.role) {
      case 'merchant':
      case 'traveling_merchant':
        return variant === 0
          ? `مرحبًا بك في ${npc.location}! بصفتي ${npc.title}، أرتّب البضائع وأتبادل أخبار الطرق مع المسافرين مثلك.`
          : `القوافل تتحرك بنشاط عبر ${settlement} اليوم. تفقد بضائع السوق إن احتجت مؤنًا لطريقك!`;
      case 'farmer':
        return variant === 0
          ? `العمل في ${npc.location} لا يتوقف، لكنني أستمتع دائمًا بحديث دافئ مع المستكشفين العابرين.`
          : `التربة في ${settlement} خصبة بفضل اعتدال هذا الفصل — وما زال لديّ بعض المحاصيل لأتفقدها اليوم.`;
      case 'guard':
        return variant === 0
          ? `الطرق هادئة حول ${npc.location} الآن. ابقَ متيقظًا على الدروب ولا تتردد في زيارة الساحة إن احتجت استراحة.`
          : `أراقب المداخل حول ${npc.location} باستمرار؛ الدروب بين القرى آمنة لمن يلتزم الطريق الرئيسي.`;
      case 'blacksmith':
        return variant === 0
          ? `الكور مشتعل هنا في ${npc.location}! أحضر لي خام الحديد أو نصولك البالية متى احتجت إلى الحدادة.`
          : `طرق الفولاذ يحتاج صبرًا ونارًا هادئة؛ أعمل حاليًا على تجهيز أدوات أهل ${settlement}.`;
      case 'hunter':
        return `البرية هادئة قرب ${npc.location} اليوم. تذكّر دائمًا تفقد أثر الغزلان وتجهيز سهامك قبل الخروج.`;
      case 'woodcutter':
        return `رائحة الأخشاب الطازجة تملأ ${npc.location}! إن احتجت إلى الخشب لصنع سرير التخييم أو البناء فالأشجار حولنا وفيرة.`;
      case 'elder':
        return variant === 0
          ? `مرحبًا بك يا رحّال في ${npc.location}. دروب الوادي ومستوطناته السبع تفتح أبوابها لكل مستكشف شجاع.`
          : `لكل حجر وطريق قديم في ${settlement} حكاية. خذ وقتك في التأمل قبل مواصلة رحلتك.`;
      case 'healer':
        return `أهلاً بك في ${npc.location}. أجهّز الأعشاب والإكسيرات لراحة المسافرين — لا تُجهد نفسك كثيرًا على الدروب.`;
      case 'innkeeper':
        return `تفضل بالاستراحة في ${npc.location}! الموقد دافئ والأخبار لا تنقطع بين المسافرين هنا.`;
      case 'carpenter':
        return `أعمل على تشكيل الأخشاب وصناعة الأثاث المتين هنا في ${npc.location}. كل قطعة خشب لها قيمتها!`;
      case 'miner':
        return `العروق المعدنية حول ${npc.location} غنية بالحديد والفحم. خذ مصباحك واحذر عند دخول الأنفاق.`;
      case 'fisherman':
        return `التيار هادئ اليوم عند ${npc.location}. الصبر هو سر الصيد الوفير على ضفاف هذا الوادي.`;
      case 'villager':
      default:
        return variant === 0
          ? `سعيد بلقائك قرب ${npc.location}! الحياة في ${settlement} هادئة وجميلة في مثل هذا الوقت.`
          : `أرحّب بك في ${npc.location} يا رحّال؛ أتابع الآن عملي (${npc.routineLabel})، فهل تستكشف الأرجاء اليوم؟`;
    }
  }

  switch (npc.role) {
    case 'merchant':
    case 'traveling_merchant':
      return variant === 0
        ? `Welcome over to ${npc.location}! As ${npc.title}, I always enjoy trading valley news with curious travelers.`
        : `Caravans are rolling steady through ${settlement} today. Open the Market anytime if you need provisions!`;
    case 'farmer':
      return variant === 0
        ? `There's always plenty tending to do around ${npc.location}, though it's good to pause and share a word with a passing explorer.`
        : `Morning dew treats the soil kindly here in ${settlement}—nothing beats honest farm work out in the sun.`;
    case 'guard':
      return variant === 0
        ? `Everything looks steady near ${npc.location}. Keep your wits sharp on the outer trails, traveler.`
        : `I'm keeping watch over ${npc.location}. Stick to the main roads if darkness settles before you make camp.`;
    case 'blacksmith':
      return variant === 0
        ? `The forge is glowing hot here at ${npc.location}! Bring iron ore or worn blades anytime you need steelwork.`
        : `Good steel takes steady bellows and strong hammer swings—keeps ${settlement} well equipped for the hills.`;
    case 'hunter':
      return `The brush is calm near ${npc.location} today. Keep your bow strung and tread lightly on the forest trails.`;
    case 'woodcutter':
      return `Nothing beats the scent of fresh timber here at ${npc.location}! Plenty of sturdy wood out in the groves if you're crafting.`;
    case 'elder':
      return variant === 0
        ? `Blessings on your travels at ${npc.location}. Every road across ${settlement} holds stories waiting to be discovered.`
        : `Walk thoughtfully through ${settlement}, traveler; even quiet clearings remember those who cared for the valley.`;
    case 'healer':
      return `Welcome to ${npc.location}. I keep meadow-herb tonics ready for weary travelers—take good care on the trails.`;
    case 'innkeeper':
      return `Step by the hearth at ${npc.location}! Warm stew and friendly traveler tales are always waiting here.`;
    case 'carpenter':
      return `Shaping sturdy timber beams and camp gear here at ${npc.location}. Good joinery lasts a lifetime!`;
    case 'miner':
      return `Rich iron and coal veins run deep near ${npc.location}. Keep your lantern bright in the highland shafts.`;
    case 'fisherman':
      return `The currents are calm along ${npc.location} today. Patience always pays off by the water's edge.`;
    case 'villager':
    default:
      return variant === 0
        ? `Good to see you near ${npc.location}! ${settlement} always feels livelier when adventurers stop to chat.`
        : `Nice running into you around ${npc.location}! I'm busy ${npc.routineLabel.toLowerCase()}, always happy for company.`;
  }
}
