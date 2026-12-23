export type GemachCategory =
  | 'clothing' | 'baby' | 'medical' | 'food' | 'books'
  | 'wedding' | 'household' | 'tools' | 'other';

export interface Gemach {
  id: string;
  cityId: string;
  /** Which of the tenant's areas this gemach is in — see Synagogue.areaId. */
  areaId?: string;
  name: string;
  category: GemachCategory;
  description?: string;
  neighborhood?: string;
  contactName?: string;
  phone?: string;
  hours?: string;
  isActive: boolean;
  createdAt: any;
  createdBy?: string; // the original submitter — can edit/delete their own gemach
}

export interface PendingGemach {
  id: string;
  cityId: string;
  name: string;
  category: GemachCategory;
  description?: string;
  neighborhood?: string;
  contactName: string;
  phone: string;
  hours?: string;
  submittedBy?: string;
  submittedByName?: string;
  submittedAt: any;
  status: 'pending' | 'approved' | 'rejected';
}

/**
 * A non-Jew who has agreed to be called on Shabbat where halacha allows it.
 * Residents suggest one; it is public only once a content manager approves.
 */
export interface ShabbatGoy {
  id: string;
  cityId: string;
  name: string;
  phone: string;
  /** Where in the city they are, as free text. */
  area?: string;
  /** Languages, when they can be reached, anything else worth knowing. */
  notes?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: any;
  createdBy: string;
  createdByName?: string;
}

// The roles an account can hold are declared in src/utils/roleCatalogue.json
// and the union is generated from it — see scripts/sync-catalogue.mjs. That
// same file is published to Firestore, which is where the admin console reads
// its role list from, so the two cannot drift apart the way they did before.
import type { UserRole } from '../utils/roleKeys';
export type { UserRole };

export type Gender = 'male' | 'female' | 'any';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  cityId: string;
  // The city this account actually administers (for manager roles) — separate from
  // cityId, which is just a personal "what city am I browsing" preference that anyone
  // (including managers) can freely switch without affecting their admin scope.
  homeCityId?: string;
  // Which of the tenant's Areas this resident lives in — e.g. which of עמק
  // הירדן's 22 settlements. Unrelated to homeCityId's admin-jurisdiction
  // meaning: this is a plain personal fact with no privilege attached, so it
  // carries no city_admin-style write restriction. Unset for every account
  // today (there is no picker yet for anyone but a regional-council resident
  // to need one) and for a plain single-area city it never will be — the
  // area-aware code that reads it falls back to the tenant's one isDefault
  // area, which is exactly the coordinates cityId already pointed at.
  homeAreaId?: string;
  /**
   * Cities the user starred in the city picker; the picker lists them first so
   * someone who works in one city and lives in another never scrolls or types.
   * A personal shortcut with no privilege attached, freely self-editable.
   */
  favoriteCityIds?: string[];
  /** What the resident chose to see; missing keys take the defaults. */
  preferences?: Partial<Preferences>;
  /**
   * Asked once at sign-up so content and, later, notifications can be tailored
   * (a men's-mikveh closing is noise to a woman; a challah-baking evening is
   * noise to a man). 'any' is an answer in its own right — "don't tailor for
   * me" — and an absent field means the account predates the question. Both
   * mean the same to every reader: no gender targeting. A plain personal fact,
   * freely self-editable (the users rule only blocks the privileged fields).
   */
  gender?: Gender;
  /** Which drawing they picked, a key from utils/avatars; unset = the first for their gender. */
  avatar?: string;
  role: UserRole;
  roles?: UserRole[];
  managedSynagogueIds?: string[];
  managedRestaurantIds?: string[];
  // The per-object assignments for the tier-3 roles, one array each. All four
  // are admin-written — the users rules forbid self-edits and creates cannot
  // seed them — and membership is the grant: attendsMikveh() and
  // supervisesBusiness() in firestore.rules, as managesSynagogue's gabbai
  // branch. A mashgiach's businesses are a separate array from a shop owner's
  // because one account can be both, over different shops.
  managedMikvehIds?: string[];      // mikveh_attendant
  supervisedBusinessIds?: string[]; // mashgiach
  /** halacha_rabbi: which entry of City.halachaRabbis this account is. One
   *  entry in practice; an array so the users rule's delegates() fits it. */
  halachaRabbiIds?: string[];
  /** The rabbi of קהילה's national שו"ת team this account answers as (config/shut
   *  .kehilaRabbis). Set only by a super_admin. */
  kehilaRabbiId?: string;
  createdAt: Date;
  /** Stamped about once a day by touchLastActive(); the console counts MAU and retention from it. */
  lastActiveAt?: Date;
}

export interface NusachOption {
  key: string;
  label: string;
}

import type { CityModules } from '../utils/moduleTypes';
export type { CityModules };
import type { ZmanimSettings } from '../utils/zmanim';
import type { PlotShape } from '../utils/graveLocator';
import type { Liturgy } from '../utils/soulLetters';

