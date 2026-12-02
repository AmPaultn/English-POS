use chrono::{DateTime, Duration, Local, TimeZone, Utc};
use rand::Rng;
use std::io::Write;
use std::process::Command;
use uuid::Uuid;

use crate::models::{
    BusinessSettings, CartItem, ExistingMemberUpdatePayload, Member, NewGuestMemberPayload,
    PassClassification, Product, QueuedSalePayload, SaleRecord, StockDeduction,
};
use crate::sites::format_currency;

const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";

pub fn generate_wifi_code() -> String {
    let mut rng = rand::thread_rng();
    let mut out = String::with_capacity(6);
    for _ in 0..6 {
        let idx = rng.gen_range(0..CODE_ALPHABET.len());
        out.push(CODE_ALPHABET[idx] as char);
    }
    out
}

pub fn generate_firestore_id() -> String {
    let hex = Uuid::new_v4().simple().to_string();
    hex.chars().take(20).collect()
}

pub fn calculate_points_earned(final_amount: f64, discount_amount: f64) -> f64 {
    if discount_amount > 0.0 || final_amount <= 0.0 {
        0.0
    } else {
        (final_amount * 0.05 * 1000.0).round() / 1000.0
    }
}

/// Parses hourly pass durations such as `"5h"`, `"2 hours"`, `"1.5 hrs"`, `"Five Hour Pass"`.
pub fn parse_hourly_pass_duration(pass_name: &str, explicit_hours: Option<f64>) -> Option<f64> {
    if let Some(h) = explicit_hours {
        if h > 0.0 {
            return Some(h);
        }
    }

    let lower = pass_name.to_lowercase();
    let tokens: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|t| !t.is_empty())
        .collect();

    for (idx, token) in tokens.iter().enumerate() {
        // Handle attached unit like "5h", "2hrs", "1.5hr"
        if let Some(prefix) = strip_hour_suffix(token) {
            if let Ok(val) = prefix.parse::<f64>() {
                if val > 0.0 {
                    return Some(val);
                }
            }
        }

        // Handle separated unit like "2 hours", "five hour"
        if is_hour_unit(token) && idx > 0 {
            let prev = tokens[idx - 1];
            if let Ok(val) = prev.parse::<f64>() {
                if val > 0.0 {
                    return Some(val);
                }
            }
            if let Some(word_val) = word_to_hours(prev) {
                return Some(word_val);
            }
        }
    }

    None
}

fn is_hour_unit(tok: &str) -> bool {
    matches!(tok, "h" | "hr" | "hrs" | "hour" | "hours")
}

fn strip_hour_suffix(tok: &str) -> Option<&str> {
    for suffix in ["hours", "hour", "hrs", "hr", "h"] {
        if let Some(num) = tok.strip_suffix(suffix) {
            if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit() || c == '.') {
                return Some(num);
            }
        }
    }
    None
}

fn word_to_hours(word: &str) -> Option<f64> {
    match word {
        "one" => Some(1.0),
        "two" => Some(2.0),
        "three" => Some(3.0),
        "four" => Some(4.0),
        "five" => Some(5.0),
        "six" => Some(6.0),
        "seven" => Some(7.0),
        "eight" => Some(8.0),
        _ => None,
    }
}

pub fn classify_cart_pass(cart: &[CartItem], products: &[Product]) -> Option<PassClassification> {
    for item in cart {
        let Some(prod) = products.iter().find(|p| p.id == item.product_id) else {
            continue;
        };
        let name_lower = prod.name.to_lowercase();

        if prod.product_type == "Month Pass" || name_lower.contains("month") {
            return Some(PassClassification::MonthPass {
                name: prod.name.clone(),
            });
        }
        if prod.product_type == "Two Week Pass"
            || name_lower.contains("two week pass")
            || name_lower.contains("2 week pass")
        {
            return Some(PassClassification::TwoWeekPass {
                name: prod.name.clone(),
            });
        }
        if prod.product_type == "Week Pass" || name_lower.contains("week pass") {
            return Some(PassClassification::WeekPass {
                name: prod.name.clone(),
            });
        }
        if prod.product_type == "Flex Pass"
            || name_lower.contains("flex pass")
            || name_lower.contains("pack")
        {
            return Some(PassClassification::FlexPass {
                name: prod.name.clone(),
                pass_count: prod.pass_count.unwrap_or(10),
                validity_days: prod.validity_days.unwrap_or(180),
            });
        }

        let detected_hours = parse_hourly_pass_duration(&prod.name, prod.duration_hours);
        if prod.product_type == "Day Pass"
            || name_lower.contains("day pass")
            || detected_hours.is_some()
        {
            return Some(PassClassification::DayOrHourlyPass {
                name: prod.name.clone(),
                duration_hours: detected_hours,
            });
        }
    }
    None
}

