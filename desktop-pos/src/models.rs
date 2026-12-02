use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: String,
    pub name: String,
    pub price: f64,
    pub level: String,
    pub product_type: String,
    pub is_active: bool,
    pub pass_count: Option<i64>,
    pub validity_days: Option<i64>,
    pub duration_hours: Option<f64>,
    pub track_stock: bool,
    pub stock_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(dead_code)]
pub struct Member {
    pub id: String,
    pub name: String,
    pub email: String,
    pub phone: String,
    pub pass_type: String,
    pub pass_start_date: String,
    pub pass_expiry_date: String,
    pub is_checked_in: bool,
    pub loyalty_points: f64,
    pub remaining_passes: i64,
    pub wifi_code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CartItem {
    pub product_id: String,
    pub name: String,
    pub quantity: i64,
    pub price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BusinessSettings {
    pub name: String,
    pub legal_name: String,
    pub address: String,
    pub phone: String,
    pub tax_id: String,
    pub currency_symbol: String,
    pub currency_decimals: usize,
    pub currency_prefix: bool,
}

impl Default for BusinessSettings {
    fn default() -> Self {
        Self {
            name: "English Center Management".to_string(),
            legal_name: "Your Legal Entity Name".to_string(),
            address: "123 Main Street, City, Country".to_string(),
            phone: "+1 000 000 0000".to_string(),
            tax_id: "TAX-000000".to_string(),
            currency_symbol: "$".to_string(),
            currency_decimals: 2,
            currency_prefix: true,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OmadaSettings {
    pub is_enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PrinterSettings {
    pub auto_print_on_sale: bool,
    pub printer_name: String, // empty = Linux CUPS system default
    pub raw_escpos: bool,     // false = standard CUPS text (`lp`); true = `lp -o raw` with ESC/POS init + paper cut
}

impl Default for PrinterSettings {
    fn default() -> Self {
        Self {
            auto_print_on_sale: true,
            printer_name: String::new(),
            raw_escpos: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(dead_code)]
pub struct AuthSession {
    pub site_id: String,
    pub user_id: String,
    pub email: String,
    pub id_token: String,
    pub refresh_token: String,
    pub expires_at_unix: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum PassClassification {
    MonthPass {
        name: String,
    },
    TwoWeekPass {
        name: String,
    },
    WeekPass {
        name: String,
    },
    FlexPass {
        name: String,
        pass_count: i64,
        validity_days: i64,
    },
    DayOrHourlyPass {
        name: String,
        /// `None` = full-day pass expiring at 23:59:59 UTC/local; `Some(h)` = timed hourly pass
        duration_hours: Option<f64>,
    },
}

impl PassClassification {
    pub fn pass_type(&self) -> &str {
        match self {
            PassClassification::MonthPass { name }
            | PassClassification::TwoWeekPass { name }
            | PassClassification::WeekPass { name }
            | PassClassification::FlexPass { name, .. }
            | PassClassification::DayOrHourlyPass { name, .. } => name,
        }
    }

    pub fn is_auto_check_in(&self) -> bool {
        matches!(self, PassClassification::DayOrHourlyPass { .. })
    }

    pub fn is_timed_hourly_or_day(&self) -> bool {
        matches!(self, PassClassification::DayOrHourlyPass { .. })
    }

    pub fn flex_increment(&self) -> i64 {
        match self {
            PassClassification::FlexPass { pass_count, .. } => *pass_count,
            _ => 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewGuestMemberPayload {
    pub member_id: String,
    pub name: String,
    pub email: String,
    pub pass_type: String,
    pub pass_start_date: String,
    pub pass_expiry_date: String,
    pub wifi_code: Option<String>,
    pub is_checked_in: bool,
    pub check_in_time: Option<String>,
    pub loyalty_points: f64,
    pub remaining_passes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExistingMemberUpdatePayload {
    pub member_id: String,
    pub points_change: f64,
    pub pass_start_date: Option<String>,
    pub pass_expiry_date: Option<String>,
    pub pass_type: Option<String>,
    pub wifi_code: Option<String>,
    pub is_checked_in: Option<bool>,
    pub check_in_time: Option<String>,
    pub remaining_passes_delta: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockDeduction {
    pub product_id: String,
    pub delta: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(dead_code)]
pub struct QueuedSalePayload {
    pub sale_id: String,
    pub tx_id: Option<String>,
    pub timestamp_iso: String,
    pub amount: f64,
    pub description: String,
    pub member_id: Option<String>,
    pub member_name: String,
    pub member_email: Option<String>,
    pub phone: String,
    pub payment_method: String,
    pub cart: Vec<CartItem>,
    pub discount_amount: f64,
    pub points_earned: f64,
    pub points_redeemed: f64,
    pub pass_start_date: Option<String>,
    pub pass_expiry_date: Option<String>,
    pub wifi_code: Option<String>,
    pub new_guest_member: Option<NewGuestMemberPayload>,
    pub existing_member_update: Option<ExistingMemberUpdatePayload>,
    pub stock_deductions: Vec<StockDeduction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(dead_code)]
pub struct SaleRecord {
    pub id: String,
    pub timestamp_iso: String,
    pub amount: f64,
    pub description: String,
    pub member_id: Option<String>,
    pub member_name: String,
    pub payment_method: String,
    pub status: String,
    pub cart: Vec<CartItem>,
    pub discount_amount: f64,
    pub points_earned: f64,
    pub points_redeemed: f64,
    pub pass_start_date: Option<String>,
    pub pass_expiry_date: Option<String>,
    pub wifi_code: Option<String>,
    pub sync_status: String,
    pub sync_error: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct SyncSnapshot {
    pub products: Vec<Product>,
    pub members: Vec<Member>,
    pub recent_sales: Vec<SaleRecord>,
    pub business: BusinessSettings,
    pub omada: OmadaSettings,
    pub pending_count: usize,
    pub failed_count: usize,
    pub last_sync_at: Option<String>,
}
