use std::path::PathBuf;

use directories::ProjectDirs;
use rusqlite::{params, Connection, OptionalExtension};

use crate::models::{
    AuthSession, BusinessSettings, Member, OmadaSettings, PrinterSettings, Product,
    QueuedSalePayload, SaleRecord, SyncSnapshot,
};

pub struct Database {
    conn: Connection,
}

pub fn load_last_active_site() -> String {
    if let Some(dirs) = ProjectDirs::from("com", "englishmanagement", "english-center-pos-linux") {
        let path = dirs.data_local_dir().join("active_site.txt");
        if let Ok(raw) = std::fs::read_to_string(path) {
            let trimmed = raw.trim().to_string();
            if !trimmed.is_empty() {
                return trimmed;
            }
        }
    }
    "primary".to_string()
}

pub fn save_last_active_site(site_id: &str) {
    if let Some(dirs) = ProjectDirs::from("com", "englishmanagement", "english-center-pos-linux") {
        let dir = dirs.data_local_dir();
        if std::fs::create_dir_all(dir).is_ok() {
            let _ = std::fs::write(dir.join("active_site.txt"), site_id);
        }
    }
}

pub fn load_printer_settings() -> PrinterSettings {
    if let Some(dirs) = ProjectDirs::from("com", "englishmanagement", "english-center-pos-linux") {
        let path = dirs.data_local_dir().join("printer.json");
        if let Ok(raw) = std::fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<PrinterSettings>(&raw) {
                return parsed;
            }
        }
    }
    PrinterSettings::default()
}

pub fn save_printer_settings(settings: &PrinterSettings) {
    if let Some(dirs) = ProjectDirs::from("com", "englishmanagement", "english-center-pos-linux") {
        let dir = dirs.data_local_dir();
        if std::fs::create_dir_all(dir).is_ok() {
            if let Ok(json) = serde_json::to_string_pretty(settings) {
                let _ = std::fs::write(dir.join("printer.json"), json);
            }
        }
    }
}

impl Database {
    pub fn open_for_site(site_id: &str) -> Result<Self, String> {
        let dirs = ProjectDirs::from("com", "englishmanagement", "english-center-pos-linux")
            .ok_or_else(|| "Unable to determine local data directory".to_string())?;
        let data_dir: PathBuf = dirs.data_local_dir().to_path_buf();
        std::fs::create_dir_all(&data_dir)
            .map_err(|e| format!("Failed creating local data directory: {e}"))?;

        let safe_site: String = site_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .collect();
        let db_path = data_dir.join(format!("pos_{}.db", if safe_site.is_empty() { "default" } else { safe_site.as_str() }));
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Failed opening SQLite database at {}: {e}", db_path.display()))?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&db_path, std::fs::Permissions::from_mode(0o600));
        }