pub fn compute_pass_window(
    now_utc: DateTime<Utc>,
    class: &PassClassification,
    existing_expiry: Option<&str>,
) -> (String, String) {
    let mut end_utc = match class {
        PassClassification::DayOrHourlyPass {
            duration_hours: None,
            ..
        } => {
            let local_now = now_utc.with_timezone(&Local);
            let local_end_naive = local_now
                .date_naive()
                .and_hms_milli_opt(23, 59, 59, 999)
                .unwrap_or_else(|| local_now.naive_local());
            Local
                .from_local_datetime(&local_end_naive)
                .earliest()
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or_else(|| now_utc + Duration::hours(12))
        }
        PassClassification::DayOrHourlyPass {
            duration_hours: Some(hours),
            ..
        } => {
            let secs = (hours * 3600.0).round() as i64;
            now_utc + Duration::seconds(secs.max(60))
        }
        PassClassification::MonthPass { .. } => now_utc + Duration::days(30),
        PassClassification::TwoWeekPass { .. } => now_utc + Duration::days(14),
        PassClassification::WeekPass { .. } => now_utc + Duration::days(7),
        PassClassification::FlexPass { validity_days, .. } => {
            now_utc + Duration::days((*validity_days).max(1))
        }
    };

    if !class.is_timed_hourly_or_day() {
        if let Some(prev_str) = existing_expiry {
            if let Ok(prev_dt) = DateTime::parse_from_rfc3339(prev_str) {
                let prev_utc = prev_dt.with_timezone(&Utc);
                if prev_utc > end_utc {
                    end_utc = prev_utc;
                }
            }
        }
    }

    (now_utc.to_rfc3339(), end_utc.to_rfc3339())
}

