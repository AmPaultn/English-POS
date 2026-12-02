import { Staff, ScheduleEntry, ShiftAssignment, ShiftType } from './types';
import { eachDayOfInterval, format, endOfDay } from 'date-fns';

/**
 * Calculate worked minutes for a staff member over a date range.
 * Priority order for hours per day:
 *   1. Recurring ShiftAssignment (e.g. "Early shift Mon-Fri")
 *   2. Staff recurringSchedule fallback (old system)
 * Exceptions (missed_day, half_day, request_off) adjust the total downward.
 */
export function calculateWorkedMinutes(
  staff: Staff,
  scheduleEntries: ScheduleEntry[], // all schedule entries for this staff member
  startDate: Date,
  endDate: Date,
  shiftAssignments: ShiftAssignment[] = [],
  shiftTypes: ShiftType[] = []
): number {
  let totalMinutes = 0;
  const today = endOfDay(new Date());
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  for (const day of days) {
    // Only count past and today
    if (day > today) continue;

    const dayName = format(day, 'EEEE').toLowerCase();
    const dayString = format(day, 'yyyy-MM-dd');

    let expectedMinutes = 0;

    // ── 1. Check for a recurring shift assignment active on this day ──
    const recurringAssignment = shiftAssignments.find(a => {
      const activeOnDay = a.activeDays.includes(dayName);
      const afterStart = a.startDate <= dayString;
      const beforeEnd = !a.endDate || a.endDate >= dayString;
      return activeOnDay && afterStart && beforeEnd;
    });

    if (recurringAssignment) {
      const shiftType = shiftTypes.find(st => st.id === recurringAssignment.shiftTypeId);
      if (shiftType) {
        expectedMinutes = shiftMinutes(shiftType.startTime, shiftType.endTime);
      }
    } else if (staff.recurringSchedule) {
      // ── 2. Fall back to staff-level recurring schedule ──
      const daySchedule = staff.recurringSchedule[dayName as keyof typeof staff.recurringSchedule];
      if (daySchedule?.isWorking && daySchedule.startTime && daySchedule.endTime) {
        expectedMinutes = shiftMinutes(daySchedule.startTime, daySchedule.endTime);
      }
    }

    if (expectedMinutes <= 0) continue;

    // ── 3. Apply one-off custom shift override for this specific date ──
    const oneOffShift = scheduleEntries.find(
      e => e.date === dayString && e.type === 'shift' && e.shiftTypeId && e.startTime && e.endTime
    );
    if (oneOffShift?.startTime && oneOffShift?.endTime) {
      expectedMinutes = shiftMinutes(oneOffShift.startTime, oneOffShift.endTime);
    }

    // ── 4. Apply exceptions ──
    const exception = scheduleEntries.find(
      e => e.date === dayString && ['missed_day', 'half_day', 'request_off'].includes(e.type)
    );
    if (exception) {
      if (exception.type === 'missed_day') {
        expectedMinutes = 0;
      } else if (exception.type === 'half_day') {
        expectedMinutes = Math.floor(expectedMinutes / 2);
      } else if (exception.type === 'request_off' && exception.status === 'approved') {
        expectedMinutes = 0;
      }
    }
    
    // ── 5. Add/Subtract adjustments (overtime, late arrivals, etc.) ──
    const adjustmentEntries = scheduleEntries.filter(
      e => e.date === dayString && (e.type === 'extra_hours' || e.type === 'late_early') && e.duration
    );
    const adjustmentMinutes = adjustmentEntries.reduce((sum, e) => {
      if (e.type === 'extra_hours') return sum + (e.duration || 0);
      if (e.type === 'late_early') return sum - (e.duration || 0);
      return sum;
    }, 0);
    
    totalMinutes += expectedMinutes + adjustmentMinutes;
  }

  return totalMinutes;
}

function shiftMinutes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  return (eh * 60 + em) - (sh * 60 + sm);
}

export function formatMinutesToHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return `${hours}h ${remaining}m`;
}

export function calculateOvertime(totalMinutes: number, thresholdHours: number): number {
  const threshold = thresholdHours * 60;
  return totalMinutes > threshold ? totalMinutes - threshold : 0;
}
