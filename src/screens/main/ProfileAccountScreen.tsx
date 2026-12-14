import React, { useState } from 'react';
import { View, LayoutAnimation } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { AppAlert as Alert } from '../../components/AppAlert';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { City } from '../../types';
import { Colors, Spacing } from '../../utils/theme';
import AvatarPicker from '../../components/AvatarPicker';
import GenderPicker from '../../components/GenderPicker';
import { avatarFor, avatarsFor } from '../../utils/avatars';
import CityPicker from '../../components/CityPicker';
import { MenuRow, Section, ProfileSubScreen } from '../../components/ProfileParts';

/**
 * The account itself: the personal details a person can edit, the city their
 * alerts follow, and — last, on its own — deleting the account.
 */
export default function ProfileAccountScreen() {
  const { t } = useTranslation();
  const { appUser, isGuest, isDemo, updateHomeCity, updateGender, updateAvatar } = useAuth();
  const navigation = useNavigation<any>();
  const [homeCityPickerOpen, setHomeCityPickerOpen] = useState(false);

  const role = appUser?.role ?? 'user';
  const cityId = useCityId();
  const homeCityId = appUser?.homeCityId ?? cityId;
  const { city: homeCity } = useCity(homeCityId);

  const GENDER_LABEL = { male: t('profile.genderMale'), female: t('profile.genderFemale'), any: t('profile.genderAny') } as const;
  const [avatarsOpen, setAvatarsOpen] = useState(false);
  const [genderOpen, setGenderOpen] = useState(false);
  function toggleGender() {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setGenderOpen((open) => !open);
  }
  function toggleAvatars() {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAvatarsOpen((open) => !open);
  }

  function openHomeCityPicker() {
    if (role === 'city_admin') {
      Alert.alert(t('profile.cityAdminLockTitle'), t('profile.cityAdminLockBody'));
      return;
    }
    setHomeCityPickerOpen(true);
  }

  function handleSelectHomeCity(c: City) {
    if (c.id === homeCityId) return;
    const oldName = homeCity?.name ?? t('profile.currentCity');
    Alert.alert(
      t('profile.homeCityChangeTitle'),
      t('profile.homeCityChangeBody', { old: oldName, new: c.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.homeCityChangeBtn'), onPress: () => updateHomeCity(c.id) },
      ],
    );
  }

  return (
    <ProfileSubScreen title={t('profile.account')}>
      <Section>
        <MenuRow
          icon="person-outline"
          label={t('profile.personal')}
          onPress={toggleGender}
          expanded={genderOpen}
          badge={appUser?.gender ? GENDER_LABEL[appUser.gender] : t('common.notSet')}
        />
        {genderOpen && (
          <View style={{ padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
            <GenderPicker value={appUser?.gender} onChange={(g) => updateGender(g).catch(() => {})} />
          </View>
        )}
        {avatarsFor(appUser?.gender).length > 0 && (
          <>
            <MenuRow
              icon="happy-outline"
              label={t('profile.avatarTitle')}
              onPress={toggleAvatars}
              expanded={avatarsOpen}
              preview={avatarFor(appUser)}
            />
            {avatarsOpen && (
              <View style={{ padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
                <AvatarPicker
                  gender={appUser?.gender}
                  value={appUser?.avatar}
                  onChange={(key) => updateAvatar(key).catch(() => {})}
                />
              </View>
            )}
          </>
        )}
        <MenuRow
          icon="home-outline"
          label={t('profile.homeCity')}
          hint={t('profile.homeCityHint')}
          onPress={openHomeCityPicker}
          badge={homeCity?.name ?? '…'}
        />
      </Section>

      <CityPicker
        visible={homeCityPickerOpen}
        selectedCityId={homeCityId}
        title={t('profile.homeCity')}
        hint={t('profile.homeCityHint')}
        onSelect={handleSelectHomeCity}
        onClose={() => setHomeCityPickerOpen(false)}
      />

      {/* Play requires an in-app deletion path for any app offering sign-up, and
          requires it to be findable. It sits on the account screen, one tap from
          the profile, apart from the everyday rows. Guests and demo have no
          account to delete. */}
      {!isGuest && !isDemo && (
        <Section>
          <MenuRow icon="trash-outline" label={t('profile.deleteAccount')} color={Colors.danger}
            onPress={() => navigation.navigate('DeleteAccount')} />
        </Section>
      )}
    </ProfileSubScreen>
  );
}