export interface City {
  id: string;
  name: string;
  country: string;
  timezone: string;
  latitude: number;
  longitude: number;
  elevation?: number; // meters above sea level — used for daily mountain-angle terrain scan
  nusachOptions?: NusachOption[];
  neighborhoods?: string[];
  /**
   * Which parts of the app this city offers: 'live', 'soon' or 'off' per
   * module, with an absent key meaning live. Lets a city run without a gemach
   * registry, or hold kashrut back until its certificates are verified, without
   * a release. See utils/modules.ts.
   */
  modules?: CityModules;
  /** Extra rights this city gives its roles, set in the console. Absent = off. */
  permissions?: { mashgiachPublishKashrut?: boolean };
  /**
   * 'regional_council' for a tenant with more than one area under it (a
   * council spanning several settlements); absent or 'city' for the ordinary
   * single-area case. Display only — cityId stays the tenant key either way,
   * and every rule and read site keyed on it is unaffected. See areaLabel.
   */
  kind?: 'city' | 'regional_council';
  /** What an Area is called in THIS tenant's own UI — "יישוב" for a regional
   *  council, "שכונה"/"רובע" for a city divided into neighbourhoods. Absent
   *  for a plain single-area city, which never shows the word at all. */
  areaLabel?: string;
  /**
   * Not live yet: left out of every city list in the app (picker, GPS match,
   * guest auto-select, registration) while its data is being loaded. Its own
   * staff and super admins still see it, so they can check it in the app
   * before it opens. Set from the console's city settings; new cities start
   * hidden. Absent = live.
   */
  hidden?: boolean;
  /** The city's burial society register is copied into `deceased` (see
   *  functions/src/deceasedSync.ts): the cemeteries tab offers a search. */
  deceasedSearch?: boolean;
  /**
   * The services the religious council offers the bereaved, shown in the
   * mourning tab in this order — registering a death, the avelim gemach, and
   * so on. Each is a way to reach the council (phone, email or a form); the
   * app holds no contact details of its own. Absent or empty = none shown.
   */
  mourningServices?: MourningService[];
  /**
   * The council's marriage-registration services (opening a file, documents, the
   * discount…), same shape as the mourning ones, shown in the marriage
   * section. Absent or empty = none.
   */
  marriageServices?: MourningService[];
  /** The council's cards for the other occasions of the life cycle. A card's
   *  id starts with its topic: "brit-", "pidyon-", "zeved-", "barmitzvah-",
   *  "house-" or "torah-" (see LifeCycleScreen). */
  lifecycleServices?: MourningService[];
  /** Rabbis who check stains (מראות), as the council publishes them: a button
   *  at the top of the mikveh tab. Absent or empty = no button. */
  taharaRabbis?: TaharaRabbi[];
  /** Rabbis who answer questions of halacha — the city's rabbi and the other
   *  morei horaah the council lists. Wherever the app says to ask a rabbi it
   *  links here (AskRabbiLink). Absent or empty = no link for residents. */
  halachaRabbis?: TaharaRabbi[];
  /** The שו"ת section: who answers which topics, and when. Absent or
   *  enabled false = the section is not offered. See docs/shut-plan.md. */
  shutSettings?: ShutSettings;
  /** Prayer texts the religious council approved for the mourning study, by
   *  part and nusach — {kaddish: {sefard: ['…']}}. Each is a list of
   *  paragraphs. Overrides the app's built-in text; see utils/soulLetters. */
  mourningLiturgy?: Liturgy;
  /** The religious council's emblem (https image): the home screen, so the app
   *  reads as the council's own, and the headers of the section lists. Nothing
   *  is drawn when absent. */
  religiousCouncilLogoUrl?: string;
  /** How the emblem sits in the home header: a white disc (absent = 'disc') or
   *  as-is with no frame — for a logo that brings its own background. */
  religiousCouncilLogoFrame?: 'disc' | 'none';
  /** Emblem size multiplier inside its box, 0.6–1.3. Absent = 1. */
  religiousCouncilLogoScale?: number;
  /** Home header colour, '#RRGGBB'. Must keep white text readable (see
   *  utils/cityHeader.ts); absent or unusable = the default blue. */
  headerColor?: string;
  /**
   * The method the city's council publishes its zmanim by — what residents see
   * until they pick their own, and what every synagogue's anchored prayer times
   * follow unless its gabbai chose another. Absent = אור החיים (the app's
   * original default). Written by the city's manager from the console or the
   * app's city-zmanim screen; see utils/zmanimProfile.ts for how it layers.
   */
  zmanimSettings?: ZmanimSettings;
  /** A line shown under the city's zmanim, e.g. "לפי מנהג העיר: צאת השבת 40 דקות". */
  zmanimNote?: string;
  /** Which zmanim residents see (keys of ZMANIM_CATALOG); absent = the usual set. */
  zmanimShown?: string[];
  /** The daily 08:00 notification (utils/dailyReminder.ts). false = the city
   *  turned it off in the console; absent = on. */
  dailyReminder?: boolean;
}

/**
 * A tenant's sub-place: a settlement in a regional council, a neighbourhood
 * in a city divided into them. Carries what the city document holds only
 * once — coordinates, elevation, a presence radius — so zmanim, the eruv and
 * "which minyan is near me" can answer per settlement instead of per tenant.
 *
 * Every city has at least one Area: `isDefault: true`, seeded with the
 * city's own coordinates by scripts/backfillDefaultAreas.mjs. A plain city
 * like מעלה אדומים has exactly that one and nothing reads areas.length > 1
 * for it, so no area-aware control ever renders there — see the "golden
 * rule" in the architecture proposal this type implements.
 */
export interface Area {
  id: string;
  cityId: string;
  name: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  /** Presence-detection radius in km — see the architecture proposal §05. */
  radiusKm?: number;
  /** Official CBS locality code, where the area has one (a real settlement).
   *  Absent for a city neighbourhood, which the state has no code for. */
  cbsCode?: string;
  /** The one area every city always has, seeded from the city's own
   *  coordinates. What area-aware code falls back to when nothing more
   *  specific (a user's homeAreaId, a record's own areaId) is set. */
  isDefault?: boolean;
  /** For a neighbourhood nested inside another area, if that is ever needed.
   *  Every area imported or backfilled so far is top-level (null). */
  parentId?: string | null;
}

// Zmanim anchors for relative prayer time slots
export type ZmanimAnchor =
  | 'netz'
  | 'shkia'
  | 'chatzot'
  | 'plagHamincha'
  | 'plagHaminchaMga'
  | 'plagHaminchaBeforeTzet'
  | 'minchaGedola'
  | 'minchaKetana'
  | 'tzeit';

/** One timing of a slot or shiur: a clock time, or a zman anchor. */
export interface SeasonTiming {
  time: string;          // "HH:MM" for fixed; '' when anchored
  endTime?: string;      // shiurim only
  anchor?: ZmanimAnchor;
  offsetMin?: number;
  proportional?: boolean;
}

