import type { ImageSourcePropType } from 'react-native';
import SynagoguesIcon from '../assets/icons/Synagogues.png';
import PrayersIcon from '../assets/icons/Prayers.png';
import TorahClassesIcon from '../assets/icons/TorahClasses.png';
import ZmanimIcon from '../assets/icons/Zmanim.png';
import KosherCertificationIcon from '../assets/icons/KosherCertification.png';
import MikvahsIcon from '../assets/icons/Mikvahs.png';
import EventsIcon from '../assets/icons/Events.png';
import EruvIcon from '../assets/icons/Shabbat.png';
import GemachIcon from '../assets/icons/Gemach.png';
import MarriageIcon from '../assets/icons/LifeCycle.png';
import MourningIcon from '../assets/icons/Mourning.png';
import ProfileIcon from '../assets/icons/Profile.png';
import Hanukkah1Icon from '../assets/icons/Hanukkah1.png';
import Hanukkah2Icon from '../assets/icons/Hanukkah2.png';
import Hanukkah3Icon from '../assets/icons/Hanukkah3.png';
import Hanukkah4Icon from '../assets/icons/Hanukkah4.png';
import Hanukkah5Icon from '../assets/icons/Hanukkah5.png';
import Hanukkah6Icon from '../assets/icons/Hanukkah6.png';
import Hanukkah7Icon from '../assets/icons/Hanukkah7.png';
import Hanukkah8Icon from '../assets/icons/Hanukkah8.png';
import ShabbatIcon from '../assets/icons/Shabbat.png';
import YomTovIcon from '../assets/icons/YomTov.png';
import OmerIcon from '../assets/icons/Omer.png';
import SelichotIcon from '../assets/icons/Selichot.png';
import FastDayIcon from '../assets/icons/FastDay.png';
import SiddurIcon from '../assets/icons/Siddur.png';
import SearchIcon from '../assets/icons/Search.png';

/** The drawn logo of each section, for the home shortcuts and the More popup. */
export const MODULE_ICONS: Partial<Record<string, ImageSourcePropType>> = {
  Synagogues: SynagoguesIcon,
  PrayerTimes: PrayersIcon,
  Shiurim: TorahClassesIcon,
  Zmanim: ZmanimIcon,
  Businesses: KosherCertificationIcon,
  Mikveh: MikvahsIcon,
  Events: EventsIcon,
  Eruv: EruvIcon,
  Gemach: GemachIcon,
  Marriage: MarriageIcon,
  Cemeteries: MourningIcon,
  Profile: ProfileIcon,
  Brachot: SiddurIcon,
  Search: SearchIcon,
};

/** The drawn icons of the home screen's seasonal and event cards. */
export const SEASONAL_ICONS = {
  shabbat: ShabbatIcon,
  yomTov: YomTovIcon,
  omer: OmerIcon,
  selichot: SelichotIcon,
  fastDay: FastDayIcon,
} as const;

const HANUKKAH_NIGHTS: ImageSourcePropType[] = [
  Hanukkah1Icon, Hanukkah2Icon, Hanukkah3Icon, Hanukkah4Icon,
  Hanukkah5Icon, Hanukkah6Icon, Hanukkah7Icon, Hanukkah8Icon,
];

/** The menorah drawn with the candles lit on the given night (1-8); the shamash is always lit. */
export function hanukkahIcon(night: number | null): ImageSourcePropType {
  // Before the festival there is no candle yet: show the menorah ready for the first night.
  return HANUKKAH_NIGHTS[Math.min(Math.max(night ?? 1, 1), 8) - 1];
}
