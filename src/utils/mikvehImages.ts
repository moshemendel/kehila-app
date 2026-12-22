import type { ImageSourcePropType } from 'react-native';
import type { Mikveh, MikvehAudience } from '../types';
import { mikvehAudiences } from './mikveh';

/** The drawn icon of each kind of mikveh; 'all' is the section's own icon. */
export const MIKVEH_IMAGE: Record<MikvehAudience | 'all', ImageSourcePropType> = {
  women: require('../../assets/images/mikveh/women.png'),
  men: require('../../assets/images/mikveh/men.png'),
  kelim: require('../../assets/images/mikveh/kelim.png'),
  all: require('../assets/icons/Mikvahs.png'),
};

/** The drawn icon for one mikveh: its single audience, or the general one when it serves several. */
export function mikvehImage(m: Pick<Mikveh, 'type' | 'audiences'>): ImageSourcePropType {
  const a = mikvehAudiences(m);
  return a.length === 1 ? MIKVEH_IMAGE[a[0]] : MIKVEH_IMAGE.all;
}
