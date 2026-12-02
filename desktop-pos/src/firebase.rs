use std::collections::HashMap;
use std::time::Duration;

use chrono::Utc;
use reqwest::blocking::Client;
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::models::{
    AuthSession, BusinessSettings, CartItem, Member, OmadaSettings, Product, QueuedSalePayload,
    SaleRecord,
};
use crate::sites::SiteConfig;

pub enum CommitOutcome {
    Committed,
    AlreadyExists,
}

pub enum CommitError {
    Unauthorized,
    Permanent(String),
    Transient(String),
}

pub struct FirebaseClient {
    http: Client,
    site: SiteConfig,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SignInResponse {
    local_id: String,
    email: String,
    id_token: String,
    refresh_token: String,
    expires_in: String,
}

#[derive(Deserialize)]
struct RefreshResponse {
    id_token: String,
    refresh_token: String,
    expires_in: String,
    user_id: String,
}

impl FirebaseClient {
    pub fn new(site: SiteConfig) -> Result<Self, String> {
        let http = Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("Failed building HTTP client: {e}"))?;
        Ok(Self { http, site })
    }

    pub fn sign_in(&self, email: &str, password: &str) -> Result<AuthSession, String> {
        let url = format!(
            "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={}",
            self.site.api_key
        );
        let resp = self
            .http
            .post(&url)
            .json(&json!({
                "email": email.trim(),
                "password": password,
                "returnSecureToken": true
            }))
            .send()
            .map_err(|e| format!("Network error signing in: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let body: Value = resp.json().unwrap_or_default();
            let msg = body
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("Authentication rejected");
            return Err(format!("Sign-in failed ({status}): {msg}"));
        }

        let parsed: SignInResponse = resp
            .json()
            .map_err(|e| format!("Invalid sign-in response: {e}"))?;
        let ttl: i64 = parsed.expires_in.parse().unwrap_or(3600);
        Ok(AuthSession {
            site_id: self.site.id.clone(),
            user_id: parsed.local_id,
            email: parsed.email,
            id_token: parsed.id_token,
            refresh_token: parsed.refresh_token,
            expires_at_unix: Utc::now().timestamp() + ttl,
        })
    }

    pub fn refresh_session(&self, session: &mut AuthSession) -> Result<(), String> {
        let url = format!(
            "https://securetoken.googleapis.com/v1/token?key={}",
            self.site.api_key
        );
        let resp = self
            .http
            .post(&url)
            .form(&[
                ("grant_type", "refresh_token"),
                ("refresh_token", session.refresh_token.as_str()),
            ])
            .send()
            .map_err(|e| format!("Network error refreshing token: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let body: Value = resp.json().unwrap_or_default();
            let msg = body
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("Refresh rejected");
            return Err(format!("Token refresh failed ({status}): {msg}"));
        }

        let parsed: RefreshResponse = resp
            .json()
            .map_err(|e| format!("Invalid token refresh response: {e}"))?;
        let ttl: i64 = parsed.expires_in.parse().unwrap_or(3600);
        session.id_token = parsed.id_token;
        session.refresh_token = parsed.refresh_token;
        session.user_id = parsed.user_id;
        session.expires_at_unix = Utc::now().timestamp() + ttl;
        Ok(())
    }

    pub fn ensure_fresh_token(&self, session: &mut AuthSession) -> Result<bool, String> {
        if Utc::now().timestamp() + 120 >= session.expires_at_unix {
            self.refresh_session(session)?;
            return Ok(true);
        }
        Ok(false)
    }

    fn doc_base_url(&self) -> String {
        format!(
            "https://firestore.googleapis.com/v1/projects/{}/databases/(default)/documents",
            self.site.project_id
        )
    }

    fn list_collection(
        &self,
        id_token: &str,
        collection: &str,
        order_by: Option<&str>,
        max_pages: usize,
    ) -> Result<Vec<Value>, String> {
        let mut docs = Vec::new();
        let mut page_token: Option<String> = None;

        for _ in 0..max_pages {
            let url = format!("{}/{}", self.doc_base_url(), collection);
            let mut query_params: Vec<(&str, String)> = vec![("pageSize", "200".to_string())];
            if let Some(ord) = order_by {
                query_params.push(("orderBy", ord.to_string()));
            }
            if let Some(ref pt) = page_token {
                query_params.push(("pageToken", pt.clone()));
            }

            let resp = self
                .http
                .get(&url)
                .bearer_auth(id_token)
                .query(&query_params)
                .send()
                .map_err(|e| format!("Network error fetching {collection}: {e}"))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().unwrap_or_default();
                return Err(format!("Firestore GET {collection} failed ({status}): {txt}"));
            }

            let body: Value = resp
                .json()
                .map_err(|e| format!("Invalid Firestore JSON for {collection}: {e}"))?;

            if let Some(arr) = body.get("documents").and_then(Value::as_array) {
                docs.extend(arr.iter().cloned());
            }

            page_token = body
                .get("nextPageToken")
                .and_then(Value::as_str)
                .map(|s| s.to_string());
            if page_token.is_none() {
                break;
            }
        }

        Ok(docs)
    }

    fn get_optional_doc(&self, id_token: &str, relative_path: &str) -> Result<Option<Value>, String> {
        let url = format!("{}/{}", self.doc_base_url(), relative_path);
        let resp = self
            .http
            .get(&url)
            .bearer_auth(id_token)
            .send()
            .map_err(|e| format!("Network error fetching {relative_path}: {e}"))?;

        if resp.status().as_u16() == 404 {
            return Ok(None);
        }
        if !resp.status().is_success() {
            let status = resp.status();
            let txt = resp.text().unwrap_or_default();
            return Err(format!("Firestore GET {relative_path} failed ({status}): {txt}"));
        }

        let body: Value = resp
            .json()
            .map_err(|e| format!("Invalid JSON for {relative_path}: {e}"))?;
        Ok(Some(body))
    }

    pub fn fetch_products(&self, id_token: &str) -> Result<Vec<Product>, String> {
        let docs = self.list_collection(id_token, "saleableItems", None, 10)?;
        Ok(docs.iter().filter_map(decode_product).collect())
    }

    pub fn fetch_members(&self, id_token: &str) -> Result<Vec<Member>, String> {
        let docs = self.list_collection(id_token, "members", None, 20)?;
        Ok(docs.iter().filter_map(decode_member).collect())
    }

    pub fn fetch_recent_sales(&self, id_token: &str) -> Result<Vec<SaleRecord>, String> {
        let docs = self.list_collection(id_token, "sales", Some("timestamp desc"), 1)?;
        Ok(docs.iter().filter_map(decode_sale).take(100).collect())
    }

    pub fn fetch_business_settings(&self, id_token: &str) -> Result<BusinessSettings, String> {
        let Some(doc) = self.get_optional_doc(id_token, "settings/business")? else {
            return Ok(BusinessSettings::default());
        };
        let mut cfg = BusinessSettings::default();
        let Some(fields) = doc.get("fields").and_then(Value::as_object) else {
            return Ok(cfg);
        };

        if let Some(biz) = get_map(fields, "business") {
            if let Some(v) = get_str(biz, "name") {
                if !v.trim().is_empty() {
                    cfg.name = v;
                }
            }
            if let Some(v) = get_str(biz, "legalName") {
                cfg.legal_name = v;
            }
            if let Some(v) = get_str(biz, "address") {
                cfg.address = v;
            }
            if let Some(v) = get_str(biz, "phone") {
                cfg.phone = v;
            }
            if let Some(v) = get_str(biz, "taxId") {
                cfg.tax_id = v;
            }
        }
        if let Some(cur) = get_map(fields, "currency") {
            if let Some(v) = get_str(cur, "symbol") {
                if !v.trim().is_empty() {
                    cfg.currency_symbol = v;
                }
            }
            if let Some(d) = get_i64(cur, "decimals") {
                if (0..=4).contains(&d) {
                    cfg.currency_decimals = d as usize;
                }
            }
            if let Some(pos) = get_str(cur, "position") {
                cfg.currency_prefix = pos == "prefix";
            }
        }
        Ok(cfg)
    }

    pub fn fetch_omada_settings(&self, id_token: &str) -> Result<OmadaSettings, String> {
        let Some(doc) = self.get_optional_doc(id_token, "settings/omada")? else {
            return Ok(OmadaSettings::default());
        };
        let Some(fields) = doc.get("fields").and_then(Value::as_object) else {
            return Ok(OmadaSettings::default());
        };
        Ok(OmadaSettings {
            is_enabled: get_bool(fields, "isEnabled").unwrap_or(false),
        })
    }

    pub fn commit_queued_sale(
        &self,
        id_token: &str,
        payload: &QueuedSalePayload,
    ) -> Result<CommitOutcome, CommitError> {
        let url = format!("{}:commit", self.doc_base_url());
        let body = build_commit_request(&self.site.project_id, payload);

        let resp = self
            .http
            .post(&url)
            .bearer_auth(id_token)
            .json(&body)
            .send()
            .map_err(|e| CommitError::Transient(format!("Network error committing sale: {e}")))?;

        let status = resp.status().as_u16();
        if (200..300).contains(&status) {
            return Ok(CommitOutcome::Committed);
        }
        if status == 401 {
            return Err(CommitError::Unauthorized);
        }

        let txt = resp.text().unwrap_or_default();
        if status == 409 || txt.contains("ALREADY_EXISTS") {
            return Ok(CommitOutcome::AlreadyExists);
        }

        if status == 400 || status == 403 || status == 404 {
            return Err(CommitError::Permanent(format!("Firestore HTTP {status}: {txt}")));
        }

        Err(CommitError::Transient(format!("Firestore HTTP {status}: {txt}")))
    }
}

pub fn build_commit_request(project_id: &str, payload: &QueuedSalePayload) -> Value {
    let base = format!("projects/{project_id}/databases/(default)/documents");
    let mut writes: Vec<Value> = Vec::new();

    // 1. Create sales/{sale_id} with precondition exists=false + server REQUEST_TIME timestamp
    let mut sale_fields = Map::new();
    sale_fields.insert("amount".into(), fs_double(payload.amount));
    sale_fields.insert("description".into(), fs_string(&payload.description));
    sale_fields.insert("paymentMethod".into(), fs_string(&payload.payment_method));
    sale_fields.insert("status".into(), fs_string("active"));
    sale_fields.insert("memberName".into(), fs_string(&payload.member_name));
    sale_fields.insert("phone".into(), fs_string(&payload.phone));
    sale_fields.insert("discountAmount".into(), fs_double(payload.discount_amount));
    sale_fields.insert("pointsEarned".into(), fs_double(payload.points_earned));
    sale_fields.insert("pointsRedeemed".into(), fs_double(payload.points_redeemed));

    if let Some(ref mid) = payload.member_id {
        sale_fields.insert("memberId".into(), fs_string(mid));
    }
    if let Some(ref email) = payload.member_email {
        sale_fields.insert("memberEmail".into(), fs_string(email));
    }
    if let Some(ref s) = payload.pass_start_date {
        sale_fields.insert("passStartDate".into(), fs_string(s));
    }
    if let Some(ref e) = payload.pass_expiry_date {
        sale_fields.insert("passExpiryDate".into(), fs_string(e));
    }
    if let Some(ref code) = payload.wifi_code {
        sale_fields.insert("wifiCode".into(), fs_string(code));
    }

    let cart_values: Vec<Value> = payload
        .cart
        .iter()
        .map(|item| {
            let mut m = Map::new();
            m.insert("productId".into(), fs_string(&item.product_id));
            m.insert("name".into(), fs_string(&item.name));
            m.insert("quantity".into(), fs_integer(item.quantity));
            m.insert("price".into(), fs_double(item.price));
            json!({ "mapValue": { "fields": m } })
        })
        .collect();
    sale_fields.insert("cart".into(), json!({ "arrayValue": { "values": cart_values } }));

    writes.push(json!({
        "update": {
            "name": format!("{base}/sales/{}", payload.sale_id),
            "fields": sale_fields,
        },
        "currentDocument": { "exists": false },
        "updateTransforms": [
            { "fieldPath": "timestamp", "setToServerValue": "REQUEST_TIME" }
        ]
    }));

    // 2. Create transactions/{tx_id} when amount > 0
    if let Some(ref tx_id) = payload.tx_id {
        if payload.amount > 0.0 {
            let payment_account = if payload.payment_method == "Cash" {
                "Cash Box"
            } else {
                "Bank Account"
            };
            let reconciled = payment_account != "Bank Account";
            let mut tx_fields = Map::new();
            tx_fields.insert("amount".into(), fs_double(payload.amount));
            tx_fields.insert("type".into(), fs_string("credit"));
            tx_fields.insert("category".into(), fs_string("Sales"));
            tx_fields.insert("referenceId".into(), fs_string(&payload.sale_id));
            tx_fields.insert("reconciled".into(), json!({ "booleanValue": reconciled }));
            tx_fields.insert("paymentAccount".into(), fs_string(payment_account));
            tx_fields.insert(
                "description".into(),
                fs_string(&format!("Sale to {}", payload.member_name)),
            );

            writes.push(json!({
                "update": {
                    "name": format!("{base}/transactions/{tx_id}"),
                    "fields": tx_fields,
                },
                "currentDocument": { "exists": false },
                "updateTransforms": [
                    { "fieldPath": "date", "setToServerValue": "REQUEST_TIME" }
                ]
            }));
        }
    }

    // 3a. Auto-create walk-in guest profile on members/{guest_id}
    if let Some(ref guest) = payload.new_guest_member {
        let mut g_fields = Map::new();
        g_fields.insert("name".into(), fs_string(&guest.name));
        g_fields.insert("email".into(), fs_string(&guest.email));
        g_fields.insert("passType".into(), fs_string(&guest.pass_type));
        g_fields.insert("passStartDate".into(), fs_string(&guest.pass_start_date));
        g_fields.insert("passExpiryDate".into(), fs_string(&guest.pass_expiry_date));
        g_fields.insert("isCheckedIn".into(), json!({ "booleanValue": guest.is_checked_in }));
        g_fields.insert("loyaltyPoints".into(), fs_double(guest.loyalty_points));
        g_fields.insert("role".into(), fs_string("member"));
        if let Some(ref code) = guest.wifi_code {
            g_fields.insert("wifiCode".into(), fs_string(code));
        }
        if let Some(ref chk) = guest.check_in_time {
            g_fields.insert("checkInTime".into(), fs_string(chk));
            g_fields.insert("checkedInAt".into(), fs_string(chk));
        }
        if let Some(rem) = guest.remaining_passes {
            g_fields.insert("remainingPasses".into(), fs_integer(rem));
        }

        writes.push(json!({
            "update": {
                "name": format!("{base}/members/{}", guest.member_id),
                "fields": g_fields,
            },
            "currentDocument": { "exists": false },
            "updateTransforms": [
                { "fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME" }
            ]
        }));
    } else if let Some(ref upd) = payload.existing_member_update {
        // 3b. Update existing member pass details + atomic loyalty/remainingPasses increments
        let mut m_fields = Map::new();
        let mut field_paths: Vec<String> = Vec::new();
        let mut transforms: Vec<Value> = Vec::new();

        if upd.points_change.abs() > f64::EPSILON {
            transforms.push(json!({
                "fieldPath": "loyaltyPoints",
                "increment": fs_double(upd.points_change)
            }));
        }
        if upd.remaining_passes_delta != 0 {
            transforms.push(json!({
                "fieldPath": "remainingPasses",
                "increment": fs_integer(upd.remaining_passes_delta)
            }));
        }

        if let Some(ref start) = upd.pass_start_date {
            m_fields.insert("passStartDate".into(), fs_string(start));
            field_paths.push("passStartDate".into());
        }
        if let Some(ref expiry) = upd.pass_expiry_date {
            m_fields.insert("passExpiryDate".into(), fs_string(expiry));
            field_paths.push("passExpiryDate".into());
        }
        if let Some(ref pt) = upd.pass_type {
            m_fields.insert("passType".into(), fs_string(pt));
            field_paths.push("passType".into());
        }
        if let Some(ref code) = upd.wifi_code {
            m_fields.insert("wifiCode".into(), fs_string(code));
            field_paths.push("wifiCode".into());
        }
        if let Some(chk_in) = upd.is_checked_in {
            m_fields.insert("isCheckedIn".into(), json!({ "booleanValue": chk_in }));
            field_paths.push("isCheckedIn".into());
        }
        if let Some(ref chk_time) = upd.check_in_time {
            m_fields.insert("checkInTime".into(), fs_string(chk_time));
            m_fields.insert("checkedInAt".into(), fs_string(chk_time));
            field_paths.push("checkInTime".into());
            field_paths.push("checkedInAt".into());
        }

        if !field_paths.is_empty() {
            let mut w = json!({
                "update": {
                    "name": format!("{base}/members/{}", upd.member_id),
                    "fields": m_fields,
                },
                "updateMask": {
                    "fieldPaths": field_paths,
                }
            });
            if !transforms.is_empty() {
                w["updateTransforms"] = Value::Array(transforms);
            }
            writes.push(w);
        } else if !transforms.is_empty() {
            writes.push(json!({
                "transform": {
                    "document": format!("{base}/members/{}", upd.member_id),
                    "fieldTransforms": transforms,
                }
            }));
        }
    }

    // 4. Atomic stock deductions on saleableItems/{product_id}
    let mut grouped: HashMap<String, i64> = HashMap::new();
    for d in &payload.stock_deductions {
        *grouped.entry(d.product_id.clone()).or_insert(0) += d.delta;
    }
    let mut keys: Vec<String> = grouped.keys().cloned().collect();
    keys.sort();
    for prod_id in keys {
        let delta = grouped[&prod_id];
        if delta != 0 {
            writes.push(json!({
                "transform": {
                    "document": format!("{base}/saleableItems/{prod_id}"),
                    "fieldTransforms": [
                        { "fieldPath": "stockCount", "increment": fs_integer(delta) }
                    ]
                }
            }));
        }
    }

    json!({ "writes": writes })
}

fn fs_string(s: &str) -> Value {
    json!({ "stringValue": s })
}

fn fs_integer(i: i64) -> Value {
    json!({ "integerValue": i.to_string() })
}

fn fs_double(f: f64) -> Value {
    json!({ "doubleValue": f })
}

fn doc_id_from_name(doc: &Value) -> Option<String> {
    doc.get("name")
        .and_then(Value::as_str)
        .and_then(|n| n.rsplit('/').next())
        .map(|s| s.to_string())
}

fn get_map<'a>(fields: &'a Map<String, Value>, key: &str) -> Option<&'a Map<String, Value>> {
    fields
        .get(key)?
        .get("mapValue")?
        .get("fields")?
        .as_object()
}