// Storage format: one time entry that applies to specific days
// days: 1=Sunday, 2=Monday, ..., 6=Friday, 7=Shabbat
// When anchor is set, the time is computed from zmanim (offsetMin minutes after/before the anchor).
export interface PrayerTimeSlot {
  time: string;          // "HH:MM" for fixed; empty string for relative slots
  anchor?: ZmanimAnchor; // if set, derive time from today's zmanim
  offsetMin?: number;    // minutes offset from anchor (positive=after, negative=before), default 0
  proportional?: boolean; // if true, offsetMin is in sha'ot zmaniyot / 60 (halachic minutes)
  /**
   * A different timing for the winter clock. When set, time/anchor above are the
   * summer timing and `season` is ignored: one entry holds both, so the gabbai
   * does not enter the minyan twice. Absent = the same timing all year.
   */
  winter?: SeasonTiming;
  /**
   * Only on a sunrise (netz) minyan. The gabbai says another minyan of the same
   * prayer within `withinMin` minutes of it is really the same gathering; then
   * only one is listed — the netz one (`keep: 'netz'`) or the other
   * (`keep: 'other'`). Absent = no merging.
   */
  mergeNearby?: { withinMin: number; keep: 'netz' | 'other' };
  days?: number[];
  /**
   * Specific dates, each "YYYY-MM-DD". When non-empty this slot happens ONLY on
   * those civil dates and `days` is ignored.
   *
   * Exists because `days` is an open-ended weekly recurrence, and some minyanim
   * run on a known set of dates instead: the first night of selichot is usually
   * at a different (later) time than the rest, and "days: [1]" would repeat it
   * every Sunday until Yom Kippur. A list also lets a gabbai pick, say, four
   * specific Mondays without committing to every Monday forever.
   *
   * Dates are the civil day the minyan is CLOCKED on — a Motzaei Shabbat 00:30
   * minyan is dated to the Sunday. See utils/selichot.ts.
   */
  dates?: string[];
  /**
   * Which half of the year this slot runs in, by Israel's clock change.
   * Absent = all year (every slot written before this field existed).
   *
   * Independent of fixed vs anchored: a fixed 18:30 mincha is summer-only, and
   * "20 min before shkia" in winter vs "30 min before" in summer are two
   * anchored slots, one per season. See isSummerTime in utils/prayerUtils.ts.
   */
  season?: 'summer' | 'winter';
  notes?: string | null;
}

export type PrayerKind = 'shacharit' | 'mincha' | 'maariv';

/**
 * A one-off or time-boxed cancellation of a minyan ("the shul is on a trip, no
 * mincha today"). Kept beside the weekly rules instead of editing them, so the
 * recurring schedule is untouched and the cancellation simply stops applying
 * after `to` — a gabbai never has to remember to put the minyan back.
 */
export interface ScheduleException {
  id: string;
  /** First day cancelled, "YYYY-MM-DD" (civil, Israel). */
  from: string;
  /** Last day cancelled, inclusive. Absent = just `from`. */
  to?: string;
  prayer: PrayerKind;
  /** "HH:MM" of the one minyan cancelled. Absent = every minyan of `prayer`. */
  time?: string;
  /**
   * Identity of one recurring slot (see slotKeyOf), which also reaches slots
   * set relative to a zman ("20 min before shkia") that have no fixed `time`.
   * Wins over `time` when present.
   */
  slotKey?: string;
  /** The slot as the gabbai saw it when cancelling ("שקיעה -20"), for the list. */
  label?: string;
  /** Shown to worshippers, e.g. "טיול בית הכנסת". */
  reason?: string;
}

/** A minyan that would run today but is cancelled — shown struck through. */
export interface CancelledMinyan {
  time: string;
  reason?: string;
}

// Runtime/display type: today's times as flat string arrays
export interface PrayerTimes {
  netz?: string;
  shacharit: string[];
  mincha: string[];
  maariv: string[];
  /** Minyanim that are on the board today but cancelled by a ScheduleException.
   *  Not in the arrays above, so "next minyan" never points at them. */
  cancelled?: Partial<Record<PrayerKind, CancelledMinyan[]>>;
}

export interface WeeklySchedule {
  shacharit: PrayerTimeSlot[];
  mincha: PrayerTimeSlot[];
  maariv: PrayerTimeSlot[];
  /**
   * Selichot minyanim. Optional — existing synagogue docs predate it, and most
   * shuls only fill it in for the season.
   *
   * Modelled as ordinary weekday slots rather than a separate seasonal
   * structure because that is what they are: a recurring nightly minyan with a
   * fixed time or a zmanim anchor (chatzot, before netz) and a `days` pattern
   * ("Sun–Thu 05:15, Motzaei Shabbat 00:45"). WHEN they are shown is a display
   * concern — the season depends on nusach (Sephardim from Rosh Chodesh Elul,
   * Ashkenazim from the Motzaei Shabbat before Rosh Hashana), so it is derived
   * at read time rather than stored here.
   */
  selichot?: PrayerTimeSlot[];
  shiurim?: Shiur[];
  notes?: string;
}
export interface ShabbatSchedule {
  minchaFriday?: PrayerTimeSlot[];
  shacharit?: PrayerTimeSlot[];
  mincha?: PrayerTimeSlot[];
  maariv?: PrayerTimeSlot[];
  shiurim?: Shiur[];
  notes?: string;
}
export interface SpecialEvent {
  name: string;
  date: string; // ISO date
  prayerTimes: PrayerTimes;
}

export interface Shiur {
  id: string;
  title: string;
  rabbi: string;
  days: number[] | "daily"; // 1=Sunday, 2=Monday, ..., 7=Shabbat or 'daily'
  /** "HH:MM" for a fixed time; '' when `anchor` is set. */
  time: string;
  /** "HH:MM" end of a fixed-time shiur. Absent = open-ended / not stated. */
  endTime?: string;
  /** Start relative to a zman, same convention as PrayerTimeSlot. */
  anchor?: ZmanimAnchor;
  offsetMin?: number;
  proportional?: boolean;
  /** Runs only on this side of Israel's clock change (same meaning as
   *  PrayerTimeSlot.season); absent = all year. A shiur whose time differs
   *  between summer and winter is entered twice, once per season. */
  season?: 'summer' | 'winter';
  /** A different timing for the winter clock; same meaning as PrayerTimeSlot.winter.
   *  time/anchor/endTime above are then the summer timing and `season` is ignored. */
  winter?: SeasonTiming;
  description?: string;
  /** Subject, one of SHIUR_TOPICS (utils/shiurim.ts). Absent on every shiur
   *  written before the field existed — the Torah-classes screen then infers it
   *  from the title, so old data is still filterable. */
  topic?: string;
  /** Who the shiur is for. Absent = not stated, treated as open to everyone. */
  audience?: ShiurAudience;
}

/** 'baalei-batim' is a men's audience, singled out so the Torah-classes screen can give it its own tile. */
export type ShiurAudience = 'men' | 'women' | 'all' | 'baalei-batim';

/**
 * A standing study framework that is not a shiur: a kollel (hours of study at a
 * stretch) or a midrashia (avrechim available to learn one-on-one with working
 * people). Kept apart from `shiurim` so the city-wide Torah-classes list, which
 * is built from lectures, never fills up with them.
 */
export type StudyFrameworkKind = 'kollel' | 'midrashia';
/** Who it is for. Absent = not stated. */
export type StudyFrameworkAudience = 'baalei-batim' | 'avrechim' | 'all';
export interface StudyFramework {
  id: string;
  kind: StudyFrameworkKind;
  title: string;
  rabbi?: string;
  days: number[] | 'daily';
  time: string;       // "HH:MM"
  endTime?: string;   // "HH:MM"
  audience?: StudyFrameworkAudience;
  notes?: string;
}

