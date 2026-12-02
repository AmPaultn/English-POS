import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Platform,
  TouchableWithoutFeedback,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  format,
  parseISO,
  isValid,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
} from 'date-fns';
import { Colors } from '../theme';

interface DatePickerFieldProps {
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  label?: string;
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export function DatePickerField({ value, onChange, label }: DatePickerFieldProps) {
  const [open, setOpen] = useState(false);

  const selectedDate = useMemo(() => {
    try {
      const d = parseISO(value);
      return isValid(d) ? d : new Date();
    } catch {
      return new Date();
    }
  }, [value]);

  const [viewMonth, setViewMonth] = useState<Date>(selectedDate);

  const openPicker = () => {
    setViewMonth(selectedDate);
    setOpen(true);
  };

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [viewMonth]);

  const formattedLabel = useMemo(() => {
    try {
      return format(selectedDate, 'MMM d, yyyy');
    } catch {
      return value;
    }
  }, [selectedDate, value]);

  return (
    <View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity
        style={styles.chipButton}
        onPress={openPicker}
        activeOpacity={0.75}
      >
        <Text style={styles.calendarEmoji}>📅</Text>
        <Text style={styles.chipText} numberOfLines={1}>
          {formattedLabel}
        </Text>
        <Ionicons name="chevron-down" size={14} color={Colors.textSecondary} />
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View style={styles.backdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.sheet}>
                <View style={styles.sheetHandle} />
                <View style={styles.headerRow}>
                  <Text style={styles.sheetTitle}>{label || 'Select Date'}</Text>
                  <TouchableOpacity
                    style={styles.todayChip}
                    onPress={() => {
                      const today = new Date();
                      onChange(format(today, 'yyyy-MM-dd'));
                      setOpen(false);
                    }}
                  >
                    <Text style={styles.todayChipText}>Today</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.monthNav}>
                  <TouchableOpacity
                    style={styles.navArrow}
                    onPress={() => setViewMonth(subMonths(viewMonth, 1))}
                  >
                    <Ionicons name="chevron-back" size={18} color={Colors.textPrimary} />
                  </TouchableOpacity>
                  <Text style={styles.monthTitle}>{format(viewMonth, 'MMMM yyyy')}</Text>
                  <TouchableOpacity
                    style={styles.navArrow}
                    onPress={() => setViewMonth(addMonths(viewMonth, 1))}
                  >
                    <Ionicons name="chevron-forward" size={18} color={Colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.weekHeader}>
                  {WEEKDAYS.map((wd) => (
                    <Text key={wd} style={styles.weekDayText}>
                      {wd}
                    </Text>
                  ))}
                </View>

                <View style={styles.daysGrid}>
                  {days.map((day) => {
                    const inMonth = isSameMonth(day, viewMonth);
                    const isSelected = isSameDay(day, selectedDate);
                    const isToday = isSameDay(day, new Date());
                    return (
                      <TouchableOpacity
                        key={day.toISOString()}
                        style={[
                          styles.dayCell,
                          isSelected && styles.dayCellSelected,
                          !isSelected && isToday && styles.dayCellToday,
                        ]}
                        onPress={() => {
                          onChange(format(day, 'yyyy-MM-dd'));
                          setOpen(false);
                        }}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            !inMonth && styles.dayTextOutside,
                            isSelected && styles.dayTextSelected,
                          ]}
                        >
                          {format(day, 'd')}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity style={styles.closeBtn} onPress={() => setOpen(false)}>
                  <Text style={styles.closeBtnText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textPrimary,
    marginBottom: 6,
  },
  chipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgSurfaceSubtle,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    borderWidth: 1,
    borderColor: Colors.bgCardBorder,
  },
  calendarEmoji: {
    fontSize: 14,
    marginRight: 6,
  },
  chipText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 6, 6, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    borderWidth: 1,
    borderColor: Colors.bgCardBorder,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    backgroundColor: Colors.bgSurfaceSubtle,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  todayChip: {
    backgroundColor: Colors.primarySubtle,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  todayChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navArrow: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.bgCanvas,
    borderWidth: 1,
    borderColor: Colors.bgCardBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  weekHeader: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekDayText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
  },
  dayCellSelected: {
    backgroundColor: Colors.primary,
  },
  dayCellToday: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  dayTextOutside: {
    color: Colors.borderMuted,
    fontWeight: '400',
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  closeBtn: {
    marginTop: 14,
    height: 44,
    borderRadius: 10,
    backgroundColor: Colors.bgSurfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
});
