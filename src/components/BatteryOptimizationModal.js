import React from 'react';
import {
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const OEM_STEPS = [
  {
    brand: 'Xiaomi / Redmi / POCO (MIUI / HyperOS)',
    steps:
      'Settings -> Apps -> Manage apps -> Bus Driver -> Battery saver -> Select "No restrictions". Also enable "Autostart".',
  },
  {
    brand: 'Vivo / iQOO (Funtouch OS)',
    steps:
      'Settings -> Battery -> Background power consumption management -> Bus Driver -> Select "High background power usage".',
  },
  {
    brand: 'Oppo / Realme / OnePlus (ColorOS / Realme UI)',
    steps:
      'Settings -> App management -> Bus Driver -> Battery usage -> Enable "Allow background activity" and "Allow foreground activity".',
  },
  {
    brand: 'Location Permission (All Android Phones)',
    steps:
      'Permissions -> Location -> Select "Allow all the time" so GPS continues when the screen is locked.',
  },
];

export default function BatteryOptimizationModal({ visible, onClose }) {
  const handleOpenSettings = () => {
    Linking.openSettings().catch(() => {});
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Keep GPS Running When Locked</Text>
          <Text style={styles.subtitle}>
            Some Android phones stop background GPS to save battery. Disable battery restrictions
            for Bus Driver before starting a trip:
          </Text>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {OEM_STEPS.map((item) => (
              <View key={item.brand} style={styles.oemBox}>
                <Text style={styles.oemBrand}>{item.brand}</Text>
                <Text style={styles.oemText}>{item.steps}</Text>
              </View>
            ))}
          </ScrollView>

          {Platform.OS === 'android' && (
            <TouchableOpacity
              style={styles.settingsBtn}
              onPress={handleOpenSettings}
              activeOpacity={0.85}
            >
              <Text style={styles.settingsBtnText}>OPEN ANDROID APP SETTINGS</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.85}>
            <Text style={styles.closeBtnText}>GOT IT</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    maxHeight: '85%',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    marginBottom: 14,
  },
  list: {
    marginBottom: 16,
  },
  oemBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  oemBrand: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  oemText: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },
  settingsBtn: {
    backgroundColor: '#1D4ED8',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  settingsBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  closeBtn: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  closeBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
