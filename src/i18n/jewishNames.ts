import { HebrewDateFormatter } from 'kosher-zmanim';
import type { Lang } from './index';

/**
 * Names of the Hebrew months, parshiyot and holidays in English, French and
 * Spanish, spelled the way the Orthodox community writes them in each language
 * rather than by one transliteration scheme:
 *
 *   fr  the Consistoire de Paris' annual calendar (Louah): Roch-Hachana,
 *       Pessa'h, Chabbat, Hanouka, Hechvan, Tamouz, Berèchit, Noa'h,
 *       Lekh-Lekha, Hayè-Sarah, Michpatim…
 *   es  Aish Latino (Aish HaTorah in Spanish): Rosh Hashaná, Pésaj, Janucá,
 *       Sucot, Jeshván, Iom Kipur, and its list of all the parashiot (Noaj,
 *       Lej Lejá, Vaierá, Jaiei Sara, Trumá, Behaalotjá…)
 *   en  the forms Chabad.org and the OU use: Bereshit, Noach, Lech Lecha,
 *       Chayei Sara, Chanukah, Sukkot, Shavuot, Tevet…
 *
 * The library's own English is Ashkenazi ("Succos", "Toldos", "Teves"), which
 * a Sephardi community would not recognise as its own, so every language is
 * given its own list here and the library only does the calendar maths.
 */

// Index = month number − 1 as kosher-zmanim numbers them (Nissan … Elul,
// Tishrei … Shevat, Adar, then Adar II and Adar I at the end of the list).
const MONTHS: Record<Exclude<Lang, 'he'>, string[]> = {
  en: ['Nissan', 'Iyar', 'Sivan', 'Tammuz', 'Av', 'Elul', 'Tishrei', 'Cheshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar', 'Adar II', 'Adar I'],
  fr: ['Nissan', 'Iyar', 'Sivan', 'Tamouz', 'Av', 'Eloul', 'Tichri', 'Hechvan', 'Kislev', 'Tevet', 'Chevat', 'Adar', 'Adar II', 'Adar I'],
  es: ['Nisán', 'Iyar', 'Siván', 'Tamuz', 'Av', 'Elul', 'Tishrei', 'Jeshván', 'Kislev', 'Tevet', 'Shvat', 'Adar', 'Adar II', 'Adar I'],
};