/**
 * How the primary picture sits in its frame (see utils/moodCrop.ts): the point of
 * the original image shown at the frame's centre (`fx`, `fy`, 0–1 of its width and
 * height) and a zoom of 1–4 relative to "cover". `url` is the picture it was made
 * for, so a replaced picture never inherits it.
 */
export interface ImageCrop {
  url: string;
  zoom: number;
  fx: number;
  fy: number;
}

export interface Synagogue {
  id: string;
  cityId: string;
  /** Which of the tenant's areas this record belongs to — e.g. one
   *  settlement of a regional council. Nothing reads this yet (see the
   *  "golden rule" in the architecture proposal); it is written so the
   *  data is there for when a screen needs to filter or group by it. */
  areaId?: string;
  neighborhood?: string;
  name: string;
  nusach: string[];
  address: { he?: string; en?: string };
  latitude?: number;
  longitude?: number;
  phone?: string;
  rabbi?: string;
  rabbiName?: string;
  rabbiPhone?: string;
  /**
   * The flat pair is the ORIGINAL shape and holds one person. `gabbaim` below
   * replaces it. Both exist in Firestore, so read contacts through
   * utils/synagogueContacts rather than either field directly.
   */
  gabbaiName?: string;
  gabbaiPhone?: string;
  /** Every gabbai, the shape the admin console now writes. */
  gabbaim?: { name: string; phone?: string | null }[];
  wazeLink?: string;
  navigationNote?: string;
  /** The shul's page on kehilink.com. Money goes there, so only super_admin
   *  writes it (firestore.rules). */
  kehilinkSlug?: string | null;
  /** Residents may ask to join this shul's community. super_admin only. */
  communityEnabled?: boolean;
  /**
   * Which custom this shul follows for when selichot begin. Stored as the
   * custom rather than a date so it is re-derived every year — a stored date
   * would be correct for one season and silently wrong the next.
   *
   * Deliberately NOT inferred from `nusach`: that field is free text configured
   * per city, and "נוסח ספרד" is Chassidic-Ashkenazi, following the ASHKENAZI
   * start a month after "ספרדי / עדות המזרח". See utils/selichot.ts.
   */
  selichotCustom?: 'sephardi' | 'ashkenazi';
  /**
   * The method this synagogue's gabbai chose for the zmanim its anchored prayer
   * times hang on ("30 דקות לפני שקיעה", "צאת הכוכבים"). Absent = follow the
   * city's (City.zmanimSettings). A resident's own display preference never
   * reaches here: a minyan fixed at "צאת הכוכבים" in the shul's own method does
   * not move because one member prefers another.
   */
  zmanimSettings?: ZmanimSettings;
  weeklySchedule: WeeklySchedule;
  shabbatSchedule?: ShabbatSchedule;
  /** Cancelled minyanim — see ScheduleException. */
  scheduleExceptions?: ScheduleException[];
  specialEvents?: SpecialEvent[];
  shiurim?: Shiur[];
  /** Kollelim and midrashiot — see StudyFramework. */
  studyFrameworks?: StudyFramework[];
  notes?: string;
  imageUrl?: string;              // primary / mood image
  images?: string[];              // additional gallery images
  /** Pan/zoom of the primary image in its frame; used only while `url` equals `imageUrl`. */
  imageCrop?: ImageCrop;
  synagogueEvents?: SynagogueAnnouncement[]; // gabay-posted events/announcements
  updatedAt?: Date;
}

// ---- Kosher Businesses ----

export type KosherLevel =
  | "mehadrin"
  | "regular"
  | "chalav_israel"
  | "bishul_israel"
  | "glatt";

// Every kosher business has a mandatory local-rabbinate certificate (primary);
// third-party badatzim are optional additions on top of it.
export type CertifierType = "local_rabbanut" | "badatz";

/** Meat / dairy / pareve. A kashrut fact: set on a certificate or department by
 *  the kashrut authority, never by the business. */
export type FoodType = "meat" | "dairy" | "pareve";

export interface KosherCertificate {
  id: string;
  /** What this certificate covers. Absent = not stated yet (shown as nothing). */
  foodTypes?: FoodType[];
  certifierType?: CertifierType; // 'local_rabbanut' = the mandatory primary cert
  issuedBy: string; // body name, e.g. "רבנות מעלה אדומים" or 'בד"ץ בית יוסף'
  certNumber?: string;
  kosherLevel: KosherLevel[];
  validFrom: string; // ISO date
  validUntil: string; // ISO date
  isActive: boolean;
  notes?: string;
  imageUrl?: string;
}

export interface OpeningHours {
  sunday?: string;
  monday?: string;
  tuesday?: string;
  wednesday?: string;
  thursday?: string;
  friday?: string;
  saturday?: string;
}

export type HallFood = "caterer" | "self";
/** An event hall with no kashrut certificate (see services/halls.ts). */
export interface Hall {
  id: string;
  cityId: string;
  kind: "synagogue" | "event";
  name: string;
  synagogueId?: string;
  neighborhood?: string;
  address?: string;
  contactName?: string;
  phone?: string;
  food?: HallFood[];
  capacity?: number;
  notes?: string;
}

export type BusinessType = "serving" | "store" | "catering" | "hall" | "factory" | "other";
// serving = restaurant/fast food/café; store = butcher, fish, produce, deli, supermarket;
// catering; hall = event hall; factory = production; other = hotel, leisure, institutions.

/**
 * A section of a larger business (supermarket, grocery chain) that has its own
 * kashrut — produce, deli, meat, fish, bakery. Listed inside the one business
 * card instead of as a separate business per department.
 */
export interface BusinessDepartment {
  id: string;
  name: string;                 // e.g. "פירות וירקות"
  categories?: string[];        // CATEGORY_META keys
  foodTypes?: FoodType[];
  kosherLevel: KosherLevel[];
  issuedBy?: string;            // defaults to the business's primary certifier
  mashgiachName?: string;
  mashgiachPhone?: string;
  notes?: string;
}