pub fn build_queued_sale(
    now_utc: DateTime<Utc>,
    cart: &[CartItem],
    products: &[Product],
    selected_member: Option<&Member>,
    custom_guest_name: Option<&str>,
    payment_method: &str,
    manual_discount: f64,
    points_redeemed: f64,
    omada_enabled: bool,
) -> (QueuedSalePayload, SaleRecord) {
    let sale_id = generate_firestore_id();
    let timestamp_iso = now_utc.to_rfc3339();
    let subtotal: f64 = cart.iter().map(|i| i.price * (i.quantity as f64)).sum();
    let total_discount = (manual_discount.max(0.0) + points_redeemed.max(0.0)).min(subtotal);
    let final_amount = (subtotal - total_discount).max(0.0);
    let points_earned = calculate_points_earned(final_amount, total_discount);

    let description = cart
        .iter()
        .map(|item| format!("{}x {}", item.quantity, item.name))
        .collect::<Vec<_>>()
        .join(", ");

    let pass_class = classify_cart_pass(cart, products);

    let mut stock_deductions = Vec::new();
    for item in cart {
        if let Some(prod) = products.iter().find(|p| p.id == item.product_id) {
            if prod.track_stock && item.quantity > 0 {
                stock_deductions.push(StockDeduction {
                    product_id: prod.id.clone(),
                    delta: -item.quantity,
                });
            }
        }
    }

    let mut final_member_id: Option<String> = None;
    let mut final_member_name = custom_guest_name
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "Imported")
        .unwrap_or("Walk-in Guest")
        .to_string();
    let mut final_member_email: Option<String> = None;
    let mut final_phone = String::new();
    let mut pass_start_date: Option<String> = None;
    let mut pass_expiry_date: Option<String> = None;
    let mut wifi_code: Option<String> = None;
    let mut new_guest_member: Option<NewGuestMemberPayload> = None;
    let mut existing_member_update: Option<ExistingMemberUpdatePayload> = None;

    if let Some(member) = selected_member {
        final_member_id = Some(member.id.clone());
        final_member_name = member.name.clone();
        if !member.email.trim().is_empty() {
            final_member_email = Some(member.email.clone());
        }
        final_phone = member.phone.clone();

        let points_change = points_earned - points_redeemed.max(0.0);

        if let Some(ref class) = pass_class {
            let (start_iso, end_iso) = compute_pass_window(
                now_utc,
                class,
                if member.pass_expiry_date.trim().is_empty() {
                    None
                } else {
                    Some(member.pass_expiry_date.as_str())
                },
            );
            pass_start_date = Some(start_iso.clone());
            pass_expiry_date = Some(end_iso.clone());

            let code = if omada_enabled {
                let c = if !member.wifi_code.trim().is_empty() {
                    member.wifi_code.clone()
                } else {
                    generate_wifi_code()
                };
                Some(c)
            } else {
                None
            };
            wifi_code = code.clone();

            let check_in = class.is_auto_check_in();
            existing_member_update = Some(ExistingMemberUpdatePayload {
                member_id: member.id.clone(),
                points_change,
                pass_start_date: Some(start_iso),
                pass_expiry_date: Some(end_iso),
                pass_type: Some(class.pass_type().to_string()),
                wifi_code: code,
                is_checked_in: Some(check_in),
                check_in_time: if check_in {
                    Some(timestamp_iso.clone())
                } else {
                    None
                },
                remaining_passes_delta: class.flex_increment(),
            });
        } else {
            existing_member_update = Some(ExistingMemberUpdatePayload {
                member_id: member.id.clone(),
                points_change,
                pass_start_date: None,
                pass_expiry_date: None,
                pass_type: None,
                wifi_code: None,
                is_checked_in: None,
                check_in_time: None,
                remaining_passes_delta: 0,
            });
        }
    } else if let Some(ref class) = pass_class {
        let guest_id = generate_firestore_id();
        let (start_iso, end_iso) = compute_pass_window(now_utc, class, None);
        let dummy_email = format!("guest-{}@guest.local", now_utc.timestamp_millis());
        let code = if omada_enabled {
            Some(generate_wifi_code())
        } else {
            None
        };
        let auto_check_in = class.is_auto_check_in();
        let flex_remaining = match class {
            PassClassification::FlexPass { pass_count, .. } => Some(*pass_count),
            _ => None,
        };

        final_member_id = Some(guest_id.clone());
        final_member_email = Some(dummy_email.clone());
        pass_start_date = Some(start_iso.clone());
        pass_expiry_date = Some(end_iso.clone());
        wifi_code = code.clone();

        new_guest_member = Some(NewGuestMemberPayload {
            member_id: guest_id,
            name: final_member_name.clone(),
            email: dummy_email,
            pass_type: class.pass_type().to_string(),
            pass_start_date: start_iso,
            pass_expiry_date: end_iso,
            wifi_code: code,
            is_checked_in: auto_check_in,
            check_in_time: if auto_check_in {
                Some(timestamp_iso.clone())
            } else {
                None
            },
            loyalty_points: points_earned,
            remaining_passes: flex_remaining,
        });
    }

    let tx_id = if final_amount > 0.0 {
        Some(generate_firestore_id())
    } else {
        None
    };

    let queued = QueuedSalePayload {
        sale_id: sale_id.clone(),
        tx_id,
        timestamp_iso: timestamp_iso.clone(),
        amount: final_amount,
        description: if description.is_empty() {
            "POS Sale".to_string()
        } else {
            description.clone()
        },
        member_id: final_member_id.clone(),
        member_name: final_member_name.clone(),
        member_email: final_member_email,
        phone: final_phone,
        payment_method: payment_method.to_string(),
        cart: cart.to_vec(),
        discount_amount: total_discount,
        points_earned,
        points_redeemed: points_redeemed.max(0.0),
        pass_start_date: pass_start_date.clone(),
        pass_expiry_date: pass_expiry_date.clone(),
        wifi_code: wifi_code.clone(),
        new_guest_member,
        existing_member_update,
        stock_deductions,
    };

    let sale_record = SaleRecord {
        id: sale_id,
        timestamp_iso,
        amount: final_amount,
        description: queued.description.clone(),
        member_id: final_member_id,
        member_name: final_member_name,
        payment_method: payment_method.to_string(),
        status: "active".to_string(),
        cart: cart.to_vec(),
        discount_amount: total_discount,
        points_earned,
        points_redeemed: points_redeemed.max(0.0),
        pass_start_date,
        pass_expiry_date,
        wifi_code,
        sync_status: "pending".to_string(),
        sync_error: None,
    };

    (queued, sale_record)
}