fn get_str(fields: &Map<String, Value>, key: &str) -> Option<String> {
    let val = fields.get(key)?;
    if let Some(s) = val.get("stringValue").and_then(Value::as_str) {
        return Some(s.to_string());
    }
    if let Some(ts) = val.get("timestampValue").and_then(Value::as_str) {
        return Some(ts.to_string());
    }
    None
}

fn get_i64(fields: &Map<String, Value>, key: &str) -> Option<i64> {
    let val = fields.get(key)?;
    if let Some(v) = val.get("integerValue") {
        if let Some(s) = v.as_str() {
            return s.parse::<i64>().ok();
        }
        if let Some(i) = v.as_i64() {
            return Some(i);
        }
    }
    val.get("doubleValue").and_then(Value::as_f64).map(|f| f as i64)
}

fn get_f64(fields: &Map<String, Value>, key: &str) -> Option<f64> {
    let val = fields.get(key)?;
    if let Some(d) = val.get("doubleValue").and_then(Value::as_f64) {
        return Some(d);
    }
    if let Some(v) = val.get("integerValue") {
        if let Some(s) = v.as_str() {
            return s.parse::<f64>().ok();
        }
        if let Some(i) = v.as_i64() {
            return Some(i as f64);
        }
    }
    None
}

fn get_bool(fields: &Map<String, Value>, key: &str) -> Option<bool> {
    fields.get(key)?.get("booleanValue")?.as_bool()
}

