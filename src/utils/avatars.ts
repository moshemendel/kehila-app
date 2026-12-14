import type { ImageSourcePropType } from 'react-native';
import type { AppUser, Gender } from '../types';
import Profile from '../assets/icons/Profile.png';
import ManGold from '../assets/icons/ProfileMan.png';
import ManBlue from '../assets/icons/ProfileManBlue.png';
import ManNavy from '../assets/icons/ProfileManNavy.png';
import ManGray from '../assets/icons/ProfileManGray.png';
import ManShortBeard from '../assets/icons/ProfileManShortBeard.png';
import ManShortBeardBlue from '../assets/icons/ProfileManShortBeardBlue.png';
import ManShortBeardNavy from '../assets/icons/ProfileManShortBeardNavy.png';
import ManShortBeardGray from '../assets/icons/ProfileManShortBeardGray.png';
import ManLongBeard from '../assets/icons/ProfileManLongBeard.png';
import ManLongBeardBlue from '../assets/icons/ProfileManLongBeardBlue.png';
import ManLongBeardNavy from '../assets/icons/ProfileManLongBeardNavy.png';
import ManLongBeardGray from '../assets/icons/ProfileManLongBeardGray.png';
import ScarfWhite from '../assets/icons/ProfileWomanScarf.png';
import ScarfBlue from '../assets/icons/ProfileWomanScarfBlue.png';
import ScarfWine from '../assets/icons/ProfileWomanScarfWine.png';
import HairWhite from '../assets/icons/ProfileWoman.png';
import HairBrown from '../assets/icons/ProfileWomanBrown.png';
import HairBlond from '../assets/icons/ProfileWomanBlond.png';

interface Avatar { key: string; icon: ImageSourcePropType }

/** The drawings on offer for each answer; the first is what someone who never chose gets. */
const AVATARS: Partial<Record<Gender, Avatar[]>> = {
  male: [
    { key: 'man-gold', icon: ManGold },
    { key: 'man-blue', icon: ManBlue },
    { key: 'man-navy', icon: ManNavy },
    { key: 'man-gray', icon: ManGray },
    { key: 'man-short-beard-gold', icon: ManShortBeard },
    { key: 'man-short-beard-blue', icon: ManShortBeardBlue },
    { key: 'man-short-beard-navy', icon: ManShortBeardNavy },
    { key: 'man-short-beard-gray', icon: ManShortBeardGray },
    { key: 'man-long-beard-gold', icon: ManLongBeard },
    { key: 'man-long-beard-blue', icon: ManLongBeardBlue },
    { key: 'man-long-beard-navy', icon: ManLongBeardNavy },
    { key: 'man-long-beard-gray', icon: ManLongBeardGray },
  ],
  female: [
    { key: 'scarf-white', icon: ScarfWhite },
    { key: 'scarf-blue', icon: ScarfBlue },
    { key: 'scarf-wine', icon: ScarfWine },
    { key: 'hair-white', icon: HairWhite },
    { key: 'hair-brown', icon: HairBrown },
    { key: 'hair-blond', icon: HairBlond },
  ],
};

export function avatarsFor(gender?: Gender | null): Avatar[] {
  return (gender && AVATARS[gender]) || [];
}

/** The person's own drawing; the plain one for guests and anyone who did not say. */
export function avatarFor(user?: Pick<AppUser, 'gender' | 'avatar'> | null): ImageSourcePropType {
  const options = avatarsFor(user?.gender);
  // A key kept from before the answer changed simply does not match.
  return (options.find((a) => a.key === user?.avatar) ?? options[0])?.icon ?? Profile;
}
