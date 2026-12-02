import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Image,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
  Keyboard,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import { colors } from '../theme';

interface ReceiptScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScanComplete: (pdfUri: string, pageCount: number, previewUri: string) => void;
}

export function ReceiptScannerModal({ visible, onClose, onScanComplete }: ReceiptScannerModalProps) {
  const [pages, setPages] = useState<string[]>([]);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [isCompiling, setIsCompiling] = useState(false);

  const handleCapturePhoto = async () => {
    Keyboard.dismiss();
    await new Promise(resolve => setTimeout(resolve, 200));
    try {
      let perm = await ImagePicker.getCameraPermissionsAsync();
      if (!perm.granted) {
        perm = await ImagePicker.requestCameraPermissionsAsync();
      }
      if (!perm.granted) {
        Alert.alert(
          'Camera Permission Denied',
          'Camera access is required to scan receipt pages. Please enable camera access in your device settings.'
        );
        return;
      }

      let timer: any = null;
      if (Platform.OS === 'android') {
        timer = setTimeout(() => {
          Linking.openURL('englishcenterpos://').catch(() => {});
        }, 350);
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });

      if (timer) clearTimeout(timer);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const newUri = result.assets[0].uri;
        setPages(prev => [...prev, newUri]);
        setActivePageIndex(pages.length);
      }
    } catch (err: any) {
      console.error('Receipt scanner camera failed:', err);
      Alert.alert(
        'Camera Error',
        `Could not open camera (${err.message || 'Device camera unavailable'}). You can pick pages from your Gallery instead.`
      );
    }
  };

  const handlePickFromGallery = async () => {
    Keyboard.dismiss();
    await new Promise(resolve => setTimeout(resolve, 150));
    try {
      let perm = await ImagePicker.getMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      }
      if (!perm.granted) {
        Alert.alert(
          'Photo Library Permission Denied',
          'Photo library access is required to select receipts. Please enable access in your device settings.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const newUris = result.assets.map(a => a.uri);
        setPages(prev => [...prev, ...newUris]);
        setActivePageIndex(pages.length);
      }
    } catch (err: any) {
      console.error('Gallery picker failed:', err);
      Alert.alert('Gallery Error', `Could not open photo library: ${err.message || 'Unknown error'}`);
    }
  };

  const handleDeleteActivePage = () => {
    if (pages.length === 0) return;
    setPages(prev => prev.filter((_, idx) => idx !== activePageIndex));
    setActivePageIndex(prev => Math.max(0, prev - 1));
  };

  const handleCompilePdf = async () => {
    if (pages.length === 0) {
      Alert.alert('No Pages', 'Please take at least one photo of your receipt.');
      return;
    }

    setIsCompiling(true);
    try {
      const pagesHtml = pages
        .map(
          (uri, idx) => `
        <div style="page-break-after: ${idx < pages.length - 1 ? 'always' : 'auto'}; width: 100%; min-height: 98vh; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 20px; box-sizing: border-box;">
          <img src="${uri}" style="max-width: 95%; max-height: 90vh; object-fit: contain; border-radius: 8px; box-shadow: 0 4px 10px rgba(0,0,0,0.1);" />
          <div style="font-family: -apple-system, sans-serif; font-size: 11px; color: #5C5D5C; margin-top: 12px; letter-spacing: 0.5px;">
            RECEIPT PAGE ${idx + 1} OF ${pages.length} • EXPENSE AUDIT
          </div>
        </div>
      `
        )
        .join('');

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
              @page { size: A4 portrait; margin: 0; }
              body { margin: 0; padding: 0; background: #ffffff; }
            </style>
          </head>
          <body>
            ${pagesHtml}
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({
        html,
        width: 595,
        height: 842,
        base64: false,
      });

      onScanComplete(uri, pages.length, pages[0]);
      setPages([]);
      setActivePageIndex(0);
      onClose();
    } catch (err: any) {
      console.error('Failed to compile receipt PDF:', err);
      Alert.alert('Scan Error', 'Could not compile receipt into PDF.');
    } finally {
      setIsCompiling(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.scannerContainer}>
          <View style={styles.sheetGrabber} />
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Receipt Scanner</Text>
              <Text style={styles.subtitle}>
                {pages.length === 0
                  ? 'Capture pages to compile a multi-page PDF receipt'
                  : `${pages.length} page(s) scanned`}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={isCompiling} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close-circle" size={28} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.previewBox}>
            {pages.length > 0 && pages[activePageIndex] ? (
              <View style={styles.imageContainer}>
                <Image
                  source={{ uri: pages[activePageIndex] }}
                  style={styles.largePreview}
                  resizeMode="contain"
                />
                <View style={styles.pageBadge}>
                  <Text style={styles.pageBadgeText}>
                    Page {activePageIndex + 1} of {pages.length}
                  </Text>
                </View>
                <TouchableOpacity style={styles.deletePageBtn} onPress={handleDeleteActivePage}>
                  <Ionicons name="trash-outline" size={15} color="#ffffff" />
                  <Text style={styles.deletePageText}>Delete</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="scan-outline" size={38} color={colors.primary} />
                </View>
                <Text style={styles.emptyPrompt}>No pages added yet</Text>
                <Text style={styles.emptySub}>Capture receipts or invoices to convert to PDF</Text>
              </View>
            )}
          </View>

          {pages.length > 0 && (
            <View style={styles.stripContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {pages.map((uri, idx) => {
                  const isActive = idx === activePageIndex;
                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.thumbCard, isActive && styles.thumbCardActive]}
                      onPress={() => setActivePageIndex(idx)}
                    >
                      <Image source={{ uri }} style={styles.thumbImage} />
                      <View style={[styles.thumbNumber, isActive && styles.thumbNumberActive]}>
                        <Text style={styles.thumbNumberText}>{idx + 1}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}

                <TouchableOpacity style={styles.addPagePill} onPress={handleCapturePhoto}>
                  <Ionicons name="add" size={20} color={colors.primary} />
                  <Text style={styles.addPageText}>Add Page</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}

          <View style={styles.actionsRow}>
            {pages.length === 0 ? (
              <>
                <TouchableOpacity style={[styles.btn, styles.cameraBtn]} onPress={handleCapturePhoto}>
                  <Ionicons name="camera" size={20} color="#ffffff" />
                  <Text style={styles.btnText}>Take Photo</Text>
                </TouchableOpacity>

                <TouchableOpacity style={[styles.btn, styles.galleryBtn]} onPress={handlePickFromGallery}>
                  <Ionicons name="images-outline" size={20} color={colors.primary} />
                  <Text style={[styles.btnText, { color: colors.primary }]}>From Gallery</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  style={[styles.btn, styles.addMoreBtn]}
                  onPress={handleCapturePhoto}
                  disabled={isCompiling}
                >
                  <Ionicons name="camera-outline" size={18} color={colors.textPrimary} />
                  <Text style={[styles.btnText, { color: colors.textPrimary }]}>+ Add Page</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.btn, styles.compileBtn, isCompiling && { opacity: 0.6 }]}
                  onPress={handleCompilePdf}
                  disabled={isCompiling}
                >
                  {isCompiling ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <>
                      <Ionicons name="document-text" size={18} color="#ffffff" />
                      <Text style={styles.btnText}>Compile PDF ({pages.length}p)</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 6, 6, 0.55)',
    justifyContent: 'flex-end',
  },
  scannerContainer: {
    backgroundColor: colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 32 : 20,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
    maxHeight: '92%',
  },
  sheetGrabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderSubtle,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  previewBox: {
    height: 310,
    backgroundColor: colors.bgCanvas,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageContainer: {
    width: '100%',
    height: '100%',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  largePreview: {
    width: '94%',
    height: '92%',
  },
  pageBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: colors.bgHeroDark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pageBadgeText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  deletePageBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.statusDangerText,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  deletePageText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
  emptyState: {
    alignItems: 'center',
    padding: 24,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyPrompt: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  stripContainer: {
    marginTop: 12,
    paddingVertical: 4,
  },
  thumbCard: {
    width: 60,
    height: 74,
    borderRadius: 10,
    marginRight: 8,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbCardActive: {
    borderColor: colors.primary,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbNumber: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: colors.bgHeroDark,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbNumberActive: {
    backgroundColor: colors.primary,
  },
  thumbNumberText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  addPagePill: {
    width: 64,
    height: 74,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
  },
  addPageText: {
    fontSize: 10,
    color: colors.primary,
    fontWeight: '700',
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  btn: {
    flex: 0.48,
    height: 50,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBtn: {
    backgroundColor: colors.primary,
  },
  galleryBtn: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  addMoreBtn: {
    backgroundColor: colors.bgSurfaceSubtle,
  },
  compileBtn: {
    backgroundColor: colors.statusPaidText,
  },
  btnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
});
