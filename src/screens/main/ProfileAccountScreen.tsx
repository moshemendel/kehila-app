import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { AppAlert as Alert } from '../../components/AppAlert';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { City } from '../../types';
import { Colors } from '../../utils/theme';
import CityPicker from '../../components/CityPicker';
import { MenuRow, Section, ProfileSubScreen } from '../../components/ProfileParts';

/**
 * The account itself: the personal details a person can edit, the city their
 * alerts follow, and — last, on its own — deleting the account.
 */
export default function ProfileAccountScreen() {
  const { t } = useTranslation();
  const { appUser, isGuest, isDemo, updateHomeCity, updateGender } = useAuth();
  const navigation = useNavigation<any>();
  const [homeCityPickerOpen, setHomeCityPickerOpen] = useState(false);

  const role = appUser?.role ?? 'user';
  const cityId = useCityId();
  const homeCityId = appUser?.homeCityId ?? cityId;
  const { city: homeCity } = useCity(homeCityId);

  const GENDER_LABEL = { male: t('profile.genderMale'), female: t('profile.genderFemale'), any: t('profile.genderAny') } as const;
  function openGenderChoice() {
    Alert.alert(t('profile.genderTitle'), t('profile.genderBody'), [
      { text: GENDER_LABEL.male,   onPress: () => updateGender('male').catch(() => {}) },
      { text: GENDER_LABEL.female, onPress: () => updateGender('female').catch(() => {}) },
      { text: GENDER_LABEL.any,    onPress: () => updateGender('any').catch(() => {}) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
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
          onPress={openGenderChoice}
          badge={appUser?.gender ? GENDER_LABEL[appUser.gender] : t('common.notSet')}
        />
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
