import React from 'react';
import { Text, StyleSheet, TextStyle, StyleProp } from 'react-native';
import { Colors } from '../theme';

interface FormattedCurrencyProps {
  amount: number | string;
  currencyCode?: string;
  style?: StyleProp<TextStyle>;
  integerStyle?: StyleProp<TextStyle>;
  fractionStyle?: StyleProp<TextStyle>;
  negative?: boolean;
}

export function FormattedCurrency({
  amount,
  currencyCode = 'TND',
  style,
  integerStyle,
  fractionStyle,
  negative,
}: FormattedCurrencyProps) {
  const numericAmount = typeof amount === 'number' ? amount : parseFloat(amount) || 0;
  const isNegative = negative !== undefined ? negative : numericAmount < 0;
  const absAmount = Math.abs(numericAmount);
  
  const decimals = currencyCode === 'TND' ? 3 : 2;
  const fixedStr = absAmount.toFixed(decimals);
  const [intPart, fracPart] = fixedStr.split('.');

  // Formatted integer with thousands separators
  const formattedInt = Number(intPart).toLocaleString('en-US');

  return (
    <Text style={[styles.root, style]}>
      {isNegative ? '-' : ''}
      <Text style={[styles.integer, integerStyle]}>{formattedInt}</Text>
      <Text style={[styles.fraction, fractionStyle]}>
        .{fracPart} {currencyCode}
      </Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  root: {
    fontVariant: ['tabular-nums'],
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  integer: {
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  fraction: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
});