fn decode_product(doc: &Value) -> Option<Product> {
    let id = doc_id_from_name(doc)?;
    let fields = doc.get("fields")?.as_object()?;
    let name = get_str(fields, "name")?;
    Some(Product {
        id,
        name,
        price: get_f64(fields, "price").unwrap_or(0.0),
        level: get_str(fields, "level").unwrap_or_default(),
        product_type: get_str(fields, "type").unwrap_or_else(|| "Other".to_string()),
        is_active: get_bool(fields, "isActive").unwrap_or(true),
        pass_count: get_i64(fields, "passCount"),
        validity_days: get_i64(fields, "validityDays"),
        duration_hours: get_f64(fields, "durationHours"),
        track_stock: get_bool(fields, "trackStock").unwrap_or(false),
        stock_count: get_i64(fields, "stockCount").unwrap_or(0),
    })
}

fn decode_member(doc: &Value) -> Option<Member> {
    let id = doc_id_from_name(doc)?;
    let fields = doc.get("fields")?.as_object()?;
    let name = get_str(fields, "name").unwrap_or_else(|| "Member".to_string());
    Some(Member {
        id,
        name,
        email: get_str(fields, "email").unwrap_or_default(),
        phone: get_str(fields, "phone").unwrap_or_default(),
        pass_type: get_str(fields, "passType").unwrap_or_default(),
        pass_start_date: get_str(fields, "passStartDate").unwrap_or_default(),
        pass_expiry_date: get_str(fields, "passExpiryDate").unwrap_or_default(),
        is_checked_in: get_bool(fields, "isCheckedIn").unwrap_or(false),
        loyalty_points: get_f64(fields, "loyaltyPoints").unwrap_or(0.0),
        remaining_passes: get_i64(fields, "remainingPasses").unwrap_or(0),
        wifi_code: get_str(fields, "wifiCode").unwrap_or_default(),
    })
}