// Same order as the library's holiday list (kosher-zmanim getTransliteratedHolidayList).
const HOLIDAYS: Record<Exclude<Lang, 'he'>, string[]> = {
  en: [
    'Erev Pesach', 'Pesach', 'Chol Hamoed Pesach', 'Pesach Sheni', 'Erev Shavuot', 'Shavuot',
    '17th of Tammuz', "Tisha B'Av", "Tu B'Av", 'Erev Rosh Hashanah', 'Rosh Hashanah', 'Fast of Gedaliah',
    'Erev Yom Kippur', 'Yom Kippur', 'Erev Sukkot', 'Sukkot', 'Chol Hamoed Sukkot', 'Hoshana Rabbah',
    'Shemini Atzeret', 'Simchat Torah', 'Erev Chanukah', 'Chanukah', '10th of Tevet', "Tu B'Shevat",
    'Fast of Esther', 'Purim', 'Shushan Purim', 'Purim Katan', 'Rosh Chodesh', 'Yom HaShoah',
    'Yom HaZikaron', "Yom HaAtzma'ut", 'Yom Yerushalayim', "Lag BaOmer", 'Shushan Purim Katan', 'Isru Chag',
  ],
  fr: [
    "Veille de Pessa'h", "Pessa'h", "Hol-Hamoed Pessa'h", "Pessa'h Chéni", "Veille de Chavou'ot", "Chavou'ot",
    'Jeûne du 17 Tamouz', "Jeûne du 9 Av", 'Tou Beav', 'Veille de Roch-Hachana', 'Roch-Hachana', 'Jeûne de Guedalia',
    'Veille de Yom Kippour', 'Yom Kippour', 'Veille de Soukot', 'Soukot', 'Hol-Hamoed Soukot', 'Hochaana Rabba',
    'Chemini Atséret', 'Simhat Torah', 'Veille de Hanouka', 'Hanouka', 'Jeûne du 10 Tevet', 'Tou Bichvat',
    "Jeûne d'Esther", 'Pourim', 'Pourim Chouchan', 'Pourim Katan', 'Roch-Hodech', 'Yom HaChoah',
    'Yom Hazikaron', "Yom Ha'atsmaout", 'Yom Yérouchalaïm', "Lag Ba'omer", 'Pourim Chouchan Katan', "Issrou 'Hag",
  ],
  es: [
    'Erev Pésaj', 'Pésaj', 'Jol HaMoed Pésaj', 'Pésaj Sheni', 'Erev Shavuot', 'Shavuot',
    'Ayuno del 17 de Tamuz', 'Tishá BeAv', 'Tu BeAv', 'Erev Rosh Hashaná', 'Rosh Hashaná', 'Ayuno de Guedalía',
    'Erev Iom Kipur', 'Iom Kipur', 'Erev Sucot', 'Sucot', 'Jol HaMoed Sucot', 'Hoshaná Rabá',
    'Shemini Atzeret', 'Simjat Torá', 'Erev Janucá', 'Janucá', 'Ayuno del 10 de Tevet', 'Tu Bishvat',
    'Ayuno de Ester', 'Purim', 'Shushán Purim', 'Purim Katán', 'Rosh Jodesh', 'Iom HaShoá',
    'Iom HaZikarón', 'Iom HaAtzmaut', 'Iom Ierushaláim', 'Lag BaOmer', 'Shushán Purim Katán', 'Isru Jag',
  ],
};