export interface Business {
  id: string;
  cityId: string;
  /** Which of the tenant's areas this business is in — see Synagogue.areaId. */
  areaId?: string;
  name: string;
  category: string;        // legacy single value (kept = categories[0] for back-compat)
  categories?: string[];   // multi-choice kinds — see CATEGORY_META in services/businesses.ts
  businessType?: BusinessType; // see BusinessType — defaults to serving
  /** Everything the place is (a bakery that also caters). The first entry is
   *  mirrored in businessType, which older app versions read. */
  businessTypes?: BusinessType[];
  neighborhood?: string;
  address: string;
  phone?: string;
  website?: string;
  description?: string;        // optional business description / about text
  /**
   * Legacy per-day strings. Superseded by hoursSchedule, and still written
   * alongside it as a derived mirror so a client running an older bundle keeps
   * showing hours until it updates.
   */
  openingHours: OpeningHours;
  /**
   * Opening hours as day-sets sharing one range — the same model the mikvaot
   * use. A shop keeping identical hours Sunday to Thursday says so once instead
   * of five times, and a Friday closing can be pinned to sunset rather than
   * guessed at and re-entered every season.
   */
  hoursSchedule?: HoursBlock[];
  kosherCertificates: KosherCertificate[];
  /** Departments with their own kashrut level (supermarkets etc.). */
  departments?: BusinessDepartment[];
  latitude?: number;
  longitude?: number;
  imageUrl?: string;           // primary / legacy single image
  images?: string[];           // additional gallery images (uploaded by manager)
  /** Pan/zoom of the primary image; once set (even the default) it is shown as a framed crop, not whole. */
  imageCrop?: ImageCrop;
  contacts?: { name: string; phone?: string }[];
  mashgiachName?: string;
  mashgiachPhone?: string;
  isHidden?: boolean;   // true when rabbanut cert is deactivated — hidden from public
  isOpen?: boolean;
  activeAlert?: string;
  updatedAt?: Date;
}

// ---- Mikveh ----

export interface TaharaRabbi {
  id: string;
  name: string;
  phone?: string;
  /** A title shown when there is no synagogue, e.g. "רב העיר". */
  role?: string;
  /** When the rabbi takes questions, as the council words it. */
  hours?: string;
  /** The synagogue the council lists the rabbi under; the location is its own. */
  synagogue?: string;
  address?: string;
  neighborhood?: string;
  latitude?: number;
  longitude?: number;
}

// ── שו"ת — questions of halacha ──────────────────────────────────────────────

export interface ShutTopic {
  id: string;
  name: string;
  /** The topic is not named in the rabbi's notification (e.g. tahara). */
  sensitive?: boolean;
}

/** A halachic tradition an asker may ask by (config/shut.shitot). */
export interface ShutShita {
  id: string;
  name: string;
}

/** Which topics a rabbi on a desk's list answers, and by which traditions. */
export interface ShutRabbi {
  rabbiId: string;
  /** 'all' = every topic, and the catch-all for topics nobody else covers. */
  topicIds: string[] | 'all';
  /** The traditions the rabbi rules by; absent or empty = a general rabbi. */
  shitaIds?: string[];
}

/** One weekly shift. Times are Israel local, "HH:mm", from < to. */
export interface ShutShift {
  id: string;
  /** 0 = Sunday. */
  day: number;
  from: string;
  to: string;
  rabbiId: string;
  /** Who gets the question when the target time passes unanswered. */
  backupRabbiId?: string;
  /** Narrows the shift to some of the rabbi's topics; absent = all of them. */
  topicIds?: string[];
}

/** One desk's settings: a city's (City.shutSettings) or קהילה's (config/shut.kehila). */
export interface ShutSettings {
  enabled: boolean;
  /** How long a rabbi has to answer before the question moves on. */
  targetMinutes: number;
  /** Ignored by the server since the national list: config/shut.topics is the
   *  one every desk uses. The app's settings screen moves to it in phase B. */
  topics: ShutTopic[];
  rabbis: ShutRabbi[];
  /** Empty = every rabbi with an account is on duty at all hours but Shabbat. */
  schedule: ShutShift[];
  /** The city's rabbi: last in the escalation chain. */
  fallbackRabbiId?: string;
}

export type ShutMinhag = 'sefaradi' | 'ashkenazi' | 'teimani' | 'chabad' | 'any';

export interface ShutMessage {
  from: 'asker' | 'rabbi';
  text: string;
  at: Date;
  rabbiId?: string;
  rabbiName?: string;
}

export type HalachaQuestionStatus = 'waiting' | 'assigned' | 'answered';

/** config/shut — the national side of the section, edited by a super_admin. */
export interface ShutNationalConfig {
  /** Every desk's topics, and the archive's. */
  topics: ShutTopic[];
  shitot: ShutShita[];
  /** קהילה's own rabbis (the national team). */
  kehilaRabbis: { id: string; name: string; role?: string }[];
  kehila: ShutSettings;
}

/** How the asker is named on a published answer. */
export type ShutAskerDisplay = 'name' | 'initials' | 'anon';

/** halachaQuestions/{id} — private to the asker and the rabbis of the desks
 *  it went through. Written only by the server (functions/src/shut.ts). */
export interface HalachaQuestion {
  id: string;
  /** The asker's home city when they asked ('' if none). */
  cityId: string;
  /** The desk holding it now: a city id or 'kehila'; and every desk it was at. */
  deskId?: string;
  desks?: string[];
  askerUid: string;
  topicId: string;
  /** Before the shitot list; new questions carry shitaId. */
  minhag?: ShutMinhag;
  shitaId?: string;
  askerDisplay?: ShutAskerDisplay;
  /** A follow-up asked on a published answer. */
  parentShutId?: string | null;
  answeredDeskId?: string;
  publishConsent: boolean;
  status: HalachaQuestionStatus;
  assignedRabbiId: string | null;
  /** A rabbi said "I'll take it": the question stops moving on. */
  claimedAt: Date | null;
  /** When the question is expected to be answered; null once nothing is pending. */
  dueAt: Date | null;
  /** Out of hours: when the next shift for its topic starts. */
  waitUntil: Date | null;
  messages: ShutMessage[];
  answeredByRabbiId?: string;
  answeredAt?: Date;
  /** An answer the asker has not opened yet. */
  askerUnread: boolean;
  /** The archive entry the rabbi published from this question, if any. */
  publishedShutId?: string | null;
  createdAt: Date;
  lastActivityAt: Date;
}

/** shut/{id} — the public archive, shared by every city. The rabbi's own
 *  wording of the question; the asker only as they chose to be named. */