pub fn render_receipt_text(
    sale: &SaleRecord,
    business: &BusinessSettings,
    omada_enabled: bool,
) -> String {
    let sep = "------------------------------------------";
    let mut lines: Vec<String> = Vec::new();
    lines.push(center_text(&business.name, 42));
    if !business.legal_name.trim().is_empty() {
        lines.push(center_text(&business.legal_name, 42));
    }
    if !business.address.trim().is_empty() {
        lines.push(center_text(&business.address, 42));
    }
    if !business.phone.trim().is_empty() {
        lines.push(center_text(&format!("Tel: {}", business.phone), 42));
    }
    if !business.tax_id.trim().is_empty() {
        lines.push(center_text(&format!("Tax ID / MF: {}", business.tax_id), 42));
    }
    lines.push(sep.to_string());
    lines.push(format!("Receipt : {}", &sale.id.chars().take(8).collect::<String>()));
    lines.push(format!("Date    : {}", format_display_timestamp(&sale.timestamp_iso)));
    if !sale.member_name.trim().is_empty() {
        lines.push(format!("Customer: {}", sale.member_name));
    }
    lines.push(format!("Payment : {}", sale.payment_method));
    lines.push(sep.to_string());
    lines.push(format!("{:<24} {:>4} {:>12}", "Item", "Qty", "Total"));
    lines.push(sep.to_string());

    for item in &sale.cart {
        let item_total = format_currency(
            item.price * (item.quantity as f64),
            &business.currency_symbol,
            business.currency_decimals,
            business.currency_prefix,
        );
        let short_name: String = item.name.chars().take(24).collect();
        lines.push(format!("{:<24} {:>4} {:>12}", short_name, item.quantity, item_total));
    }

    lines.push(sep.to_string());
    if sale.discount_amount > 0.0 {
        let disc_str = format_currency(
            sale.discount_amount,
            &business.currency_symbol,
            business.currency_decimals,
            business.currency_prefix,
        );
        lines.push(format!("{:<29} {:>12}", "Discount", disc_str));
    }
    let total_str = format_currency(
        sale.amount,
        &business.currency_symbol,
        business.currency_decimals,
        business.currency_prefix,
    );
    lines.push(format!("{:<29} {:>12}", "TOTAL", total_str));

    if let (Some(start), Some(end)) = (&sale.pass_start_date, &sale.pass_expiry_date) {
        lines.push(sep.to_string());
        lines.push("PASS VALIDITY".to_string());
        lines.push(format!("Start: {}", format_display_timestamp(start)));
        lines.push(format!("End  : {}", format_display_timestamp(end)));
    }

    if omada_enabled && (sale.wifi_code.is_some() || sale.pass_expiry_date.is_some()) {
        let code = sale
            .wifi_code
            .clone()
            .unwrap_or_else(|| sale.id.chars().take(8).collect());
        lines.push(sep.to_string());
        lines.push(center_text("GUEST WI-FI ACCESS", 42));
        lines.push(center_text(&format!("CODE: {code}"), 42));
        lines.push(center_text("Enter code on the Wi-Fi portal", 42));
    }

    lines.push(sep.to_string());
    lines.push(center_text("Thank you for your business!", 42));
    lines.join("\n")
}

fn center_text(text: &str, width: usize) -> String {
    let trimmed = text.trim();
    let len = trimmed.chars().count();
    if len >= width {
        return trimmed.to_string();
    }
    let pad = (width - len) / 2;
    format!("{}{}", " ".repeat(pad), trimmed)
}

pub fn format_display_timestamp(iso: &str) -> String {
    if let Ok(dt) = DateTime::parse_from_rfc3339(iso) {
        let local = dt.with_timezone(&Local);
        return local.format("%Y-%m-%d %H:%M").to_string();
    }
    iso.to_string()
}

pub fn parse_lpstat_printers(stdout: &str) -> Vec<String> {
    let mut printers = Vec::new();
    for line in stdout.lines() {
        let Some(first) = line.split_whitespace().next() else {
            continue;
        };
        let name = first.trim();
        if !name.is_empty() && !printers.iter().any(|p: &String| p == name) {
            printers.push(name.to_string());
        }
    }
    printers
}

pub fn list_cups_printers() -> Vec<String> {
    if let Ok(out) = Command::new("lpstat").arg("-e").output() {
        if out.status.success() {
            let parsed = parse_lpstat_printers(&String::from_utf8_lossy(&out.stdout));
            if !parsed.is_empty() {
                return parsed;
            }
        }
    }
    if let Ok(out) = Command::new("lpstat").arg("-a").output() {
        if out.status.success() {
            return parse_lpstat_printers(&String::from_utf8_lossy(&out.stdout));
        }
    }
    Vec::new()
}