        let db = Self { conn };
        db.init_schema()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed opening in-memory SQLite database: {e}"))?;
        let db = Self { conn };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), String> {
        self.conn
            .execute_batch(
                "
                PRAGMA journal_mode = WAL;
                PRAGMA foreign_keys = ON;

                CREATE TABLE IF NOT EXISTS app_state (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS products (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    price REAL NOT NULL,
                    level TEXT NOT NULL,
                    product_type TEXT NOT NULL,
                    is_active INTEGER NOT NULL,
                    pass_count INTEGER,
                    validity_days INTEGER,
                    duration_hours REAL,
                    track_stock INTEGER NOT NULL,
                    stock_count INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS members (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    phone TEXT NOT NULL,
                    pass_type TEXT NOT NULL,
                    pass_start_date TEXT NOT NULL,
                    pass_expiry_date TEXT NOT NULL,
                    is_checked_in INTEGER NOT NULL,
                    loyalty_points REAL NOT NULL,
                    remaining_passes INTEGER NOT NULL,
                    wifi_code TEXT NOT NULL,
                    local_only INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS sales_local (
                    id TEXT PRIMARY KEY,
                    timestamp_iso TEXT NOT NULL,
                    amount REAL NOT NULL,
                    description TEXT NOT NULL,
                    member_id TEXT,
                    member_name TEXT NOT NULL,
                    payment_method TEXT NOT NULL,
                    status TEXT NOT NULL,
                    cart_json TEXT NOT NULL,
                    discount_amount REAL NOT NULL,
                    points_earned REAL NOT NULL,
                    points_redeemed REAL NOT NULL,
                    pass_start_date TEXT,
                    pass_expiry_date TEXT,
                    wifi_code TEXT,
                    sync_status TEXT NOT NULL,
                    sync_error TEXT
                );

                CREATE TABLE IF NOT EXISTS sync_queue (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sale_id TEXT NOT NULL UNIQUE,
                    payload_json TEXT NOT NULL,
                    status TEXT NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    last_error TEXT,
                    created_at TEXT NOT NULL
                );
                ",
            )
            .map_err(|e| format!("Failed initializing SQLite schema: {e}"))
    }

    fn set_state(&self, key: &str, value: &str) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO app_state (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map_err(|e| format!("Failed saving app_state '{key}': {e}"))?;
        Ok(())
    }

    fn get_state(&self, key: &str) -> Result<Option<String>, String> {
        self.conn
            .query_row(
                "SELECT value FROM app_state WHERE key = ?1",
                params![key],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|e| format!("Failed reading app_state '{key}': {e}"))
    }

    pub fn load_auth_session(&self) -> Result<Option<AuthSession>, String> {
        let Some(raw) = self.get_state("auth_session")? else {
            return Ok(None);
        };
        serde_json::from_str(&raw)
            .map(Some)
            .map_err(|e| format!("Invalid cached session JSON: {e}"))
    }

    pub fn save_auth_session(&self, session: &AuthSession) -> Result<(), String> {
        let json = serde_json::to_string(session)
            .map_err(|e| format!("Failed serializing session: {e}"))?;
        self.set_state("auth_session", &json)
    }

    pub fn clear_auth_session(&self) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM app_state WHERE key = 'auth_session'", [])
            .map_err(|e| format!("Failed clearing session: {e}"))?;
        Ok(())
    }

    pub fn save_business_settings(&self, biz: &BusinessSettings) -> Result<(), String> {
        let json = serde_json::to_string(biz)
            .map_err(|e| format!("Failed serializing business settings: {e}"))?;
        self.set_state("business_settings", &json)
    }

    pub fn save_omada_settings(&self, omada: &OmadaSettings) -> Result<(), String> {
        let json = serde_json::to_string(omada)
            .map_err(|e| format!("Failed serializing omada settings: {e}"))?;
        self.set_state("omada_settings", &json)
    }

    pub fn save_last_sync_at(&self, iso: &str) -> Result<(), String> {
        self.set_state("last_sync_at", iso)
    }

    pub fn record_offline_sale(
        &mut self,
        queued: &QueuedSalePayload,
        sale: &SaleRecord,
    ) -> Result<(), String> {
        let cart_json = serde_json::to_string(&sale.cart)
            .map_err(|e| format!("Failed serializing cart: {e}"))?;
        let payload_json = serde_json::to_string(queued)
            .map_err(|e| format!("Failed serializing queued sale: {e}"))?;

        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting sale SQLite transaction: {e}"))?;

        tx.execute(
            "INSERT INTO sales_local (
                id, timestamp_iso, amount, description, member_id, member_name, payment_method,
                status, cart_json, discount_amount, points_earned, points_redeemed,
                pass_start_date, pass_expiry_date, wifi_code, sync_status, sync_error
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
            params![
                sale.id,
                sale.timestamp_iso,
                sale.amount,
                sale.description,
                sale.member_id,
                sale.member_name,
                sale.payment_method,
                sale.status,
                cart_json,
                sale.discount_amount,
                sale.points_earned,
                sale.points_redeemed,
                sale.pass_start_date,
                sale.pass_expiry_date,
                sale.wifi_code,
                sale.sync_status,
                sale.sync_error,
            ],
        )
        .map_err(|e| format!("Failed inserting sales_local: {e}"))?;

        tx.execute(
            "INSERT INTO sync_queue (sale_id, payload_json, status, attempts, last_error, created_at)
             VALUES (?1, ?2, 'pending', 0, NULL, ?3)",
            params![sale.id, payload_json, sale.timestamp_iso],
        )
        .map_err(|e| format!("Failed inserting sync_queue: {e}"))?;

        for deduction in &queued.stock_deductions {
            tx.execute(
                "UPDATE products SET stock_count = stock_count + ?1 WHERE id = ?2",
                params![deduction.delta, deduction.product_id],
            )
            .map_err(|e| format!("Failed updating local stock: {e}"))?;
        }

        if let Some(ref guest) = queued.new_guest_member {
            tx.execute(
                "INSERT OR REPLACE INTO members (
                    id, name, email, phone, pass_type, pass_start_date, pass_expiry_date,
                    is_checked_in, loyalty_points, remaining_passes, wifi_code, local_only
                ) VALUES (?1, ?2, ?3, '', ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1)",
                params![
                    guest.member_id,
                    guest.name,
                    guest.email,
                    guest.pass_type,
                    guest.pass_start_date,
                    guest.pass_expiry_date,
                    if guest.is_checked_in { 1 } else { 0 },
                    guest.loyalty_points,
                    guest.remaining_passes.unwrap_or(0),
                    guest.wifi_code.clone().unwrap_or_default(),
                ],
            )
            .map_err(|e| format!("Failed inserting local walk-in guest: {e}"))?;
        } else if let Some(ref upd) = queued.existing_member_update {
            tx.execute(
                "UPDATE members SET
                    loyalty_points = loyalty_points + ?1,
                    remaining_passes = remaining_passes + ?2,
                    pass_start_date = COALESCE(?3, pass_start_date),
                    pass_expiry_date = COALESCE(?4, pass_expiry_date),
                    pass_type = COALESCE(?5, pass_type),
                    wifi_code = COALESCE(?6, wifi_code),
                    is_checked_in = COALESCE(?7, is_checked_in)
                 WHERE id = ?8",
                params![
                    upd.points_change,
                    upd.remaining_passes_delta,
                    upd.pass_start_date,
                    upd.pass_expiry_date,
                    upd.pass_type,
                    upd.wifi_code,
                    upd.is_checked_in.map(|b| if b { 1 } else { 0 }),
                    upd.member_id,
                ],
            )
            .map_err(|e| format!("Failed updating local member cache: {e}"))?;
        }

        tx.commit()
            .map_err(|e| format!("Failed committing local sale transaction: {e}"))
    }

    pub fn get_pending_queue(&self) -> Result<Vec<(i64, QueuedSalePayload)>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, payload_json FROM sync_queue WHERE status = 'pending' ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed preparing queue query: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                let id: i64 = row.get(0)?;
                let raw: String = row.get(1)?;
                Ok((id, raw))
            })
            .map_err(|e| format!("Failed querying pending queue: {e}"))?;

        let mut out = Vec::new();
        for row in rows {
            let (id, raw) = row.map_err(|e| format!("Failed reading queue row: {e}"))?;
            let payload: QueuedSalePayload = serde_json::from_str(&raw)
                .map_err(|e| format!("Corrupt queued sale JSON for row {id}: {e}"))?;
            out.push((id, payload));
        }
        Ok(out)
    }

    pub fn mark_queue_synced(&mut self, queue_id: i64, sale_id: &str) -> Result<(), String> {
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting mark_queue_synced tx: {e}"))?;
        tx.execute(
            "UPDATE sync_queue SET status = 'synced', attempts = attempts + 1, last_error = NULL WHERE id = ?1",
            params![queue_id],
        )
        .map_err(|e| format!("Failed updating sync_queue synced: {e}"))?;
        tx.execute(
            "UPDATE sales_local SET sync_status = 'synced', sync_error = NULL WHERE id = ?1",
            params![sale_id],
        )
        .map_err(|e| format!("Failed updating sales_local synced: {e}"))?;
        tx.execute(
            "UPDATE members SET local_only = 0 WHERE id = (SELECT member_id FROM sales_local WHERE id = ?1)",
            params![sale_id],
        )
        .map_err(|e| format!("Failed clearing local_only member flag: {e}"))?;
        tx.commit().map_err(|e| format!("Commit error: {e}"))
    }

    pub fn mark_queue_failed(
        &mut self,
        queue_id: i64,
        sale_id: &str,
        error: &str,
    ) -> Result<(), String> {
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting mark_queue_failed tx: {e}"))?;
        tx.execute(
            "UPDATE sync_queue SET status = 'failed', attempts = attempts + 1, last_error = ?1 WHERE id = ?2",
            params![error, queue_id],
        )
        .map_err(|e| format!("Failed updating sync_queue failed: {e}"))?;
        tx.execute(
            "UPDATE sales_local SET sync_status = 'failed', sync_error = ?1 WHERE id = ?2",
            params![error, sale_id],
        )
        .map_err(|e| format!("Failed updating sales_local failed: {e}"))?;
        tx.commit().map_err(|e| format!("Commit error: {e}"))
    }

    pub fn reset_failed_to_pending(&mut self) -> Result<usize, String> {
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting reset_failed tx: {e}"))?;
        let count = tx
            .execute(
                "UPDATE sync_queue SET status = 'pending', last_error = NULL WHERE status = 'failed'",
                [],
            )
            .map_err(|e| format!("Failed resetting queue status: {e}"))?;
        tx.execute(
            "UPDATE sales_local SET sync_status = 'pending', sync_error = NULL WHERE sync_status = 'failed'",
            [],
        )
        .map_err(|e| format!("Failed resetting sales_local status: {e}"))?;
        tx.commit().map_err(|e| format!("Commit error: {e}"))?;
        Ok(count)
    }

    pub fn replace_products(&mut self, products: &[Product]) -> Result<(), String> {
        let pending = self.get_pending_queue()?;
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting replace_products tx: {e}"))?;
        tx.execute("DELETE FROM products", [])
            .map_err(|e| format!("Failed clearing products: {e}"))?;

        for p in products {
            tx.execute(
                "INSERT INTO products (
                    id, name, price, level, product_type, is_active,
                    pass_count, validity_days, duration_hours, track_stock, stock_count
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    p.id,
                    p.name,
                    p.price,
                    p.level,
                    p.product_type,
                    if p.is_active { 1 } else { 0 },
                    p.pass_count,
                    p.validity_days,
                    p.duration_hours,
                    if p.track_stock { 1 } else { 0 },
                    p.stock_count,
                ],
            )
            .map_err(|e| format!("Failed inserting product {}: {e}", p.id))?;
        }

        // Preserve unsynced local stock deductions on top of fresh server catalog
        for (_qid, item) in &pending {
            for d in &item.stock_deductions {
                tx.execute(
                    "UPDATE products SET stock_count = stock_count + ?1 WHERE id = ?2",
                    params![d.delta, d.product_id],
                )
                .map_err(|e| format!("Failed re-applying pending stock delta: {e}"))?;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed committing products cache: {e}"))
    }

    pub fn replace_members(&mut self, members: &[Member]) -> Result<(), String> {
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting replace_members tx: {e}"))?;
        tx.execute("DELETE FROM members WHERE local_only = 0", [])
            .map_err(|e| format!("Failed clearing synced members: {e}"))?;

        for m in members {
            tx.execute(
                "INSERT OR IGNORE INTO members (
                    id, name, email, phone, pass_type, pass_start_date, pass_expiry_date,
                    is_checked_in, loyalty_points, remaining_passes, wifi_code, local_only
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0)",
                params![
                    m.id,
                    m.name,
                    m.email,
                    m.phone,
                    m.pass_type,
                    m.pass_start_date,
                    m.pass_expiry_date,
                    if m.is_checked_in { 1 } else { 0 },
                    m.loyalty_points,
                    m.remaining_passes,
                    m.wifi_code,
                ],
            )
            .map_err(|e| format!("Failed inserting member {}: {e}", m.id))?;
        }

        tx.commit()
            .map_err(|e| format!("Failed committing members cache: {e}"))
    }

    pub fn upsert_remote_sales(&mut self, sales: &[SaleRecord]) -> Result<(), String> {
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("Failed starting upsert_remote_sales tx: {e}"))?;

        tx.execute("DELETE FROM sales_local WHERE sync_status = 'synced'", [])
            .map_err(|e| format!("Failed pruning synced remote sales: {e}"))?;

        for s in sales {
            let cart_json = serde_json::to_string(&s.cart).unwrap_or_else(|_| "[]".to_string());
            tx.execute(
                "INSERT OR IGNORE INTO sales_local (
                    id, timestamp_iso, amount, description, member_id, member_name, payment_method,
                    status, cart_json, discount_amount, points_earned, points_redeemed,
                    pass_start_date, pass_expiry_date, wifi_code, sync_status, sync_error
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 'synced', NULL)",
                params![
                    s.id,
                    s.timestamp_iso,
                    s.amount,
                    s.description,
                    s.member_id,
                    s.member_name,
                    s.payment_method,
                    s.status,
                    cart_json,
                    s.discount_amount,
                    s.points_earned,
                    s.points_redeemed,
                    s.pass_start_date,
                    s.pass_expiry_date,
                    s.wifi_code,
                ],
            )
            .map_err(|e| format!("Failed inserting remote sale {}: {e}", s.id))?;
        }

        tx.commit()
            .map_err(|e| format!("Failed committing remote sales cache: {e}"))
    }

    pub fn load_snapshot(&self) -> Result<SyncSnapshot, String> {
        let mut products = Vec::new();
        {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT id, name, price, level, product_type, is_active,
                            pass_count, validity_days, duration_hours, track_stock, stock_count
                     FROM products ORDER BY product_type ASC, price ASC, name ASC",
                )
                .map_err(|e| format!("Failed reading products: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    Ok(Product {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        price: row.get(2)?,
                        level: row.get(3)?,
                        product_type: row.get(4)?,
                        is_active: row.get::<_, i64>(5)? != 0,
                        pass_count: row.get(6)?,
                        validity_days: row.get(7)?,
                        duration_hours: row.get(8)?,
                        track_stock: row.get::<_, i64>(9)? != 0,
                        stock_count: row.get(10)?,
                    })
                })
                .map_err(|e| format!("Failed querying products: {e}"))?;
            for row in rows {
                products.push(row.map_err(|e| format!("Product row decode failed: {e}"))?);
            }
        }

        let mut members = Vec::new();
        {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT id, name, email, phone, pass_type, pass_start_date, pass_expiry_date,
                            is_checked_in, loyalty_points, remaining_passes, wifi_code
                     FROM members ORDER BY name ASC",
                )
                .map_err(|e| format!("Failed reading members: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    Ok(Member {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        email: row.get(2)?,
                        phone: row.get(3)?,
                        pass_type: row.get(4)?,
                        pass_start_date: row.get(5)?,
                        pass_expiry_date: row.get(6)?,
                        is_checked_in: row.get::<_, i64>(7)? != 0,
                        loyalty_points: row.get(8)?,
                        remaining_passes: row.get(9)?,
                        wifi_code: row.get(10)?,
                    })
                })
                .map_err(|e| format!("Failed querying members: {e}"))?;
            for row in rows {
                members.push(row.map_err(|e| format!("Member row decode failed: {e}"))?);
            }
        }

        let mut recent_sales = Vec::new();
        {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT id, timestamp_iso, amount, description, member_id, member_name,
                            payment_method, status, cart_json, discount_amount, points_earned,
                            points_redeemed, pass_start_date, pass_expiry_date, wifi_code,
                            sync_status, sync_error
                     FROM sales_local ORDER BY timestamp_iso DESC LIMIT 120",
                )
                .map_err(|e| format!("Failed reading sales_local: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    let cart_json: String = row.get(8)?;
                    let cart = serde_json::from_str(&cart_json).unwrap_or_default();
                    Ok(SaleRecord {
                        id: row.get(0)?,
                        timestamp_iso: row.get(1)?,
                        amount: row.get(2)?,
                        description: row.get(3)?,
                        member_id: row.get(4)?,
                        member_name: row.get(5)?,
                        payment_method: row.get(6)?,
                        status: row.get(7)?,
                        cart,
                        discount_amount: row.get(9)?,
                        points_earned: row.get(10)?,
                        points_redeemed: row.get(11)?,
                        pass_start_date: row.get(12)?,
                        pass_expiry_date: row.get(13)?,
                        wifi_code: row.get(14)?,
                        sync_status: row.get(15)?,
                        sync_error: row.get(16)?,
                    })
                })
                .map_err(|e| format!("Failed querying sales_local: {e}"))?;
            for row in rows {
                recent_sales.push(row.map_err(|e| format!("Sale row decode failed: {e}"))?);
            }
        }

        let business = match self.get_state("business_settings")? {
            Some(raw) => serde_json::from_str(&raw).unwrap_or_default(),
            None => BusinessSettings::default(),
        };
        let omada = match self.get_state("omada_settings")? {
            Some(raw) => serde_json::from_str(&raw).unwrap_or_default(),
            None => OmadaSettings::default(),
        };
        let last_sync_at = self.get_state("last_sync_at")?;

        let pending_count: usize = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM sync_queue WHERE status = 'pending'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .map(|v| v.max(0) as usize)
            .unwrap_or(0);

        let failed_count: usize = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM sync_queue WHERE status = 'failed'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .map(|v| v.max(0) as usize)
            .unwrap_or(0);

        Ok(SyncSnapshot {
            products,
            members,
            recent_sales,
            business,
            omada,
            pending_count,
            failed_count,
            last_sync_at,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::logic::build_queued_sale;
    use crate::models::CartItem;
    use chrono::TimeZone;

    #[test]
    fn test_offline_sale_and_stock_preservation() {
        let mut db = Database::open_in_memory().unwrap();
        let initial_products = vec![
            Product {
                id: "drink1".into(),
                name: "Espresso".into(),
                price: 3.5,
                level: "Standard".into(),
                product_type: "Drink".into(),
                is_active: true,
                pass_count: None,
                validity_days: None,
                duration_hours: None,
                track_stock: true,
                stock_count: 10,
            },
            Product {
                id: "pass1".into(),
                name: "Day Pass".into(),
                price: 18.0,
                level: "Standard".into(),
                product_type: "Day Pass".into(),
                is_active: true,
                pass_count: None,
                validity_days: None,
                duration_hours: None,
                track_stock: false,
                stock_count: 0,
            },
        ];
        db.replace_products(&initial_products).unwrap();

        let cart = vec![
            CartItem {
                product_id: "drink1".into(),
                name: "Espresso".into(),
                quantity: 3,
                price: 3.5,
            },
            CartItem {
                product_id: "pass1".into(),
                name: "Day Pass".into(),
                quantity: 1,
                price: 18.0,
            },
        ];
        let now = chrono::Utc.with_ymd_and_hms(2026, 11, 25, 10, 0, 0).unwrap();
        let (queued, sale) = build_queued_sale(
            now,
            &cart,
            &initial_products,
            None,
            None,
            "Cash",
            0.0,
            0.0,
            true,
        );

        db.record_offline_sale(&queued, &sale).unwrap();

        // Refresh catalog from remote while sale is still pending; stock deduction must persist
        db.replace_products(&initial_products).unwrap();
        let snap = db.load_snapshot().unwrap();
        let espresso = snap.products.iter().find(|p| p.id == "drink1").unwrap();
        assert_eq!(espresso.stock_count, 7);
        assert_eq!(snap.pending_count, 1);
        assert_eq!(snap.members.len(), 1);

        let pending = db.get_pending_queue().unwrap();
        assert_eq!(pending.len(), 1);
        db.mark_queue_failed(pending[0].0, &pending[0].1.sale_id, "network offline")
            .unwrap();
        assert_eq!(db.load_snapshot().unwrap().failed_count, 1);
        assert_eq!(db.reset_failed_to_pending().unwrap(), 1);
        db.mark_queue_synced(pending[0].0, &pending[0].1.sale_id).unwrap();
        assert_eq!(db.load_snapshot().unwrap().pending_count, 0);
    }

    #[test]
    fn test_printer_settings_defaults_and_roundtrip() {
        let defaults = PrinterSettings::default();
        assert!(defaults.auto_print_on_sale);
        assert!(defaults.printer_name.is_empty());
        assert!(!defaults.raw_escpos);

        let custom = PrinterSettings {
            auto_print_on_sale: false,
            printer_name: "EPSON_TM_T20".to_string(),
            raw_escpos: true,
        };
        let raw = serde_json::to_string(&custom).unwrap();
        let decoded: PrinterSettings = serde_json::from_str(&raw).unwrap();
        assert_eq!(decoded, custom);
    }
}