export interface ShutEntry {
  id: string;
  /** The asker's city, and its name as it was. */
  cityId: string;
  cityName?: string;
  /** "יצחק כ. מנתיבות" — '' when the asker is anonymous. */
  askerLabel?: string;
  /** How the asker is shown, and the rabbi's choice that may have narrowed it. */
  askerDisplay?: ShutAskerDisplay;
  rabbiDisplay?: ShutAskerDisplay;
  shitaId?: string | null;
  shitaName?: string | null;
  /** Who answered: a city's desk or 'kehila', with its name. */
  deskId?: string;
  deskLabel?: string;
  /** The answer this one follows up on. */
  parentId?: string | null;
  question: string;
  answer: string;
  topicIds: string[];
  /** As the topics were called when published; a topic may be renamed or removed later. */
  topicNames: string[];
  tags: string[];
  rabbiId: string;
  rabbiName: string;
  publishedAt: Date;
}

export type MikvehType = "women" | "men" | "both";
/** Who a mikveh serves; a mikveh can serve several. */
export type MikvehAudience = "women" | "men" | "kelim";
/** A fixed amenity a mikveh can be tagged with. */
export type MikvehFeature = "parking" | "bath" | "duty" | "freeBride" | "accessible";

// ── Appointment scheduling ────────────────────────────────────────────────────

export type DayKey =
  | 'sunday' | 'monday' | 'tuesday' | 'wednesday'
  | 'thursday' | 'friday' | 'saturday';

/** One opening-hours block: a time range that applies to a chosen set of days.
 *  A day can appear in more than one block (e.g. split morning/evening hours).
 *  Each boundary can independently be a fixed clock time or anchor-relative
 *  (e.g. "shkia -30" for a Friday closing tied to sunset) — mirrors the
 *  PrayerTimeSlot anchor/offsetMin/proportional convention: the string field
 *  ('start'/'end') is '' when the corresponding anchor field is set. */
/** A day a block of opening hours can apply to: a weekday, or the evening before / the end of a Yom Tov. */
export type HoursDayKey = DayKey | 'erevChag' | 'motzeiChag';

export interface HoursBlock {
  id: string;
  days: HoursDayKey[];
  start: string;   // "HH:MM"; '' when startAnchor is set
  end: string;     // "HH:MM"; '' when endAnchor is set
  startAnchor?: ZmanimAnchor;
  startOffsetMin?: number;
  startProportional?: boolean;
  endAnchor?: ZmanimAnchor;
  endOffsetMin?: number;
  endProportional?: boolean;
  /** Runs only on that side of the clock change. Absent = all year. */
  season?: 'summer' | 'winter';
  /** Different hours on the winter clock; the block's own fields are then summer. */
  winter?: HoursTiming;
}

export type HoursTiming = Pick<HoursBlock,
  'start' | 'end' | 'startAnchor' | 'startOffsetMin' | 'startProportional' | 'endAnchor' | 'endOffsetMin' | 'endProportional'>;

/** Stored inline in the Mikveh document — appointment-specific settings only.
 *  The actual schedule lives on Mikveh.hoursSchedule (shared with general display). */
export interface AppointmentConfig {
  slotDurationMin: number;
  parallelTracks: number;  // concurrent prep rooms/tracks allowed to overlap; default 1
  prepMultiplier: number;  // how many base slots a "prep at mikveh" appointment spans (2 or 3); default 2
}

/** One appointment document — subcollection: mikvaot/{id}/appointments/{apptId} */
export interface MikvehAppointment {
  id: string;
  mikvehId: string;
  userId: string;
  date: string;    // YYYY-MM-DD
  time: string;    // HH:MM — start time
  slotsCount?: number; // consecutive base slots occupied (1 = quick, prepMultiplier = prep); absent = 1
  // Deterministic ids of this booking's appointmentSlots mirror docs
  // ("{date}_{HH-MM}_t{track}") — used to delete them on cancel. Absent on
  // legacy bookings whose single mirror doc shared the appointment's own id.
  slotIds?: string[];
  status: 'booked' | 'cancelled';
  createdAt: any;
}

// ─────────────────────────────────────────────────────────────────────────────

export interface Mikveh {
  id: string;
  cityId: string;
  /** Which of the tenant's areas this mikveh is in — see Synagogue.areaId. */
  areaId?: string;
  name: string;
  /** Legacy single type, still written for app builds that predate `audiences`. */
  type: MikvehType;
  /** Who it serves (women / men / utensils). Absent on older records: derive from `type`. */
  audiences?: MikvehAudience[];
  /** Amenity tags shown on the mikveh's page. */
  features?: MikvehFeature[];
  neighborhood?: string;
  address: string;
  phone?: string;
  hoursSchedule?: HoursBlock[];  // opening hours — also used to generate appointment slots
  requiresAppointment: boolean;
  appointmentPhone?: string;
  appointmentConfig?: AppointmentConfig;  // online booking settings (duration/capacity/prep multiplier)
  contacts?: { name: string; phone?: string }[];
  notes?: string;
  description?: string;
  imageUrl?: string;          // primary / mood image
  images?: string[];          // additional gallery images
  /** Pan/zoom of the primary image in its frame; used only while `url` equals `imageUrl`. */
  imageCrop?: ImageCrop;
  latitude?: number;
  longitude?: number;
  updatedAt?: Date;
}

// ── Mourning ──────────────────────────────────────────────────────────────────

/** What a service is, which only picks its icon. */
export type MourningServiceKind = 'register' | 'gemach' | 'info' | 'other';

export interface MourningService {
  id: string;
  kind: MourningServiceKind;
  title: string;
  /** One or two lines on what this is and who to turn to. */
  description?: string;
  phone?: string;
  email?: string;
  /** A registration form or page, https. */
  url?: string;
}

/**
 * A home where a family sits shiva: the mourning notice, when to visit, and the
 * minyanim held there, if any. Public only once approved.
 */
export interface ShivaHouse {
  id: string;
  cityId: string;
  familyName: string;
  /** Who passed away, as the notice words it. */
  deceasedName: string;
  /** Who is sitting shiva here. */
  mourners: string;
  /** When visitors are welcome, as the family words it. */
  visitingHours?: string;
  /** A picture of the printed mourning notice. */
  noticeUrl?: string;
  address: string;
  latitude?: number;
  longitude?: number;
  nusach?: string;
  phone?: string;
  note?: string;
  /** Civil dates "YYYY-MM-DD" of the shiva. */
  dates: string[];
  /** Minyanim held in the house, at the same times every day; may be empty. */
  times: { prayer: PrayerKind; time: string }[];
  status: 'pending' | 'approved';
  createdBy: string;
  createdAt?: unknown;
}