pub fn build_escpos_bytes(receipt_text: &str) -> Vec<u8> {
    let mut buf: Vec<u8> = Vec::with_capacity(receipt_text.len() + 32);
    // ESC @ — initialize printer
    buf.extend_from_slice(&[0x1B, 0x40]);
    for line in receipt_text.lines() {
        buf.extend_from_slice(line.as_bytes());
        buf.extend_from_slice(b"\r\n");
    }
    buf.extend_from_slice(b"\r\n\r\n\r\n\r\n");
    // GS V 66 3 — feed paper and partial thermal cut
    buf.extend_from_slice(&[0x1D, 0x56, 0x42, 0x03]);
    buf
}

pub fn render_test_receipt_text(business: &BusinessSettings) -> String {
    let sep = "------------------------------------------";
    let now_str = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let mut lines = Vec::new();
    lines.push(center_text(&business.name, 42));
    if !business.legal_name.trim().is_empty() {
        lines.push(center_text(&business.legal_name, 42));
    }
    lines.push(sep.to_string());
    lines.push(center_text("PRINTER TEST SLIP", 42));
    lines.push(format!("Date    : {now_str}"));
    lines.push("Mode    : Direct CUPS (no preview)".to_string());
    lines.push(sep.to_string());
    lines.push("012345678901234567890123456789012345678901".to_string());
    lines.push(sep.to_string());
    lines.push(center_text("Printer ready for silent checkout!", 42));
    lines.join("\n")
}

