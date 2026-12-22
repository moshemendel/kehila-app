import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { canSeeReports } from '../../services/reports';
import { useManagerAlertsFeed } from '../../context/ManagerAlertsContext';
import { requireManagerAuth } from '../../utils/managerAuth';
import { managesContent, isAdminRole as isAdminRoleOf, managesShutIn, isSuperAdmin } from '../../utils/roles';
import { Colors } from '../../utils/theme';
import { MenuRow, Section, ProfileSubScreen } from '../../components/ProfileParts';
import { tr } from '../../i18n/tr';

/**
 * Every management area the signed-in account may open.
 *
 * These rows used to sit at the top of the profile itself, and for a city admin
 * that was a dozen buttons between the person and their own reminders. Here
 * they have a screen of their own; the profile keeps one "Management" row with
 * the pending-work badge on it.
 */
export default function ProfileManageScreen() {
  const { t } = useTranslation();
  const { appUser } = useAuth();
  const navigation = useNavigation<any>();
  const alerts = useManagerAlertsFeed();

  const role = appUser?.role ?? 'user';
  // A user can hold several roles at once (e.g. gabbai + kosher_manager) — appUser.role
  // is just the single highest-priority one, so gating on it alone would hide every
  // other role they actually hold.
  const roles = appUser?.roles ?? [role];
  // Two flags, not one. The content rows open to a content_admin; the account and
  // city rows do not, which is the entire distinction the role draws.
  const canManageContent = managesContent(appUser);
  const isAdminRole      = isAdminRoleOf(appUser);

  // Gate every entry into the management area behind a biometric / PIN check.
  async function openManage(screen: string, params?: Record<string, unknown>) {
    const ok = await requireManagerAuth();
    if (ok) navigation.navigate(screen, params);
  }

  return (
    <ProfileSubScreen title={t('profile.manage')}>
      <Section>
        {(roles.includes('gabbai') || roles.includes('synagogue_manager') || canManageContent) && (
          <MenuRow icon="business-outline" label={tr("ניהול בית כנסת")} color={Colors.primary}
            onPress={() => openManage('ManageSynagogue')} />
        )}
        {(roles.includes('business_manager') || roles.includes('kosher_manager') || canManageContent) && (
          <MenuRow icon="restaurant-outline" label={tr("ניהול בתי עסק")} color={Colors.kosher}
            onPress={() => openManage('ManageBusiness')} />
        )}
        {(roles.includes('kosher_manager') || roles.includes('mashgiach') || canManageContent) && (
          <MenuRow icon="shield-checkmark-outline" label={tr("ניהול כשרות")} color={Colors.success}
            onPress={() => openManage('ManageKosher')} />
        )}
        {(roles.includes('event_manager') || canManageContent) && (
          <MenuRow icon="megaphone-outline" label={tr("ניהול אירועים והודעות")} color={Colors.events}
            badge={alerts.pendingEvents > 0 ? String(alerts.pendingEvents) : undefined}
            onPress={() => openManage('ManageEvents',
              alerts.pendingEvents > 0 ? { initialTab: 'pending' } : undefined)} />
        )}
        {(roles.includes('mikveh_manager') || roles.includes('mikveh_attendant') || canManageContent) && (
          <MenuRow icon="water-outline" label={tr("ניהול מקוואות")} color={Colors.mikveh}
            onPress={() => openManage('ManageMikveh')} />
        )}
        {canManageContent && (
          <MenuRow icon="gift-outline" label={tr("ניהול גמ\"חים")} color={Colors.gemachDeep}
            badge={alerts.pendingGemachs > 0 ? String(alerts.pendingGemachs) : undefined}
            onPress={() => openManage('ManageGemach',
              alerts.pendingGemachs > 0 ? { initialTab: 'pending' } : undefined)} />
        )}
        {canManageContent && (
          <MenuRow icon="hand-left-outline" label={tr("ניהול גוי של שבת")} color={Colors.goldDeep}
            badge={alerts.pendingShabbatGoys > 0 ? String(alerts.pendingShabbatGoys) : undefined}
            onPress={() => openManage('ManageShabbatGoy')} />
        )}
        {canManageContent && (
          <MenuRow icon="flower-outline" label={tr("מודעות אבל")} color={Colors.textSecondary}
            badge={alerts.pendingShiva > 0 ? String(alerts.pendingShiva) : undefined}
            onPress={() => openManage('ManageShiva')} />
        )}
        {(roles.includes('rabbis_manager') || canManageContent) && (
          <MenuRow icon="chatbubbles-outline" label={tr("רבנים לשאלות בהלכה")} color={Colors.primary}
            onPress={() => openManage('ManageHalachaRabbis')} />
        )}
        {(roles.includes('halacha_rabbi') || roles.includes('rabbis_manager') || !!appUser?.kehilaRabbiId) && (
          <MenuRow icon="file-tray-full-outline" label={tr("תיבת השאלות (שו\"ת)")} color={Colors.primary}
            onPress={() => openManage('ShutInbox')} />
        )}
        {!!appUser?.homeCityId && managesShutIn(appUser, appUser.homeCityId) && (
          <MenuRow icon="calendar-outline" label={tr("הגדרות מדור השו\"ת")} color={Colors.primary}
            onPress={() => openManage('ManageShut')} />
        )}
        {isSuperAdmin(appUser) && (
          <MenuRow icon="globe-outline" label={tr("שו\"ת – צוות הרבנים של קהילה")} color={Colors.primary}
            onPress={() => openManage('ManageShut', { desk: 'kehila' })} />
        )}
        {(roles.includes('eruv_manager') || canManageContent) && (
          <MenuRow icon="shield-outline" label={tr("ניהול עירוב")} color={Colors.goldDeep}
            badge={alerts.eruvReports > 0 ? String(alerts.eruvReports) : undefined}
            onPress={() => openManage('ManageEruv',
              alerts.eruvReports > 0 ? { initialTab: 'reports' } : undefined)} />
        )}
        {isAdminRole && (
          <MenuRow icon="people-outline" label={tr("ניהול משתמשים")} color={Colors.danger}
            onPress={() => openManage('UserManagement')} />
        )}
        {isAdminRole && (
          <MenuRow icon="globe-outline" label={tr("ניהול ערים")} color={Colors.primary}
            onPress={() => openManage('ManageCities')} />
        )}
        {isAdminRole && (
          <MenuRow icon="time-outline" label={tr("ניהול זמני העיר")} color={Colors.goldDeep}
            onPress={() => openManage('ManageZmanim')} />
        )}
        {canSeeReports(appUser) && (
          <MenuRow icon="flag-outline" label={tr("דיווחים על מידע שגוי")} color={Colors.danger}
            badge={alerts.reports > 0 ? String(alerts.reports) : undefined}
            onPress={() => openManage('ManageReports')} />
        )}
      </Section>
    </ProfileSubScreen>
  );
}
