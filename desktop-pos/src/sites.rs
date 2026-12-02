use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SiteConfig {
    pub id: String,
    pub name: String,
    pub short_name: String,
    pub location: String,
    pub api_key: String,
    pub project_id: String,
}

pub fn preset_sites() -> Vec<SiteConfig> {
    vec![SiteConfig {
        id: "primary".to_string(),
        name: "English Center Management".to_string(),
        short_name: "Primary".to_string(),
        location: "Main Center".to_string(),
        api_key: "YOUR_FIREBASE_API_KEY".to_string(),
        project_id: "YOUR_FIREBASE_PROJECT_ID".to_string(),
    }]
}

pub fn find_site(id: &str) -> SiteConfig {
    let sites = preset_sites();
    sites
        .iter()
        .find(|s| s.id == id)
        .cloned()
        .unwrap_or_else(|| sites.into_iter().next().expect("preset sites non-empty"))
}

pub fn format_currency(amount: f64, symbol: &str, decimals: usize, prefix: bool) -> String {
    let safe = if amount.is_nan() || !amount.is_finite() {
        0.0
    } else {
        amount
    };
    let formatted = format!("{safe:.decimals$}");
    if prefix {
        format!("{symbol}{formatted}")
    } else {
        format!("{formatted} {symbol}")
    }
}
