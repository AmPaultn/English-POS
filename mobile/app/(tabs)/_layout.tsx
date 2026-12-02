import React, { useState } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, TouchableOpacity, Text, View, StyleSheet, Modal, ScrollView, TouchableWithoutFeedback } from 'react-native';
import { useSite } from '../../src/context/site-context';
import { Colors } from '../../src/theme';

export default function TabLayout() {
  const { currentSite, availableSites, switchSite } = useSite();
  const [modalVisible, setModalVisible] = useState(false);

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: true,
          headerStyle: {
            backgroundColor: Colors.bgCanvas,
          },
          headerTitleStyle: {
            fontWeight: '800',
            color: Colors.textPrimary,
            fontSize: 22,
          },
          headerShadowVisible: false,
          headerRight: () => (
            <TouchableOpacity 
              style={styles.headerSitePill} 
              onPress={() => setModalVisible(true)}
              activeOpacity={0.8}
            >
              <Text style={styles.headerPinIcon}>📍</Text>
              <Text style={styles.headerSiteText}>{currentSite.shortName || currentSite.name}</Text>
              <Ionicons name="chevron-down" size={12} color="#FFFFFF" style={{ marginLeft: 2 }} />
            </TouchableOpacity>
          ),
          tabBarStyle: {
            backgroundColor: '#FFFFFF',
            borderTopColor: Colors.bgCardBorder,
            borderTopWidth: 1,
            height: Platform.OS === 'ios' ? 88 : 64,
            paddingBottom: Platform.OS === 'ios' ? 28 : 10,
            paddingTop: 8,
          },
          tabBarActiveTintColor: Colors.primary,
          tabBarInactiveTintColor: Colors.textSecondary,
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Dashboard',
            tabBarLabel: 'Dashboard',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="stats-chart" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="sales"
          options={{
            title: 'POS & Cashbox',
            tabBarLabel: 'POS & Cash',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="cart" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="expenses"
          options={{
            title: 'Expenses',
            tabBarLabel: 'Expenses',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="wallet" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="invoices"
          options={{
            title: 'Invoices',
            tabBarLabel: 'Invoices',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="document-text" size={size} color={color} />
            ),
          }}
        />
      </Tabs>

      {/* In-App Workspace Switcher Bottom Sheet */}
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setModalVisible(false)}>
          <View style={styles.backdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.modalContent}>
                <View style={styles.sheetHandle} />
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Active Workspace</Text>
                  <TouchableOpacity onPress={() => setModalVisible(false)}>
                    <Ionicons name="close-circle" size={24} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.modalSub}>
                  Switch between your connected locations:
                </Text>

                <ScrollView style={{ maxHeight: 340 }}>
                  {availableSites.map((site) => {
                    const isSelected = site.id === currentSite.id;
                    return (
                      <TouchableOpacity
                        key={site.id}
                        style={[styles.siteItem, isSelected && styles.siteItemSelected]}
                        onPress={async () => {
                          await switchSite(site.id);
                          setModalVisible(false);
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.siteName, isSelected && styles.siteNameSelected]}>
                            {site.name}
                          </Text>
                          <Text style={styles.siteMeta}>{site.location} • {site.firebaseConfig.projectId}</Text>
                        </View>
                        {isSelected && (
                          <Ionicons name="checkmark-circle" size={22} color={Colors.primary} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  headerSitePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgHeroDark,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
    marginRight: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  headerPinIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  headerSiteText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginRight: 4,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 6, 6, 0.45)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    borderWidth: 1,
    borderColor: Colors.bgCardBorder,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    backgroundColor: Colors.bgSurfaceSubtle,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  modalSub: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
    marginBottom: 16,
  },
  siteItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 56,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.bgCardBorder,
  },
  siteItemSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.bgSurfaceSubtle,
  },
  siteName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  siteNameSelected: {
    color: Colors.primary,
  },
  siteMeta: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});