// ── Preferences ───────────────────────────────────────────────────────────────

export interface Preferences {
  temporaryMinyanim: boolean;
  shivaMinyanim: boolean;
  shabbatCard: boolean;
  /** Days before Shabbat the card appears; 7 = all week. */
  shabbatDays: number;
  yomTovCard: boolean;
  yomTovDays: number;
  fastCard: boolean;
  /** Unset = what the zmanim settings held before this moved here. */
  fastDays?: number;
  hanukkahCard: boolean;
  hanukkahDays: number;
  omerCard: boolean;
  selichotCard: boolean;
}

// ── Cemeteries ────────────────────────────────────────────────────────────────

export interface Cemetery {
  id: string;
  cityId: string;
  /**
   * Which of the tenant's area(s) this cemetery serves — plural because one
   * cemetery can serve more than one settlement (Emek HaYarden's own burial
   * page lists אשדות יעקב איחוד+מאוחד and כנרת קבוצה+מושבה as sharing one
   * each), the same reason EruvStatus.areaIds is plural. A single-area city's
   * one cemetery still carries this — its one area's id.
   */
  areaIds: string[];
  /** One of the city's neighbourhoods (City.neighborhoods); set from the console. */
  neighborhood?: string;
  /** Street address, set from the console where the location is looked up. */
  address?: string;
  name: string;
  contactName?: string;
  contactPhone?: string;
  /** A ready-to-open directions link as the source gave it — Waze or Google
   *  Maps, whichever that was. Opened as-is; not parsed for coordinates. */
  directionsUrl?: string;
  latitude?: number;
  longitude?: number;
  notes?: string;
  /** Where each plot (חלקה) is, keyed by its name as the burial register
   *  writes it ("יב"). Pinned in the console; a deceased search result in a
   *  pinned plot navigates there instead of to the cemetery's gate. */
  plots?: Record<string, { latitude: number; longitude: number }>;
  /**
   * Plots drawn as outlines with their rows, keyed like `plots` ("גוש/חלקה" where
   * the cemetery has blocks, else the plot's name). Lets a search result navigate
   * to the row and grave, not just the plot — see utils/graveLocator.ts. Drawn in
   * the console; a plot with an entry here wins over its `plots` pin.
   */
  plotShapes?: Record<string, PlotShape>;
  /** Block (גוש) outlines, by block name — drawn in the console to show where each begins. */
  blocks?: Record<string, { latitude: number; longitude: number }[]>;
  /** The plot names the register uses, written by the deceased sync for the
   *  console to list. Not read by the app. */
  registerPlots?: string[];
  updatedAt?: any;
}

// ---- Kashrut updates (a dedicated feed, separate from community events) ----

export interface KashrutUpdate {
  id: string;
  cityId: string;
  businessId: string;
  businessName: string;
  direction: "up" | "down";
  certType?: "local_rabbanut" | "badatz"; // which cert changed
  tags: string[];                         // what changed (human-readable labels)
  note?: string;                          // e.g. "כשרות הרבנות בתוקף" when badatz removed
  createdAt: any;
  expiresAt?: any;                        // Firestore Timestamp — auto-deleted by TTL policy
}

// ---- Community Events ----

export type EventCategory =
  | "shiur"
  | "community"
  | "youth"
  | "charity"
  | "holiday"
  | "announcement"
  | "alert";

// ---- Synagogue-level announcements (stored in the synagogue doc, no approval needed) ----
// When submittedForApproval=true a copy is also sent to pending_events for city-wide publishing.

export type MemberStatus = 'pending' | 'active' | 'rejected';

/** synagogues/{id}/members/{id} */
export interface CommunityMember {
  id: string;
  /** null for someone the gabbai typed in, who has no account. */
  uid: string | null;
  displayName: string;
  phone: string;
  status: MemberStatus;
  source: 'app' | 'manual';
  groups: string[];
}

export type ChargeKind = 'aliyah' | 'neder' | 'dues' | 'other';
export type ChargeStatus = 'open' | 'reported' | 'paid' | 'cancelled';
export type PaidMethod = 'bit' | 'paybox' | 'transfer' | 'nedarim' | 'grow' | 'cash' | 'other';

/** synagogues/{id}/charges/{id} */
export interface Charge {
  id: string;
  memberId: string;
  memberUid: string | null;
  /** Kept on the charge: it outlives the member record. */
  memberName: string;
  kind: ChargeKind;
  amountAgorot: number;
  /** YYYY-MM-DD */
  date: string;
  note: string;
  status: ChargeStatus;
  /** Whoever made the record. The member's own uid means they reported it themselves. */
  createdBy?: string;
  paidMethod?: PaidMethod;
  /** Reference, payer's name, whatever helps find it in the account. */
  paidNote?: string;
  reportedAt?: { toDate: () => Date } | null;
}

/** synagogues/{id}/messages/{id} */
/** synagogues/{id}/memorials: a name the shul announces on its yahrzeit. */
export interface Memorial {
  id: string;
  name: string;
  date: string;        // civil date of death, "YYYY-MM-DD"
  afterSunset: boolean; // the Hebrew day is then the one after `date`
  gender?: 'm' | 'f';   // lets the screen say "his" or "her" yahrzeit
}

/** synagogues/{id}/boardItems: celebrations and dedications the shul's screen shows. */
export interface BoardItem {
  id: string;
  kind: 'simcha' | 'dedication';
  title: string;
  text: string;
  by: string;           // who dedicated it, may be ''
  until: string;        // last day shown, "YYYY-MM-DD"; '' for always
}

export type ProviderRole = 'rav' | 'chazan' | 'teacher' | 'cleaner' | 'other';
/** synagogues/{id}/providers: someone the shul pays. */
export interface Provider {
  id: string;
  name: string;
  role: ProviderRole;
  phone: string;
  monthlyAgorot: number; // the agreed monthly sum; 0 = none
}

export type ExpenseCategory = 'provider' | 'kiddush' | 'shopping' | 'cleaning' | 'maintenance' | 'utilities' | 'other';
/** synagogues/{id}/expenses: money already spent. */
export interface Expense {
  id: string;
  category: ExpenseCategory;
  payee: string;         // the provider's name, kept, or what was bought and where
  providerId: string;    // '' unless paid to a listed provider
  amountAgorot: number;
  date: string;          // "YYYY-MM-DD"
  method: PaidMethod;
  note: string;
  paidBy: string;        // who paid out of their own pocket; '' = the shul
  reimbursed: boolean;   // meaningful only with paidBy
}

