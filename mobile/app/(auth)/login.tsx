import React, { useState } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  StyleSheet, 
  ActivityIndicator, 
  KeyboardAvoidingView, 
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  Modal,
  ScrollView,
  Alert,
  Image
} from 'react-native';
import { useAuth } from '../../src/context/auth-context';
import { useSite } from '../../src/context/site-context';
import { Ionicons } from '@expo/vector-icons';
import { SiteConfig } from '../../src/services/sites';
import { colors } from '../../src/theme';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const { currentSite, switchSite, availableSites, addCustomSite } = useSite();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Site Switcher Modal state
  const [siteModalVisible, setSiteModalVisible] = useState(false);
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customProjectId, setCustomProjectId] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError('Please enter your email and password');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signIn(email.trim(), password);
    } catch (err: any) {
      console.error('Sign-in error:', err);
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password') {
        setError('Invalid email or password');
      } else if (err.code === 'auth/user-not-found') {
        setError('No account found with this email');
      } else {
        setError(err.message || 'Failed to sign in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAddCustomSite = async () => {
    if (!customName.trim() || !customProjectId.trim()) {
      Alert.alert('Required Fields', 'Please enter a Space Name and Firebase Project ID.');
      return;
    }
    const cleanId = customProjectId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const newSite: SiteConfig = {
      id: cleanId,
      name: customName.trim(),
      shortName: customName.trim().split(' ')[0],
      location: 'Custom Location',
      firebaseConfig: {
        apiKey: customApiKey.trim() || currentSite.firebaseConfig.apiKey,
        authDomain: `${cleanId}.firebaseapp.com`,
        projectId: cleanId,
        storageBucket: `${cleanId}.firebasestorage.app`,
        messagingSenderId: currentSite.firebaseConfig.messagingSenderId,
        appId: currentSite.firebaseConfig.appId,
      }
    };
    await addCustomSite(newSite);
    setCustomModalVisible(false);
    setSiteModalVisible(false);
    setCustomName('');
    setCustomProjectId('');
    setCustomApiKey('');
  };

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
        style={styles.container}
      >
        <View style={styles.header}>
          <Image 
            source={require('../../assets/logo.png')} 
            style={styles.logoImage} 
            resizeMode="contain" 
          />
          <Text style={styles.title}>English Center Admin</Text>
          <Text style={styles.subtitle}>POS & Financial Management</Text>
        </View>

        {/* Active Workspace Switcher Button */}
        <TouchableOpacity 
          style={styles.siteBadgeBtn} 
          onPress={() => setSiteModalVisible(true)}
          activeOpacity={0.8}
        >
          <View style={styles.siteBadgeLeft}>
            <Ionicons name="location-sharp" size={16} color="#38bdf8" />
            <Text style={styles.siteBadgeLabel}>Space:</Text>
            <Text style={styles.siteBadgeName} numberOfLines={1}>{currentSite.name}</Text>
          </View>
          <View style={styles.siteSwitchPill}>
            <Text style={styles.siteSwitchText}>Switch</Text>
            <Ionicons name="chevron-forward" size={14} color="#94a3b8" />
          </View>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sign In</Text>

          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color="#ef4444" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Admin Email</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="mail-outline" size={20} color="#94a3b8" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="learn@lancercommunities.com"
                placeholderTextColor="#94a3b8"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="lock-closed-outline" size={20} color="#94a3b8" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor="#94a3b8"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            </View>
          </View>

          <TouchableOpacity 
            style={[styles.button, loading && styles.buttonDisabled]} 
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>Sign In to Dashboard</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.footerText}>
          Target Database: {currentSite.firebaseConfig.projectId}
        </Text>

        {/* Site Selection Modal */}
        <Modal
          visible={siteModalVisible}
          animationType="fade"
          transparent={true}
          onRequestClose={() => setSiteModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.siteModalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Select Workspace</Text>
                <TouchableOpacity onPress={() => setSiteModalVisible(false)}>
                  <Ionicons name="close-circle" size={24} color="#94a3b8" />
                </TouchableOpacity>
              </View>
              <Text style={styles.modalSubtitle}>
                Choose which coworking space database to access:
              </Text>

              <ScrollView style={styles.siteList} showsVerticalScrollIndicator={false}>
                {availableSites.map(site => {
                  const isSelected = site.id === currentSite.id;
                  return (
                    <TouchableOpacity
                      key={site.id}
                      style={[styles.siteOption, isSelected && styles.siteOptionSelected]}
                      onPress={async () => {
                        await switchSite(site.id);
                        setSiteModalVisible(false);
                      }}
                    >
                      <View style={styles.siteOptionInfo}>
                        <Text style={[styles.siteOptionName, isSelected && styles.textSelected]}>
                          {site.name}
                        </Text>
                        <Text style={styles.siteOptionLocation}>
                          {site.location} • {site.firebaseConfig.projectId}
                        </Text>
                      </View>
                      {isSelected ? (
                        <Ionicons name="checkmark-circle" size={22} color="#38bdf8" />
                      ) : (
                        <Ionicons name="radio-button-off" size={22} color="#475569" />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TouchableOpacity 
                style={styles.addCustomBtn}
                onPress={() => setCustomModalVisible(true)}
              >
                <Ionicons name="add-circle-outline" size={18} color="#38bdf8" />
                <Text style={styles.addCustomBtnText}>Add Another Space...</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Add Custom Site Modal */}
        <Modal
          visible={customModalVisible}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setCustomModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.siteModalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Add Custom Space</Text>
                <TouchableOpacity onPress={() => setCustomModalVisible(false)}>
                  <Ionicons name="close-circle" size={24} color="#94a3b8" />
                </TouchableOpacity>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Space Name *</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. Downtown Branch"
                  placeholderTextColor="#64748b"
                  value={customName}
                  onChangeText={setCustomName}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Firebase Project ID *</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. sousse-space"
                  placeholderTextColor="#64748b"
                  autoCapitalize="none"
                  value={customProjectId}
                  onChangeText={setCustomProjectId}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Firebase API Key (Optional)</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Leave empty to use default"
                  placeholderTextColor="#64748b"
                  autoCapitalize="none"
                  value={customApiKey}
                  onChangeText={setCustomApiKey}
                />
              </View>

              <TouchableOpacity 
                style={styles.saveCustomBtn}
                onPress={handleAddCustomSite}
              >
                <Text style={styles.saveCustomBtnText}>Save & Connect Space</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    padding: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoImage: {
    width: 80,
    height: 80,
    borderRadius: 20,
    marginBottom: 12,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.2)',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
  },
  siteBadgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  siteBadgeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  siteBadgeLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    marginLeft: 6,
    marginRight: 4,
    fontWeight: '600',
  },
  siteBadgeName: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '700',
    flex: 1,
  },
  siteSwitchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  siteSwitchText: {
    fontSize: 11,
    color: '#38bdf8',
    fontWeight: '700',
    marginRight: 2,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 8,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 16,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 13,
    marginLeft: 8,
    flex: 1,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: 12,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    height: 46,
    color: colors.textPrimary,
    fontSize: 15,
  },
  modalInput: {
    backgroundColor: colors.bgCanvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    color: colors.textPrimary,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 14,
  },
  button: {
    backgroundColor: '#2563eb',
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  footerText: {
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 24,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  siteModalContent: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 16,
  },
  siteList: {
    maxHeight: 240,
  },
  siteOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgCanvas,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  siteOptionSelected: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.05)',
  },
  siteOptionInfo: {
    flex: 1,
    marginRight: 10,
  },
  siteOptionName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  textSelected: {
    color: '#38bdf8',
  },
  siteOptionLocation: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  addCustomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#334155',
    marginTop: 10,
  },
  addCustomBtnText: {
    color: '#38bdf8',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  saveCustomBtn: {
    backgroundColor: '#2563eb',
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  saveCustomBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
});