pub fn print_receipt_linux(
    receipt_id: &str,
    receipt_text: &str,
    printer_name: Option<&str>,
    raw_escpos: bool,
) -> Result<String, String> {
    let safe_id: String = receipt_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(24)
        .collect();
    let slug = if safe_id.is_empty() { "latest" } else { safe_id.as_str() };
    let filename = if raw_escpos {
        format!("/tmp/english-center-receipt-{slug}.bin")
    } else {
        format!("/tmp/english-center-receipt-{slug}.txt")
    };

    let mut file = std::fs::File::create(&filename)
        .map_err(|e| format!("Could not write receipt temp file: {e}"))?;
    if raw_escpos {
        let bytes = build_escpos_bytes(receipt_text);
        file.write_all(&bytes)
            .map_err(|e| format!("Failed writing ESC/POS receipt bytes: {e}"))?;
    } else {
        file.write_all(receipt_text.as_bytes())
            .and_then(|_| file.write_all(b"\n\n\n"))
            .map_err(|e| format!("Failed writing receipt text: {e}"))?;
    }

    let trimmed_printer = printer_name.map(str::trim).filter(|s| !s.is_empty());
    let target_label = trimmed_printer.unwrap_or("System Default printer");

    let mut cmd = Command::new("lp");
    if let Some(name) = trimmed_printer {
        cmd.arg("-d").arg(name);
    }
    if raw_escpos {
        cmd.arg("-o").arg("raw");
    }
    cmd.arg(&filename);

    let output = cmd.output();
    match output {
        Ok(out) if out.status.success() => {
            Ok(format!("Printed directly to {target_label} via lp."))
        }
        Ok(out) => {
            let err_msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Err(format!(
                "Printer failed for {target_label} ({}). Saved receipt at {filename}.",
                if err_msg.is_empty() {
                    "check CUPS printer queue or select a printer"
                } else {
                    err_msg.as_str()
                }
            ))
        }
        Err(e) => Err(format!(
            "Could not run `lp` ({e}). Receipt saved at {filename} — use Preview -> Copy Text instead."
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn sample_product(id: &str, name: &str, ptype: &str, price: f64, track_stock: bool) -> Product {
        Product {
            id: id.to_string(),
            name: name.to_string(),
            price,
            level: "Standard".to_string(),
            product_type: ptype.to_string(),
            is_active: true,
            pass_count: if ptype == "Flex Pass" { Some(10) } else { None },
            validity_days: if ptype == "Flex Pass" { Some(180) } else { None },
            duration_hours: None,
            track_stock,
            stock_count: 15,
        }
    }

    #[test]
    fn test_parse_hourly_pass_duration() {
        assert_eq!(parse_hourly_pass_duration("5h Focus Pass", None), Some(5.0));
        assert_eq!(parse_hourly_pass_duration("2 Hours Access", None), Some(2.0));
        assert_eq!(parse_hourly_pass_duration("1.5 hr pass", None), Some(1.5));
        assert_eq!(parse_hourly_pass_duration("Five Hours Pack", None), Some(5.0));
        assert_eq!(parse_hourly_pass_duration("Custom", Some(3.0)), Some(3.0));
        assert_eq!(parse_hourly_pass_duration("Day Pass", None), None);
    }

    #[test]
    fn test_classify_and_compute_window() {
        let products = vec![
            sample_product("p1", "Coffee", "Drink", 4.5, true),
            sample_product("p2", "5h Pass", "Day Pass", 12.0, false),
        ];
        let cart = vec![
            CartItem { product_id: "p1".into(), name: "Coffee".into(), quantity: 1, price: 4.5 },
            CartItem { product_id: "p2".into(), name: "5h Pass".into(), quantity: 1, price: 12.0 },
        ];
        let class = classify_cart_pass(&cart, &products).expect("should classify 5h pass");
        assert_eq!(
            class,
            PassClassification::DayOrHourlyPass {
                name: "5h Pass".into(),
                duration_hours: Some(5.0),
            }
        );

        let now = Utc.with_ymd_and_hms(2026, 11, 25, 10, 0, 0).unwrap();
        let (start, end) = compute_pass_window(now, &class, None);
        assert_eq!(start, "2026-11-25T10:00:00+00:00");
        assert_eq!(end, "2026-11-25T15:00:00+00:00");
    }

    #[test]
    fn test_wifi_code_alphabet_and_length() {
        for _ in 0..20 {
            let code = generate_wifi_code();
            assert_eq!(code.len(), 6);
            assert!(!code.contains(['0', 'O', '1', 'I', 'L']));
        }
    }

    #[test]
    fn test_points_calculation() {
        assert_eq!(calculate_points_earned(20.0, 0.0), 1.0);
        assert_eq!(calculate_points_earned(20.0, 2.0), 0.0);
        assert_eq!(calculate_points_earned(0.0, 0.0), 0.0);
    }

    #[test]
    fn test_build_queued_sale_walkin_day_pass_and_receipt() {
        let products = vec![
            sample_product("p1", "Day Pass", "Day Pass", 18.0, false),
            sample_product("p2", "Water", "Drink", 2.0, true),
        ];
        let cart = vec![
            CartItem { product_id: "p1".into(), name: "Day Pass".into(), quantity: 1, price: 18.0 },
            CartItem { product_id: "p2".into(), name: "Water".into(), quantity: 2, price: 2.0 },
        ];
        let now = Utc.with_ymd_and_hms(2026, 11, 25, 9, 0, 0).unwrap();
        let (queued, sale) = build_queued_sale(
            now,
            &cart,
            &products,
            None,
            None,
            "Cash",
            0.0,
            0.0,
            true,
        );

        assert_eq!(queued.amount, 22.0);
        assert_eq!(queued.stock_deductions.len(), 1);
        assert_eq!(queued.stock_deductions[0].delta, -2);
        assert!(queued.new_guest_member.is_some());
        assert_eq!(sale.wifi_code.as_ref().map(|c| c.len()), Some(6));

        let receipt = render_receipt_text(&sale, &BusinessSettings::default(), true);
        assert!(receipt.contains("GUEST WI-FI ACCESS"));
        assert!(receipt.contains(sale.wifi_code.as_ref().unwrap()));
    }

    #[test]
    fn test_parse_lpstat_and_escpos_bytes() {
        let lp_out = "EPSON_TM_T20 accepting requests since Tue\nStar_TSP100\nEPSON_TM_T20 duplicate line\n\n";
        let printers = parse_lpstat_printers(lp_out);
        assert_eq!(printers, vec!["EPSON_TM_T20".to_string(), "Star_TSP100".to_string()]);

        let bytes = build_escpos_bytes("Line 1\nLine 2");
        assert!(bytes.starts_with(&[0x1B, 0x40]));
        assert!(bytes.ends_with(&[0x1D, 0x56, 0x42, 0x03]));
        let text_lossy = String::from_utf8_lossy(&bytes);
        assert!(text_lossy.contains("Line 1\r\nLine 2\r\n"));

        let test_slip = render_test_receipt_text(&BusinessSettings::default());
        assert!(test_slip.contains("PRINTER TEST SLIP"));
        assert!(test_slip.contains("Direct CUPS"));
    }
}