// Index = kosher-zmanim's Parsha enum: 1–54 the weekly portions, 55–61 the
// combined ones, 62–70 the special Shabbatot.
const PARSHIOT: Record<Exclude<Lang, 'he'>, string[]> = {
  en: [
    '', 'Bereshit', 'Noach', 'Lech Lecha', 'Vayera', 'Chayei Sara', 'Toldot', 'Vayetzei', 'Vayishlach', 'Vayeshev',
    'Miketz', 'Vayigash', 'Vayechi', 'Shemot', 'Vaera', 'Bo', 'Beshalach', 'Yitro', 'Mishpatim', 'Terumah',
    'Tetzaveh', 'Ki Tisa', 'Vayakhel', 'Pekudei', 'Vayikra', 'Tzav', 'Shmini', 'Tazria', 'Metzora', 'Achrei Mot',
    'Kedoshim', 'Emor', 'Behar', 'Bechukotai', 'Bamidbar', 'Nasso', "Beha'alotcha", "Sh'lach", 'Korach', 'Chukat',
    'Balak', 'Pinchas', 'Matot', 'Masei', 'Devarim', 'Vaetchanan', 'Eikev', "Re'eh", 'Shoftim', 'Ki Teitzei',
    'Ki Tavo', 'Nitzavim', 'Vayeilech', "Ha'Azinu", "V'Zot HaBerachah",
    'Vayakhel-Pekudei', 'Tazria-Metzora', 'Achrei Mot-Kedoshim', 'Behar-Bechukotai', 'Chukat-Balak', 'Matot-Masei', 'Nitzavim-Vayeilech',
    'Shabbat Shekalim', 'Shabbat Zachor', 'Shabbat Parah', 'Shabbat HaChodesh', 'Shabbat Shuva', 'Shabbat Shirah', 'Shabbat HaGadol', 'Shabbat Chazon', 'Shabbat Nachamu',
  ],
  fr: [
    '', 'Berèchit', "Noa'h", 'Lekh-Lekha', 'Vayèra', 'Hayè-Sarah', 'Toledot', 'Vayètsé', "Vayichla'h", 'Vayèchev',
    'Mikets', 'Vayigache', "Vayé'hi", 'Chemot', 'Vaèra', 'Bo', "Bechala'h", 'Yitro', 'Michpatim', 'Terouma',
    'Tetsavè', 'Ki-Tissa', 'Vayakhel', 'Pekoudé', 'Vayikra', 'Tsav', 'Chemini', 'Tazria', 'Metsora', "A'harè-Mot",
    'Kedochim', 'Emor', 'Behar', "Be'houkotaï", 'Bemidbar', 'Nasso', 'Behaalotkha', "Chela'h-Lekha", "Kora'h", "'Houkat",
    'Balak', "Pin'has", 'Matot', "Mass'è", 'Devarim', "Vaèt'hanan", 'Ekev', 'Reé', 'Choftim', 'Ki-Tétsè',
    'Ki-Tavo', 'Nitsavim', 'Vayèlekh', 'Haazinou', "Vézot Haberakha",
    'Vayakhel-Pekoudé', 'Tazria-Metsora', "A'harè-Mot-Kedochim", "Behar-Be'houkotaï", "'Houkat-Balak", "Matot-Mass'è", 'Nitsavim-Vayèlekh',
    'Chabbat Chekalim', 'Chabbat Zakhor', 'Chabbat Para', "Chabbat Ha'Hodech", 'Chabbat Chouva', 'Chabbat Chira', 'Chabbat Hagadol', "Chabbat 'Hazon", "Chabbat Na'hamou",
  ],
  es: [
    '', 'Bereshit', 'Noaj', 'Lej Lejá', 'Vaierá', 'Jaiei Sara', 'Toldot', 'Vaietzé', 'Vaishlaj', 'Vaieshev',
    'Miketz', 'Vaigash', 'Vaiejí', 'Shemot', 'Vaerá', 'Bo', 'Beshalaj', 'Itró', 'Mishpatim', 'Trumá',
    'Tetzavé', 'Ki Tisá', 'Vaiakel', 'Pekudei', 'Vaikrá', 'Tzav', 'Shminí', 'Tazriá', 'Metzorá', 'Ajarei Mot',
    'Kedoshim', 'Emor', 'Behar', 'Bejukotai', 'Bamidbar', 'Nasó', 'Behaalotjá', 'Shlaj', 'Koraj', 'Jukat',
    'Balak', 'Pinjas', 'Matot', 'Masei', 'Devarim', 'Vaetjanán', 'Ekev', 'Ree', 'Shoftim', 'Ki Tetzé',
    'Ki Tavó', 'Nitzavim', 'Vaiélej', 'Haazinu', 'Vezot Habrajá',
    'Vaiakel-Pekudei', 'Tazriá-Metzorá', 'Ajarei Mot-Kedoshim', 'Behar-Bejukotai', 'Jukat-Balak', 'Matot-Masei', 'Nitzavim-Vaiélej',
    'Shabat Shekalim', 'Shabat Zajor', 'Shabat Pará', 'Shabat HaJodesh', 'Shabat Shuvá', 'Shabat Shirá', 'Shabat HaGadol', 'Shabat Jazón', 'Shabat Najamu',
  ],
};

function build(lang: Exclude<Lang, 'he'>): HebrewDateFormatter {
  const f = new HebrewDateFormatter();
  f.setHebrewFormat(false);
  f.setTransliteratedMonthList(MONTHS[lang]);
  f.setTransliteratedHolidayList(HOLIDAYS[lang]);
  // The library keeps its parsha names in a record keyed by the Parsha enum.
  f.setTransliteratedParshiosList(
    Object.fromEntries(PARSHIOT[lang].map((n, i) => [i, n])) as unknown as ReturnType<HebrewDateFormatter['getTransliteratedParshiosList']>,
  );
  return f;
}

const hebrew = new HebrewDateFormatter();
hebrew.setHebrewFormat(true);

const cache: Partial<Record<Lang, HebrewDateFormatter>> = { he: hebrew };

/** The calendar formatter that speaks the given language. */
export function formatterFor(lang: Lang): HebrewDateFormatter {
  return (cache[lang] ??= lang === 'he' ? hebrew : build(lang));
}