fn decode_sale(doc: &Value) -> Option<SaleRecord> {
    let id = doc_id_from_name(doc)?;
    let fields = doc.get("fields")?.as_object()?;
    let cart = fields
        .get("cart")
        .and_then(|c| c.get("arrayValue"))
        .and_then(|a| a.get("values"))
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| {
                    let m = v.get("mapValue")?.get("fields")?.as_object()?;
                    Some(CartItem {
                        product_id: get_str(m, "productId").unwrap_or_default(),
                        name: get_str(m, "name").unwrap_or_else(|| "Item".to_string()),
                        quantity: get_i64(m, "quantity").unwrap_or(1),
                        price: get_f64(m, "price").unwrap_or(0.0),
                    })
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Some(SaleRecord {
        id,
        timestamp_iso: get_str(fields, "timestamp").unwrap_or_default(),
        amount: get_f64(fields, "amount").unwrap_or(0.0),
        description: get_str(fields, "description").unwrap_or_default(),
        member_id: get_str(fields, "memberId"),
        member_name: get_str(fields, "memberName").unwrap_or_else(|| "Walk-in".to_string()),
        payment_method: get_str(fields, "paymentMethod").unwrap_or_else(|| "Cash".to_string()),
        status: get_str(fields, "status").unwrap_or_else(|| "active".to_string()),
        cart,
        discount_amount: get_f64(fields, "discountAmount").unwrap_or(0.0),
        points_earned: get_f64(fields, "pointsEarned").unwrap_or(0.0),
        points_redeemed: get_f64(fields, "pointsRedeemed").unwrap_or(0.0),
        pass_start_date: get_str(fields, "passStartDate"),
        pass_expiry_date: get_str(fields, "passExpiryDate"),
        wifi_code: get_str(fields, "wifiCode"),
        sync_status: "synced".to_string(),
        sync_error: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ExistingMemberUpdatePayload, NewGuestMemberPayload, StockDeduction};

    #[test]
    fn test_build_commit_request_existing_member_with_stock_and_transforms() {
        let payload = QueuedSalePayload {
            sale_id: "sale123".into(),
            tx_id: Some("tx123".into()),
            timestamp_iso: "2026-11-25T10:00:00Z".into(),
            amount: 25.0,
            description: "1x Month Pass, 2x Espresso".into(),
            member_id: Some("mem1".into()),
            member_name: "Amine".into(),
            member_email: Some("amine@example.com".into()),
            phone: "55123456".into(),
            payment_method: "Cash".into(),
            cart: vec![CartItem {
                product_id: "prod1".into(),
                name: "Espresso".into(),
                quantity: 2,
                price: 3.5,
            }],
            discount_amount: 0.0,
            points_earned: 1.25,
            points_redeemed: 0.0,
            pass_start_date: Some("2026-11-25T10:00:00Z".into()),
            pass_expiry_date: Some("2026-12-25T10:00:00Z".into()),
            wifi_code: Some("ABC234".into()),
            new_guest_member: None,
            existing_member_update: Some(ExistingMemberUpdatePayload {
                member_id: "mem1".into(),
                points_change: 1.25,
                pass_start_date: Some("2026-11-25T10:00:00Z".into()),
                pass_expiry_date: Some("2026-12-25T10:00:00Z".into()),
                pass_type: Some("Month Pass".into()),
                wifi_code: Some("ABC234".into()),
                is_checked_in: Some(false),
                check_in_time: None,
                remaining_passes_delta: 0,
            }),
            stock_deductions: vec![StockDeduction {
                product_id: "prod1".into(),
                delta: -2,
            }],
        };

        let commit = build_commit_request("demo-project-1", &payload);
        let writes = commit["writes"].as_array().unwrap();
        assert_eq!(writes.len(), 4);
        assert_eq!(writes[0]["currentDocument"]["exists"], false);
        assert_eq!(
            writes[0]["updateTransforms"][0]["setToServerValue"],
            "REQUEST_TIME"
        );
        assert_eq!(writes[1]["update"]["fields"]["paymentAccount"]["stringValue"], "Cash Box");
        assert!(writes[2]["updateMask"]["fieldPaths"]
            .as_array()
            .unwrap()
            .contains(&json!("passExpiryDate")));
        assert_eq!(
            writes[2]["updateTransforms"][0]["increment"]["doubleValue"],
            1.25
        );
        assert_eq!(
            writes[3]["transform"]["fieldTransforms"][0]["increment"]["integerValue"],
            "-2"
        );
    }

    #[test]
    fn test_build_commit_request_walkin_guest() {
        let payload = QueuedSalePayload {
            sale_id: "sale_guest".into(),
            tx_id: Some("tx_guest".into()),
            timestamp_iso: "2026-11-25T10:00:00Z".into(),
            amount: 18.0,
            description: "1x Day Pass".into(),
            member_id: Some("guest1".into()),
            member_name: "Walk-in Guest".into(),
            member_email: Some("guest-1@guest.local".into()),
            phone: "".into(),
            payment_method: "Card".into(),
            cart: vec![],
            discount_amount: 0.0,
            points_earned: 0.9,
            points_redeemed: 0.0,
            pass_start_date: Some("2026-11-25T10:00:00Z".into()),
            pass_expiry_date: Some("2026-11-25T23:59:59Z".into()),
            wifi_code: Some("XYZ789".into()),
            new_guest_member: Some(NewGuestMemberPayload {
                member_id: "guest1".into(),
                name: "Walk-in Guest".into(),
                email: "guest-1@guest.local".into(),
                pass_type: "Day Pass".into(),
                pass_start_date: "2026-11-25T10:00:00Z".into(),
                pass_expiry_date: "2026-11-25T23:59:59Z".into(),
                wifi_code: Some("XYZ789".into()),
                is_checked_in: true,
                check_in_time: Some("2026-11-25T10:00:00Z".into()),
                loyalty_points: 0.9,
                remaining_passes: None,
            }),
            existing_member_update: None,
            stock_deductions: vec![],
        };

        let commit = build_commit_request("demo-project-2", &payload);
        let writes = commit["writes"].as_array().unwrap();
        assert_eq!(writes.len(), 3);
        assert_eq!(
            writes[1]["update"]["fields"]["paymentAccount"]["stringValue"],
            "Bank Account"
        );
        assert_eq!(
            writes[2]["update"]["name"],
            "projects/demo-project-2/databases/(default)/documents/members/guest1"
        );
    }
}
