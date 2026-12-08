import type { ImageSourcePropType } from 'react-native';
import SynagoguesIcon from '../assets/icons/Synagogues.png';
import PrayersIcon from '../assets/icons/Prayers.png';
import TorahClassesIcon from '../assets/icons/TorahClasses.png';
import ZmanimIcon from '../assets/icons/Zmanim.png';
import KosherCertificationIcon from '../assets/icons/KosherCertification.png';
import MikvahsIcon from '../assets/icons/Mikvahs.png';
import EventsIcon from '../assets/icons/Events.png';
import EruvIcon from '../assets/icons/Eruv.png';
import GemachIcon from '../assets/icons/Gemach.png';
import MarriageIcon from '../assets/icons/Marriage.png';
import MourningIcon from '../assets/icons/Mourning.png';
import ProfileIcon from '../assets/icons/Profile.png';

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
};