export interface CommunityMessage {
  id: string;
  title: string;
  body: string;
  recipientUids: string[];
  createdAt?: { toDate: () => Date; toMillis: () => number };
}

export interface SynagogueAnnouncement {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  startDate: string;   // ISO datetime
  location?: string;
  isAlert: boolean;
  /** Who it is for. Absent reads as 'all'. Drives who a push is sent to. */
  audience?: ShiurAudience;
  createdAt: string;   // ISO datetime (client-generated)
}

export interface CommunityEvent {
  id: string;
  cityId: string;
  /** Which of the tenant's areas this event is in/for — see Synagogue.areaId. */
  areaId?: string;
  title: string;
  description: string;
  category: EventCategory;
  startDate: string; // ISO datetime
  endDate?: string;
  location?: string;
  latitude?: number;  // event venue coordinates (for Waze navigation)
  longitude?: number;
  organizer?: string;
  imageUrl?: string;
  /** Pan/zoom of the picture in its 200-high frame on the event page. */
  imageCrop?: ImageCrop;
  synagogueId?: string; // linked synagogue — enables navigation to its detail page
  isAlert: boolean; // urgent/pinned announcements
  /** Who it is for. Absent reads as 'all'. Drives who a push is sent to. */
  audience?: ShiurAudience;
  lastPushAt?: string | { toMillis?: () => number } | null;
  createdBy: string; // uid
  createdAt: Date;
  expiresAt?: any;  // Firestore Timestamp — auto-deleted by TTL policy
}

// ---- Pending (Gabay-submitted) Events ----
// A gabay creates this; city admin reviews and can approve → CommunityEvent.

export interface PendingCommunityEvent {
  id: string;
  cityId: string;
  synagogueId: string;
  synagogueName?: string;    // denormalized for admin display
  submittedBy: string;       // uid
  submittedByName?: string;  // denormalized for admin display
  submittedAt: any;          // Firestore Timestamp
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  // Core event fields (same as CommunityEvent):
  title: string;
  description: string;
  category: EventCategory;
  startDate: string;
  endDate?: string;
  location?: string;
  organizer?: string;
  isAlert: boolean;
  audience?: ShiurAudience;
}

// ---- Navigation types ----

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Search: { q?: string; at?: number } | undefined;
  Synagogues: undefined;
  PrayerTimes: undefined;
  Zmanim: undefined;
  Businesses: undefined;
  Mikveh: undefined;
  Events: undefined;
  Eruv: undefined;
  Gemach: undefined;
  Cemeteries: undefined;
  Selichot: undefined;
  Shiurim: undefined;
  Marriage: undefined;
  Profile: undefined;
};

export interface EruvCoordinate {
  latitude: number;
  longitude: number;
}

/** How the console draws one ring; set there, carried through app saves.
 *  fillColor null = same as the outline. */
export interface EruvPolygonStyle {
  color: string;
  fillColor: string | null;
  fillOpacity: number;
}

export interface EruvStatus {
  id: string;
  /**
   * Until this field, the document id itself WAS the city id — one eruv per
   * city, full stop. That held for a single-eruv city like Ma'ale Adumim, but
   * not for a regional council: Emek HaYarden's own eruvin page names 10
   * settlements each maintaining an independent physical eruv (a settlement's
   * own security fence, or standalone צורת הפתח posts), unified halachically
   * one at a time. A council can now hold several eruvStatus documents, so
   * the id had to stop being the key and become a plain field like every
   * other collection's cityId.
   */
  cityId: string;
  /**
   * Which of the tenant's areas this particular eruv covers — almost always
   * one, but a pair sharing one physical boundary (אשדות יעקב איחוד+מאוחד)
   * is two. A single-area city's one eruv still carries this — its one
   * area's id — so every reader can treat "which areas does this eruv cover"
   * the same way regardless of tenant size.
   */
  areaIds: string[];
  /** Display name for when a tenant has more than one eruv, e.g. "עירוב
   *  אפיקים". Unused (and unneeded) while a tenant has only one. */
  label?: string;
  status: 'valid' | 'invalid' | 'unknown';
  /**
   * The rings enclosing this eruv. Plural because one eruv can enclose areas
   * that do not touch — Ma'ale Adumim's covers the city and נופי סלע, 3 km
   * apart — while still being a single eruv with a single status.
   *
   * There was a `polygon` field here holding one flat ring, from before that
   * was true. Nothing wrote to it after this replaced it, so it sat going
   * stale; it was removed by scripts/remove-eruv-legacy-polygon.mjs.
   */
  polygons?: { points: EruvCoordinate[]; style?: EruvPolygonStyle }[];
  updatedAt: any;
  updatedBy: string;
  notes?: string;
}

export interface EruvReport {
  id: string;
  cityId: string;
  /** Which eruv this report is about — unset on a single-eruv tenant (there is
   *  only one it could mean) and on reports filed before this field existed. */
  eruvId?: string;
  userId: string;
  userDisplayName?: string;
  type: 'breach' | 'question';
  description: string;
  userLocation?: EruvCoordinate;
  imageUrl?: string;
  status: 'open' | 'resolved';
  resolvedBy?: string;
  resolvedAt?: any;
  createdAt: any;
}

// ── Content reports — users flagging wrong/outdated info on a listing ────────

/** Listing kinds a user can report. Keep in sync with REPORT_TARGETS. */
export type ReportEntityType = 'synagogue' | 'business' | 'mikveh' | 'event' | 'gemach';

export type ReportReason =
  | 'wrong_hours'
  | 'wrong_contact'
  | 'wrong_location'
  | 'closed'
  | 'wrong_details'
  | 'other';

export interface ContentReport {
  id: string;
  cityId: string;
  entityType: ReportEntityType;
  entityId: string;
  /** Denormalised so the admin queue is readable without extra lookups. */
  entityName: string;
  reason: ReportReason;
  details?: string;
  userId: string;
  userName?: string;
  status: 'open' | 'resolved' | 'dismissed';
  handledBy?: string;
  handledAt?: any;
  createdAt: any;
}

export type AdminStackParamList = {
  AdminHome: undefined;
  ManageSynagogue: { synagogueId: string };
  ManageBusiness: { businessId: string };
  ManageKosher: { businessId: string };
  ManageEvents: undefined;
  CreateEvent: undefined;
  ManageEruv: undefined;
  UserManagement: undefined;
  ManageCities: undefined;
  ManageReports: undefined;
};
