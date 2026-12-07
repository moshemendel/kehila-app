import React, { useState } from 'react';
import { AppAlert as Alert } from './AppAlert';
import SelectSheet from './SelectSheet';
import { tr } from '../i18n/tr';

// The neighborhood dropdown: SelectSheet plus adding a new name from the search box.
interface Props {
  visible: boolean;
  options: string[];
  selected?: string;
  canAdd: boolean;
  onSelect: (name: string | undefined) => void;
  onAddNew: (name: string) => Promise<boolean>;
  onClose: () => void;
}

export default function NeighborhoodPickerModal({
  visible, options, selected, canAdd, onSelect, onAddNew, onClose,
}: Props) {
  const [saving, setSaving] = useState(false);

  async function handleAddNew(name: string) {
    if (!name || saving) return;
    setSaving(true);
    try {
      const ok = await onAddNew(name);
      if (ok) {
        onSelect(name);
        onClose();
      } else {
        Alert.alert(tr("שגיאה"), tr("שכונה זו כבר קיימת ברשימה"));
      }
    } catch (e: any) {
      Alert.alert(tr("שגיאה"), e?.message ?? tr("שגיאה בהוספת שכונה"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SelectSheet
      visible={visible}
      title={tr("בחר שכונה")}
      options={options}
      selected={selected ? [selected] : []}
      onSelect={onSelect}
      onClear={() => onSelect(undefined)}
      onClose={onClose}
      addRow={canAdd ? {
        label: (q) => `${tr("הוסף שכונה \"")}${q}"`,
        onPress: handleAddNew,
        onlyForNewQuery: true,
        disabled: saving,
      } : undefined}
      searchPlaceholder={canAdd ? tr("חיפוש / הוספת שכונה...") : tr("חיפוש...")}
      emptyText={tr("אין עדיין שכונות מוגדרות")}
      noMatchText={(query) => tr("לא נמצאה שכונה בשם \"{{query}}\"", { query })}
    />
  );
}
