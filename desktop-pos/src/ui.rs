use std::sync::mpsc::{self, Receiver, Sender};

use chrono::{DateTime, Local, Utc};
use eframe::egui;

use crate::db::{
    load_last_active_site, load_printer_settings, save_last_active_site, save_printer_settings,
};
use crate::logic::{
    build_queued_sale, classify_cart_pass, format_display_timestamp, list_cups_printers,
    print_receipt_linux, render_receipt_text, render_test_receipt_text,
};
use crate::models::{
    AuthSession, CartItem, Member, PrinterSettings, Product, SaleRecord, SyncSnapshot,
};
use crate::sites::{find_site, format_currency, preset_sites, SiteConfig};
use crate::sync::{SyncCommand, SyncEvent, SyncHandle};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ActiveTab {
    Cashbox,
    SalesQueue,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ProductFilter {
    All,
    Passes,
    Products,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum NoticeKind {
    Info,
    Success,
    Error,
}

enum CartAction {
    Increment(String),
    Decrement(String),
    Remove(String),
}

pub struct PosApp {
    sync: SyncHandle,
    active_site: SiteConfig,
    session: Option<AuthSession>,
    snapshot: SyncSnapshot,
    is_online: bool,
    status_note: String,

    // Navigation & feedback
    active_tab: ActiveTab,
    notice: Option<(NoticeKind, String)>,

    // Login screen state
    login_email: String,
    login_password: String,
    is_logging_in: bool,

    // Cashbox state
    product_search: String,
    product_filter: ProductFilter,
    member_search: String,
    selected_member: Option<Member>,
    custom_guest_name: String,
    cart: Vec<CartItem>,
    manual_discount_input: String,
    redeem_points_input: String,
    payment_method: String,

    // Receipt printer & optional preview modal
    printer_settings: PrinterSettings,
    available_printers: Vec<String>,
    print_tx: Sender<(NoticeKind, String)>,
    print_rx: Receiver<(NoticeKind, String)>,
    receipt_modal_open: bool,
    active_receipt_text: String,
    active_receipt_id: String,
    print_feedback: Option<String>,
}

impl Drop for PosApp {
    fn drop(&mut self) {
        let _ = self.sync.tx.send(SyncCommand::Shutdown);
    }
}

impl PosApp {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        cc.egui_ctx.set_visuals(egui::Visuals::light());

        let saved_site_id = load_last_active_site();
        let active_site = find_site(&saved_site_id);
        let sync = SyncHandle::start(active_site.id.clone());
        let printer_settings = load_printer_settings();
        let available_printers = list_cups_printers();
        let (print_tx, print_rx) = mpsc::channel();

        Self {
            sync,
            active_site,
            session: None,
            snapshot: SyncSnapshot::default(),
            is_online: false,
            status_note: "Loading local cache...".to_string(),
            active_tab: ActiveTab::Cashbox,
            notice: None,
            login_email: String::new(),
            login_password: String::new(),
            is_logging_in: false,
            product_search: String::new(),
            product_filter: ProductFilter::All,
            member_search: String::new(),
            selected_member: None,
            custom_guest_name: String::new(),
            cart: Vec::new(),
            manual_discount_input: String::new(),
            redeem_points_input: String::new(),
            payment_method: "Cash".to_string(),
            printer_settings,
            available_printers,
            print_tx,
            print_rx,
            receipt_modal_open: false,
            active_receipt_text: String::new(),
            active_receipt_id: String::new(),
            print_feedback: None,
        }
    }

    fn poll_print_events(&mut self) {
        while let Ok((kind, msg)) = self.print_rx.try_recv() {
            if self.receipt_modal_open {
                self.print_feedback = Some(msg.clone());
            }
            self.notice = Some((kind, msg));
        }
    }

    fn spawn_direct_print(&self, receipt_id: String, receipt_text: String, context_label: String) {
        let tx = self.print_tx.clone();
        let settings = self.printer_settings.clone();
        std::thread::spawn(move || {
            let printer_opt = if settings.printer_name.trim().is_empty() {
                None
            } else {
                Some(settings.printer_name.as_str())
            };
            let result = print_receipt_linux(&receipt_id, &receipt_text, printer_opt, settings.raw_escpos);
            let event = match result {
                Ok(msg) => (NoticeKind::Success, format!("{context_label}: {msg}")),
                Err(err) => (NoticeKind::Error, format!("{context_label}: {err}")),
            };
            let _ = tx.send(event);
        });
    }

    fn poll_sync_events(&mut self) {
        while let Ok(evt) = self.sync.rx.try_recv() {
            match evt {
                SyncEvent::StateReset {
                    site_id,
                    session,
                    snapshot,
                } => {
                    self.active_site = find_site(&site_id);
                    self.session = session;
                    self.snapshot = snapshot;
                    self.is_logging_in = false;
                    self.selected_member = None;
                    self.cart.clear();
                    self.manual_discount_input.clear();
                    self.redeem_points_input.clear();
                    self.status_note = if self.session.is_some() {
                        "Loaded local cache; checking online sync...".to_string()
                    } else {
                        "Sign in once while online to sync workspace database.".to_string()
                    };
                }
                SyncEvent::LoginSucceeded(sess) => {
                    save_last_active_site(&sess.site_id);
                    self.login_password.clear();
                    self.is_logging_in = false;
                    self.session = Some(sess);
                    self.notice = Some((
                        NoticeKind::Success,
                        "Signed in! Syncing products, members, and sales...".to_string(),
                    ));
                }
                SyncEvent::LoginFailed(err) => {
                    self.is_logging_in = false;
                    self.notice = Some((NoticeKind::Error, err));
                }
                SyncEvent::SignedOut => {
                    self.session = None;
                    self.is_online = false;
                    self.cart.clear();
                    self.selected_member = None;
                    self.notice = Some((NoticeKind::Info, "Signed out.".to_string()));
                }
                SyncEvent::SnapshotUpdated {
                    snapshot,
                    online,
                    status_note,
                } => {
                    self.snapshot = snapshot;
                    self.is_online = online;
                    if let Some(ref sel) = self.selected_member {
                        if let Some(refreshed) =
                            self.snapshot.members.iter().find(|m| m.id == sel.id)
                        {
                            self.selected_member = Some(refreshed.clone());
                        }
                    }
                    if let Some(note) = status_note {
                        self.status_note = note;
                    }
                }
                SyncEvent::SaleSavedLocally { sale, snapshot } => {
                    self.snapshot = snapshot;
                    let text = render_receipt_text(
                        &sale,
                        &self.snapshot.business,
                        self.snapshot.omada.is_enabled,
                    );
                    self.active_receipt_id = sale.id.clone();
                    self.active_receipt_text = text.clone();
                    self.print_feedback = None;
                    // Never open the print preview modal automatically — print directly when enabled

                    self.cart.clear();
                    self.selected_member = None;
                    self.custom_guest_name.clear();
                    self.manual_discount_input.clear();
                    self.redeem_points_input.clear();

                    let short_id: String = sale.id.chars().take(8).collect();
                    let sync_state = if self.is_online {
                        "syncing to Firestore"
                    } else {
                        "queued for sync"
                    };

                    if self.printer_settings.auto_print_on_sale {
                        self.spawn_direct_print(
                            sale.id.clone(),
                            text,
                            format!("Sale {short_id}"),
                        );
                        self.notice = Some((
                            NoticeKind::Success,
                            format!(
                                "Sale {short_id} saved ({sync_state}) — sending directly to receipt printer..."
                            ),
                        ));
                    } else {
                        self.notice = Some((
                            NoticeKind::Success,
                            format!("Sale {short_id} saved locally ({sync_state})."),
                        ));
                    }
                }
                SyncEvent::Error(err) => {
                    self.is_logging_in = false;
                    self.notice = Some((NoticeKind::Error, err));
                }
            }
        }
    }

    fn switch_site(&mut self, site_id: &str) {
        save_last_active_site(site_id);
        let _ = self.sync.tx.send(SyncCommand::SwitchSite {
            site_id: site_id.to_string(),
        });
    }

    fn fmt_money(&self, amount: f64) -> String {
        format_currency(
            amount,
            &self.snapshot.business.currency_symbol,
            self.snapshot.business.currency_decimals,
            self.snapshot.business.currency_prefix,
        )
    }

    fn add_to_cart(&mut self, product: Product) {
        if product.product_type == "Month Pass" && self.selected_member.is_none() {
            self.notice = Some((
                NoticeKind::Error,
                "Please select an existing member before adding a Month Pass.".to_string(),
            ));
            return;
        }

        let existing_qty = self
            .cart
            .iter()
            .find(|c| c.product_id == product.id)
            .map(|c| c.quantity)
            .unwrap_or(0);

        if product.track_stock && existing_qty >= product.stock_count {
            self.notice = Some((
                NoticeKind::Error,
                format!(
                    "Out of stock: only {} left for {}.",
                    product.stock_count.max(0),
                    product.name
                ),
            ));
            return;
        }

        if let Some(existing) = self.cart.iter_mut().find(|c| c.product_id == product.id) {
            existing.quantity += 1;
        } else {
            self.cart.push(CartItem {
                product_id: product.id,
                name: product.name,
                quantity: 1,
                price: product.price,
            });
        }
    }

    fn apply_cart_action(&mut self, action: CartAction) {
        match action {
            CartAction::Increment(pid) => {
                if let Some(prod) = self.snapshot.products.iter().find(|p| p.id == pid).cloned() {
                    self.add_to_cart(prod);
                } else if let Some(item) = self.cart.iter_mut().find(|i| i.product_id == pid) {
                    item.quantity += 1;
                }
            }
            CartAction::Decrement(pid) => {
                if let Some(idx) = self.cart.iter().position(|i| i.product_id == pid) {
                    if self.cart[idx].quantity <= 1 {
                        self.cart.remove(idx);
                    } else {
                        self.cart[idx].quantity -= 1;
                    }
                }
            }
            CartAction::Remove(pid) => {
                self.cart.retain(|i| i.product_id != pid);
            }
        }
    }

    fn complete_sale(&mut self) {
        if self.cart.is_empty() {
            return;
        }

        let subtotal: f64 = self
            .cart
            .iter()
            .map(|c| c.price * (c.quantity as f64))
            .sum();

        let manual_discount = self
            .manual_discount_input
            .trim()
            .parse::<f64>()
            .unwrap_or(0.0)
            .max(0.0);

        let points_redeemed = if let Some(ref member) = self.selected_member {
            let pts = self
                .redeem_points_input
                .trim()
                .parse::<f64>()
                .unwrap_or(0.0)
                .max(0.0);
            if pts > member.loyalty_points {
                self.notice = Some((
                    NoticeKind::Error,
                    format!(
                        "Not enough loyalty points (available: {:.2}).",
                        member.loyalty_points
                    ),
                ));
                return;
            }
            pts
        } else {
            0.0
        };

        if manual_discount + points_redeemed > subtotal + 0.001 {
            self.notice = Some((
                NoticeKind::Error,
                "Discount + redeemed points cannot exceed cart subtotal.".to_string(),
            ));
            return;
        }

        let (queued, sale) = build_queued_sale(
            Utc::now(),
            &self.cart,
            &self.snapshot.products,
            self.selected_member.as_ref(),
            if self.selected_member.is_none() {
                Some(self.custom_guest_name.as_str())
            } else {
                None
            },
            &self.payment_method,
            manual_discount,
            points_redeemed,
            self.snapshot.omada.is_enabled,
        );

        let _ = self.sync.tx.send(SyncCommand::RecordSale { queued, sale });
    }

    fn open_receipt_for(&mut self, sale: &SaleRecord) {
        self.active_receipt_id = sale.id.clone();
        self.active_receipt_text = render_receipt_text(
            sale,
            &self.snapshot.business,
            self.snapshot.omada.is_enabled,
        );
        self.print_feedback = None;
        self.receipt_modal_open = true;
    }

    fn render_top_bar(&mut self, ui: &mut egui::Ui) {
        ui.horizontal_wrapped(|ui| {
            ui.heading(
                egui::RichText::new("English Center Management")
                    .strong()
                    .color(egui::Color32::from_rgb(30, 41, 59)),
            );
            ui.label(
                egui::RichText::new(self.snapshot.business.name.as_str())
                    .size(13.0)
                    .color(egui::Color32::from_rgb(71, 85, 105)),
            );
            ui.separator();

            // Multi-site switcher
            let mut next_site: Option<String> = None;
            egui::ComboBox::from_id_salt("top_site_selector")
                .selected_text(format!("{} ({})", self.active_site.short_name, self.active_site.project_id))
                .show_ui(ui, |ui| {
                    for s in preset_sites() {
                        if ui
                            .selectable_label(s.id == self.active_site.id, format!("{} — {}", s.name, s.project_id))
                            .clicked()
                            && s.id != self.active_site.id
                        {
                            next_site = Some(s.id);
                        }
                    }
                });
            if let Some(sid) = next_site {
                self.switch_site(&sid);
            }

            ui.separator();

            let (status_label, status_color) = if self.is_online {
                ("Online", egui::Color32::from_rgb(22, 163, 74))
            } else {
                ("Offline", egui::Color32::from_rgb(217, 119, 6))
            };
            ui.label(
                egui::RichText::new(format!("● {status_label}"))
                    .strong()
                    .color(status_color),
            );

            if self.snapshot.pending_count > 0 {
                ui.label(
                    egui::RichText::new(format!("Pending Sync: {}", self.snapshot.pending_count))
                        .strong()
                        .color(egui::Color32::from_rgb(180, 83, 9)),
                );
            }
            if self.snapshot.failed_count > 0 {
                ui.label(
                    egui::RichText::new(format!("Failed: {}", self.snapshot.failed_count))
                        .strong()
                        .color(egui::Color32::from_rgb(220, 38, 38)),
                );
            }

            if ui.button("Sync Now").clicked() {
                let _ = self.sync.tx.send(SyncCommand::SyncNow);
            }

            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui.button("Sign Out").clicked() {
                    let _ = self.sync.tx.send(SyncCommand::SignOut);
                }
                if let Some(ref sess) = self.session {
                    ui.label(
                        egui::RichText::new(sess.email.as_str())
                            .size(12.0)
                            .color(egui::Color32::from_rgb(100, 116, 139)),
                    );
                }
                ui.separator();
                if ui
                    .selectable_label(
                        self.active_tab == ActiveTab::SalesQueue,
                        format!(
                            "Sales & Queue ({})",
                            self.snapshot.pending_count + self.snapshot.failed_count
                        ),
                    )
                    .clicked()
                {
                    self.active_tab = ActiveTab::SalesQueue;
                }
                if ui
                    .selectable_label(self.active_tab == ActiveTab::Cashbox, "Cashbox Register")
                    .clicked()
                {
                    self.active_tab = ActiveTab::Cashbox;
                }
            });
        });

        ui.horizontal(|ui| {
            let sync_line = match &self.snapshot.last_sync_at {
                Some(ts) => format!(
                    "{} | Last sync: {}",
                    self.status_note,
                    format_display_timestamp(ts)
                ),
                None => self.status_note.clone(),
            };
            ui.label(
                egui::RichText::new(sync_line)
                    .size(11.0)
                    .color(egui::Color32::from_rgb(100, 116, 139)),
            );
        });
    }

    fn render_notice(&mut self, ui: &mut egui::Ui) {
        let Some((kind, msg)) = self.notice.clone() else {
            return;
        };
        let (bg, border, fg) = match kind {
            NoticeKind::Info => (
                egui::Color32::from_rgb(239, 246, 255),
                egui::Color32::from_rgb(147, 197, 253),
                egui::Color32::from_rgb(30, 64, 175),
            ),
            NoticeKind::Success => (
                egui::Color32::from_rgb(236, 253, 245),
                egui::Color32::from_rgb(110, 231, 183),
                egui::Color32::from_rgb(6, 95, 70),
            ),
            NoticeKind::Error => (
                egui::Color32::from_rgb(254, 242, 242),
                egui::Color32::from_rgb(252, 165, 165),
                egui::Color32::from_rgb(153, 27, 27),
            ),
        };

        egui::Frame::none()
            .fill(bg)
            .stroke(egui::Stroke::new(1.0_f32, border))
            .rounding(egui::Rounding::same(6.0))
            .inner_margin(egui::Margin::symmetric(10.0, 6.0))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new(msg).color(fg).strong());
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button("Dismiss").clicked() {
                            self.notice = None;
                        }
                    });
                });
            });
    }

    fn render_login(&mut self, ctx: &egui::Context) {
        egui::CentralPanel::default().show(ctx, |ui| {
            ui.vertical_centered(|ui| {
                ui.add_space(70.0);
                egui::Frame::none()
                    .fill(egui::Color32::WHITE)
                    .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(226, 232, 240)))
                    .rounding(egui::Rounding::same(12.0))
                    .inner_margin(egui::Margin::same(24.0))
                    .show(ui, |ui| {
                        ui.set_max_width(420.0);
                        ui.heading("English Center Management — Linux Offline Cashbox");
                        ui.label(
                            egui::RichText::new(
                                "Sign in once while connected to sync products and members to SQLite.",
                            )
                            .size(12.0)
                            .color(egui::Color32::from_rgb(100, 116, 139)),
                        );
                        ui.add_space(16.0);

                        ui.label("Coworking Space");
                        let mut next_site: Option<String> = None;
                        egui::ComboBox::from_id_salt("login_site_select")
                            .selected_text(format!(
                                "{} · {} ({})",
                                self.active_site.name,
                                self.active_site.location,
                                self.active_site.project_id
                            ))
                            .width(380.0)
                            .show_ui(ui, |ui| {
                                for s in preset_sites() {
                                    if ui
                                        .selectable_label(
                                            s.id == self.active_site.id,
                                            format!("{} · {} ({})", s.name, s.location, s.project_id),
                                        )
                                        .clicked()
                                        && s.id != self.active_site.id
                                    {
                                        next_site = Some(s.id);
                                    }
                                }
                            });
                        if let Some(sid) = next_site {
                            self.switch_site(&sid);
                        }

                        ui.add_space(10.0);
                        ui.label("Admin / Cashier Email");
                        ui.add(
                            egui::TextEdit::singleline(&mut self.login_email)
                                .desired_width(380.0)
                                .hint_text("learn@lancercommunities.com"),
                        );

                        ui.add_space(10.0);
                        ui.label("Password");
                        let pw_resp = ui.add(
                            egui::TextEdit::singleline(&mut self.login_password)
                                .password(true)
                                .desired_width(380.0)
                                .hint_text("Password"),
                        );

                        ui.add_space(12.0);
                        self.render_notice(ui);
                        ui.add_space(8.0);

                        let enter_pressed =
                            pw_resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                        let btn = egui::Button::new(
                            egui::RichText::new(if self.is_logging_in {
                                "Signing in..."
                            } else {
                                "Sign In & Sync Local DB"
                            })
                            .color(egui::Color32::WHITE)
                            .strong(),
                        )
                        .fill(egui::Color32::from_rgb(79, 70, 229))
                        .min_size(egui::vec2(380.0, 38.0));

                        if (ui.add_enabled(!self.is_logging_in, btn).clicked() || enter_pressed)
                            && !self.login_email.trim().is_empty()
                            && !self.login_password.is_empty()
                        {
                            self.is_logging_in = true;
                            self.notice = None;
                            let _ = self.sync.tx.send(SyncCommand::Login {
                                email: self.login_email.trim().to_string(),
                                password: self.login_password.clone(),
                            });
                        }
                    });
            });
        });
    }

    fn render_cashbox(&mut self, ctx: &egui::Context) {
        // Right Panel: Customer Selection, Cart, Totals & Complete Sale
        egui::SidePanel::right("cashbox_cart_panel")
            .default_width(430.0)
            .min_width(360.0)
            .max_width(520.0)
            .resizable(true)
            .show(ctx, |ui| {
                ui.heading("Customer & Checkout");
                ui.add_space(6.0);

                // Customer Selector
                let selected_label = match &self.selected_member {
                    Some(m) => format!(
                        "{} ({:.1} pts)",
                        m.name, m.loyalty_points
                    ),
                    None => "Walk-in Guest".to_string(),
                };
                ui.horizontal(|ui| {
                    ui.label("Customer:");
                    ui.label(egui::RichText::new(selected_label.as_str()).strong());
                    if self.selected_member.is_some() && ui.small_button("Walk-in").clicked() {
                        self.selected_member = None;
                        self.redeem_points_input.clear();
                    }
                });

                ui.add(
                    egui::TextEdit::singleline(&mut self.member_search)
                        .desired_width(f32::INFINITY)
                        .hint_text("Search members by name, phone, email, or Wi-Fi code..."),
                );

                let m_query = self.member_search.trim().to_lowercase();
                if !m_query.is_empty() {
                    let mut picked_member: Option<Member> = None;
                    egui::ScrollArea::vertical()
                        .id_salt("member_search_results")
                        .max_height(130.0)
                        .show(ui, |ui| {
                            let mut hits = 0usize;
                            for m in &self.snapshot.members {
                                if m.name.to_lowercase().contains(&m_query)
                                    || m.phone.to_lowercase().contains(&m_query)
                                    || m.email.to_lowercase().contains(&m_query)
                                    || m.wifi_code.to_lowercase().contains(&m_query)
                                {
                                    hits += 1;
                                    let row_label = if m.phone.trim().is_empty() {
                                        format!("{} | {}", m.name, m.pass_type)
                                    } else {
                                        format!("{} · {} | {}", m.name, m.phone, m.pass_type)
                                    };
                                    if ui.button(row_label).clicked() {
                                        picked_member = Some(m.clone());
                                    }
                                    if hits >= 20 {
                                        break;
                                    }
                                }
                            }
                            if hits == 0 {
                                ui.label(
                                    egui::RichText::new("No matching cached members.")
                                        .size(11.0)
                                        .color(egui::Color32::GRAY),
                                );
                            }
                        });
                    if let Some(m) = picked_member {
                        self.selected_member = Some(m);
                        self.member_search.clear();
                    }
                } else if let Some(ref m) = self.selected_member {
                    ui.label(
                        egui::RichText::new(format!(
                            "Pass: {} | Expires: {} | Pts: {:.2}",
                            if m.pass_type.is_empty() { "None" } else { m.pass_type.as_str() },
                            if m.pass_expiry_date.is_empty() {
                                "N/A".to_string()
                            } else {
                                format_display_timestamp(&m.pass_expiry_date)
                            },
                            m.loyalty_points
                        ))
                        .size(11.0)
                        .color(egui::Color32::from_rgb(71, 85, 105)),
                    );
                } else {
                    ui.horizontal(|ui| {
                        ui.label("Guest label:");
                        ui.add(
                            egui::TextEdit::singleline(&mut self.custom_guest_name)
                                .desired_width(210.0)
                                .hint_text("Optional (default: Walk-in Guest)"),
                        );
                    });
                }

                ui.separator();

                // Cart Items
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new(format!("Cart ({})", self.cart.len())).strong());
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if !self.cart.is_empty() && ui.small_button("Clear").clicked() {
                            self.cart.clear();
                        }
                    });
                });

                let mut cart_action: Option<CartAction> = None;
                let mut cart_rows = Vec::new();
                for item in &self.cart {
                    let line_total = self.fmt_money(item.price * (item.quantity as f64));
                    cart_rows.push((item.product_id.clone(), item.name.clone(), item.quantity, line_total));
                }

                egui::ScrollArea::vertical()
                    .id_salt("cart_items_scroll")
                    .max_height(220.0)
                    .show(ui, |ui| {
                        if cart_rows.is_empty() {
                            ui.add_space(16.0);
                            ui.label(
                                egui::RichText::new("Click any pass or product on the left to add it to the cart.")
                                    .color(egui::Color32::from_rgb(148, 163, 184)),
                            );
                        } else {
                            for (pid, name, qty, line_total) in cart_rows {
                                ui.horizontal(|ui| {
                                    ui.label(egui::RichText::new(name.as_str()).strong());
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            if ui.small_button("x").clicked() {
                                                cart_action = Some(CartAction::Remove(pid.clone()));
                                            }
                                            ui.label(egui::RichText::new(line_total.as_str()).monospace());
                                            if ui.small_button("+").clicked() {
                                                cart_action = Some(CartAction::Increment(pid.clone()));
                                            }
                                            ui.label(format!("{qty}"));
                                            if ui.small_button("-").clicked() {
                                                cart_action = Some(CartAction::Decrement(pid.clone()));
                                            }
                                        },
                                    );
                                });
                                ui.separator();
                            }
                        }
                    });
                if let Some(act) = cart_action {
                    self.apply_cart_action(act);
                }

                // Discounts & Payment Method
                let subtotal: f64 = self
                    .cart
                    .iter()
                    .map(|c| c.price * (c.quantity as f64))
                    .sum();
                let manual_discount = self
                    .manual_discount_input
                    .trim()
                    .parse::<f64>()
                    .unwrap_or(0.0)
                    .max(0.0);
                let redeemed = if self.selected_member.is_some() {
                    self.redeem_points_input
                        .trim()
                        .parse::<f64>()
                        .unwrap_or(0.0)
                        .max(0.0)
                } else {
                    0.0
                };
                let total_discount = (manual_discount + redeemed).min(subtotal);
                let final_total = (subtotal - total_discount).max(0.0);

                ui.add_space(6.0);
                egui::Grid::new("checkout_controls_grid")
                    .num_columns(2)
                    .spacing([12.0_f32, 6.0_f32])
                    .show(ui, |ui| {
                        ui.label("Discount");
                        ui.add(
                            egui::TextEdit::singleline(&mut self.manual_discount_input)
                                .desired_width(140.0)
                                .hint_text("0.00"),
                        );
                        ui.end_row();

                        if self.selected_member.is_some() {
                            ui.label("Redeem Points");
                            ui.add(
                                egui::TextEdit::singleline(&mut self.redeem_points_input)
                                    .desired_width(140.0)
                                    .hint_text("0.00"),
                            );
                            ui.end_row();
                        }

                        ui.label("Payment");
                        egui::ComboBox::from_id_salt("payment_method_select")
                            .selected_text(self.payment_method.as_str())
                            .width(140.0)
                            .show_ui(ui, |ui| {
                                for m in ["Cash", "Card", "Bank Transfer", "Pending"] {
                                    ui.selectable_value(&mut self.payment_method, m.to_string(), m);
                                }
                            });
                        ui.end_row();
                    });

                ui.separator();

                let subtotal_str = self.fmt_money(subtotal);
                let total_str = self.fmt_money(final_total);
                ui.horizontal(|ui| {
                    ui.label("Subtotal");
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.label(subtotal_str);
                    });
                });
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new("TOTAL").size(18.0).strong());
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.label(
                            egui::RichText::new(total_str)
                                .size(20.0)
                                .strong()
                                .color(egui::Color32::from_rgb(79, 70, 229)),
                        );
                    });
                });

                if let Some(pass_class) = classify_cart_pass(&self.cart, &self.snapshot.products) {
                    let wifi_note = if self.snapshot.omada.is_enabled {
                        "Auto-generates 6-char Wi-Fi code"
                    } else {
                        "Omada Wi-Fi disabled for this space"
                    };
                    ui.label(
                        egui::RichText::new(format!("Pass: {} · {}", pass_class.pass_type(), wifi_note))
                            .size(11.0)
                            .color(egui::Color32::from_rgb(22, 163, 74)),
                    );
                }

                ui.add_space(10.0);
                let checkout_btn = egui::Button::new(
                    egui::RichText::new(if self.is_online {
                        "Complete Sale & Sync"
                    } else {
                        "Complete Sale (Save Offline)"
                    })
                    .size(15.0)
                    .strong()
                    .color(egui::Color32::WHITE),
                )
                .fill(egui::Color32::from_rgb(16, 185, 129))
                .min_size(egui::vec2(ui.available_width(), 44.0));

                if ui.add_enabled(!self.cart.is_empty(), checkout_btn).clicked() {
                    self.complete_sale();
                }

                ui.add_space(10.0);
                ui.separator();

                let mut refresh_printers = false;
                let mut test_print_clicked = false;
                let mut reprint_last_clicked = false;
                let mut preview_last_clicked = false;
                let mut printer_changed = false;

                let printers_list = self.available_printers.clone();
                let mut selected_printer = self.printer_settings.printer_name.clone();
                let mut auto_print = self.printer_settings.auto_print_on_sale;
                let mut raw_escpos = self.printer_settings.raw_escpos;
                let has_last_receipt = !self.active_receipt_text.is_empty();

                egui::Frame::none()
                    .fill(egui::Color32::from_rgb(248, 250, 252))
                    .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(226, 232, 240)))
                    .rounding(egui::Rounding::same(8.0))
                    .inner_margin(egui::Margin::same(8.0))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new("Receipt Printer").strong().size(12.0));
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.small_button("Test Print").clicked() {
                                    test_print_clicked = true;
                                }
                                if ui.small_button("Refresh").clicked() {
                                    refresh_printers = true;
                                }
                            });
                        });

                        let combo_label = if selected_printer.trim().is_empty() {
                            "System Default (CUPS)".to_string()
                        } else {
                            selected_printer.clone()
                        };
                        egui::ComboBox::from_id_salt("cups_printer_select")
                            .selected_text(combo_label)
                            .width(ui.available_width())
                            .show_ui(ui, |ui| {
                                if ui
                                    .selectable_label(
                                        selected_printer.is_empty(),
                                        "System Default (CUPS)",
                                    )
                                    .clicked()
                                    && !selected_printer.is_empty()
                                {
                                    selected_printer.clear();
                                    printer_changed = true;
                                }
                                for p in &printers_list {
                                    if ui
                                        .selectable_label(selected_printer == *p, p.as_str())
                                        .clicked()
                                        && selected_printer != *p
                                    {
                                        selected_printer = p.clone();
                                        printer_changed = true;
                                    }
                                }
                                if !selected_printer.is_empty()
                                    && !printers_list.iter().any(|p| p == &selected_printer)
                                {
                                    ui.selectable_label(true, format!("{selected_printer} (saved)"));
                                }
                            });

                        ui.horizontal_wrapped(|ui| {
                            if ui
                                .checkbox(&mut auto_print, "Auto-print on sale (no preview)")
                                .changed()
                            {
                                printer_changed = true;
                            }
                            if ui.checkbox(&mut raw_escpos, "Raw ESC/POS cut").changed() {
                                printer_changed = true;
                            }
                        });

                        if has_last_receipt {
                            ui.horizontal(|ui| {
                                if ui.small_button("Reprint Last").clicked() {
                                    reprint_last_clicked = true;
                                }
                                if ui.small_button("Preview Last").clicked() {
                                    preview_last_clicked = true;
                                }
                            });
                        }
                    });

                if printer_changed {
                    self.printer_settings.printer_name = selected_printer;
                    self.printer_settings.auto_print_on_sale = auto_print;
                    self.printer_settings.raw_escpos = raw_escpos;
                    save_printer_settings(&self.printer_settings);
                }
                if refresh_printers {
                    self.available_printers = list_cups_printers();
                    self.notice = Some((
                        NoticeKind::Info,
                        if self.available_printers.is_empty() {
                            "No named CUPS printers found via lpstat; using System Default.".to_string()
                        } else {
                            format!(
                                "Found {} CUPS printer(s): {}",
                                self.available_printers.len(),
                                self.available_printers.join(", ")
                            )
                        },
                    ));
                }
                if test_print_clicked {
                    let test_slip = render_test_receipt_text(&self.snapshot.business);
                    self.spawn_direct_print(
                        "test".to_string(),
                        test_slip,
                        "Test Print".to_string(),
                    );
                }
                if reprint_last_clicked && !self.active_receipt_text.is_empty() {
                    self.spawn_direct_print(
                        self.active_receipt_id.clone(),
                        self.active_receipt_text.clone(),
                        "Reprint".to_string(),
                    );
                }
                if preview_last_clicked && !self.active_receipt_text.is_empty() {
                    self.print_feedback = None;
                    self.receipt_modal_open = true;
                }
            });

        // Main Left Panel: Catalog Search + Filter + Items
        egui::CentralPanel::default().show(ctx, |ui| {
            self.render_notice(ui);
            ui.add_space(6.0);

            ui.horizontal(|ui| {
                ui.add(
                    egui::TextEdit::singleline(&mut self.product_search)
                        .desired_width(280.0)
                        .hint_text("Filter passes or products..."),
                );
                if ui
                    .selectable_label(self.product_filter == ProductFilter::All, "All")
                    .clicked()
                {
                    self.product_filter = ProductFilter::All;
                }
                if ui
                    .selectable_label(self.product_filter == ProductFilter::Passes, "Passes")
                    .clicked()
                {
                    self.product_filter = ProductFilter::Passes;
                }
                if ui
                    .selectable_label(self.product_filter == ProductFilter::Products, "Products & Drinks")
                    .clicked()
                {
                    self.product_filter = ProductFilter::Products;
                }
            });

            ui.separator();

            let query = self.product_search.trim().to_lowercase();
            let mut add_clicked: Option<Product> = None;

            let filtered: Vec<(Product, String)> = self
                .snapshot
                .products
                .iter()
                .filter(|p| p.is_active)
                .filter(|p| {
                    let is_pass = p.product_type.to_lowercase().contains("pass");
                    match self.product_filter {
                        ProductFilter::All => true,
                        ProductFilter::Passes => is_pass,
                        ProductFilter::Products => !is_pass,
                    }
                })
                .filter(|p| {
                    query.is_empty()
                        || p.name.to_lowercase().contains(&query)
                        || p.product_type.to_lowercase().contains(&query)
                        || p.level.to_lowercase().contains(&query)
                })
                .map(|p| {
                    let price_str = self.fmt_money(p.price);
                    (p.clone(), price_str)
                })
                .collect();

            egui::ScrollArea::vertical()
                .id_salt("catalog_scroll")
                .show(ui, |ui| {
                    if filtered.is_empty() {
                        ui.add_space(20.0);
                        ui.label("No cached products yet. Click 'Sync Now' while online to download your catalog.");
                    } else {
                        for (prod, price_str) in filtered {
                            let stock_badge = if prod.track_stock {
                                format!("Stock: {}", prod.stock_count)
                            } else if !prod.level.is_empty() {
                                format!("{} · {}", prod.product_type, prod.level)
                            } else {
                                prod.product_type.clone()
                            };

                            egui::Frame::none()
                                .fill(egui::Color32::WHITE)
                                .stroke(egui::Stroke::new(
                                    1.0_f32,
                                    egui::Color32::from_rgb(226, 232, 240),
                                ))
                                .rounding(egui::Rounding::same(8.0))
                                .inner_margin(egui::Margin::same(10.0))
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.vertical(|ui| {
                                            ui.label(egui::RichText::new(prod.name.as_str()).strong().size(14.0));
                                            ui.label(
                                                egui::RichText::new(stock_badge.as_str())
                                                    .size(11.0)
                                                    .color(egui::Color32::from_rgb(100, 116, 139)),
                                            );
                                        });
                                        ui.with_layout(
                                            egui::Layout::right_to_left(egui::Align::Center),
                                            |ui| {
                                                let out_of_stock =
                                                    prod.track_stock && prod.stock_count <= 0;
                                                let btn = egui::Button::new(
                                                    egui::RichText::new(if out_of_stock {
                                                        "Out of Stock"
                                                    } else {
                                                        "+ Add"
                                                    })
                                                    .color(egui::Color32::WHITE),
                                                )
                                                .fill(if out_of_stock {
                                                    egui::Color32::GRAY
                                                } else {
                                                    egui::Color32::from_rgb(79, 70, 229)
                                                });
                                                if ui.add_enabled(!out_of_stock, btn).clicked() {
                                                    add_clicked = Some(prod.clone());
                                                }
                                                ui.add_space(8.0);
                                                ui.label(
                                                    egui::RichText::new(price_str)
                                                        .strong()
                                                        .size(14.0)
                                                        .color(egui::Color32::from_rgb(15, 23, 42)),
                                                );
                                            },
                                        );
                                    });
                                });
                            ui.add_space(6.0);
                        }
                    }
                });

            if let Some(prod) = add_clicked {
                self.add_to_cart(prod);
            }
        });
    }

    fn render_sales_queue(&mut self, ctx: &egui::Context) {
        egui::CentralPanel::default().show(ctx, |ui| {
            self.render_notice(ui);
            ui.add_space(6.0);

            let today_local = Local::now().date_naive();
            let mut today_cash = 0.0;
            let mut today_other = 0.0;
            let mut today_count = 0usize;

            for s in &self.snapshot.recent_sales {
                if let Ok(dt) = DateTime::parse_from_rfc3339(&s.timestamp_iso) {
                    if dt.with_timezone(&Local).date_naive() == today_local {
                        today_count += 1;
                        if s.payment_method == "Cash" {
                            today_cash += s.amount;
                        } else {
                            today_other += s.amount;
                        }
                    }
                }
            }

            let cash_str = self.fmt_money(today_cash);
            let other_str = self.fmt_money(today_other);
            ui.horizontal_wrapped(|ui| {
                ui.label(egui::RichText::new(format!("Today's Sales ({today_count}):")).strong());
                ui.label(format!("Cash: {cash_str}"));
                ui.separator();
                ui.label(format!("Card / Transfer: {other_str}"));
                ui.separator();
                ui.label(format!("Pending Queue: {}", self.snapshot.pending_count));
                if self.snapshot.failed_count > 0
                    && ui.button(format!("Retry {} Failed", self.snapshot.failed_count)).clicked()
                {
                    let _ = self.sync.tx.send(SyncCommand::RetryFailed);
                }
            });

            ui.separator();

            let mut direct_print_sale: Option<SaleRecord> = None;
            let mut preview_sale: Option<SaleRecord> = None;
            let sales_rows: Vec<(SaleRecord, String)> = self
                .snapshot
                .recent_sales
                .iter()
                .map(|s| (s.clone(), self.fmt_money(s.amount)))
                .collect();

            egui::ScrollArea::vertical()
                .id_salt("sales_history_scroll")
                .show(ui, |ui| {
                    for (sale, amount_str) in sales_rows {
                        let badge_color = match sale.sync_status.as_str() {
                            "synced" => egui::Color32::from_rgb(22, 163, 74),
                            "failed" => egui::Color32::from_rgb(220, 38, 38),
                            _ => egui::Color32::from_rgb(217, 119, 6),
                        };

                        egui::Frame::none()
                            .fill(egui::Color32::WHITE)
                            .stroke(egui::Stroke::new(
                                1.0_f32,
                                egui::Color32::from_rgb(226, 232, 240),
                            ))
                            .rounding(egui::Rounding::same(8.0))
                            .inner_margin(egui::Margin::same(10.0))
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    ui.vertical(|ui| {
                                        ui.horizontal(|ui| {
                                            ui.label(
                                                egui::RichText::new(sale.member_name.as_str()).strong(),
                                            );
                                            ui.label(
                                                egui::RichText::new(format!(
                                                    "[{}]",
                                                    sale.sync_status.to_uppercase()
                                                ))
                                                .size(11.0)
                                                .strong()
                                                .color(badge_color),
                                            );
                                            if let Some(ref code) = sale.wifi_code {
                                                ui.label(
                                                    egui::RichText::new(format!("Wi-Fi: {code}"))
                                                        .monospace()
                                                        .size(11.0)
                                                        .color(egui::Color32::from_rgb(79, 70, 229)),
                                                );
                                            }
                                        });
                                        ui.label(
                                            egui::RichText::new(format!(
                                                "{} · {} · {}",
                                                format_display_timestamp(&sale.timestamp_iso),
                                                sale.payment_method,
                                                sale.description
                                            ))
                                            .size(11.0)
                                            .color(egui::Color32::from_rgb(100, 116, 139)),
                                        );
                                        if let Some(ref err) = sale.sync_error {
                                            ui.label(
                                                egui::RichText::new(format!("Sync error: {err}"))
                                                    .size(11.0)
                                                    .color(egui::Color32::from_rgb(220, 38, 38)),
                                            );
                                        }
                                    });
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            if ui.small_button("Preview").clicked() {
                                                preview_sale = Some(sale.clone());
                                            }
                                            if ui.button("Print").clicked() {
                                                direct_print_sale = Some(sale.clone());
                                            }
                                            ui.add_space(8.0);
                                            ui.label(egui::RichText::new(amount_str).strong());
                                        },
                                    );
                                });
                            });
                        ui.add_space(6.0);
                    }
                });

            if let Some(s) = direct_print_sale {
                let text = render_receipt_text(
                    &s,
                    &self.snapshot.business,
                    self.snapshot.omada.is_enabled,
                );
                let short_id: String = s.id.chars().take(8).collect();
                self.active_receipt_id = s.id.clone();
                self.active_receipt_text = text.clone();
                self.spawn_direct_print(s.id, text, format!("Sale {short_id}"));
            }
            if let Some(s) = preview_sale {
                self.open_receipt_for(&s);
            }
        });
    }

    fn render_receipt_modal(&mut self, ctx: &egui::Context) {
        if !self.receipt_modal_open {
            return;
        }

        let mut open = self.receipt_modal_open;
        let receipt_id = self.active_receipt_id.clone();
        let receipt_text = self.active_receipt_text.clone();
        let mut close_clicked = false;
        let mut print_clicked = false;
        let mut feedback_update: Option<String> = None;

        egui::Window::new("Receipt Preview")
            .open(&mut open)
            .collapsible(false)
            .resizable(true)
            .default_width(420.0)
            .anchor(egui::Align2::CENTER_CENTER, egui::Vec2::ZERO)
            .show(ctx, |ui| {
                egui::ScrollArea::vertical()
                    .id_salt("receipt_preview_scroll")
                    .max_height(380.0)
                    .show(ui, |ui| {
                        ui.label(egui::RichText::new(receipt_text.as_str()).monospace().size(12.0));
                    });

                if let Some(ref fb) = self.print_feedback {
                    ui.add_space(6.0);
                    ui.label(
                        egui::RichText::new(fb.as_str())
                            .size(12.0)
                            .color(egui::Color32::from_rgb(71, 85, 105)),
                    );
                }

                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Print Receipt (lp)").clicked() {
                        print_clicked = true;
                        feedback_update = Some("Sending to printer...".to_string());
                    }
                    if ui.button("Copy Text").clicked() {
                        ctx.copy_text(receipt_text.clone());
                        feedback_update = Some("Receipt text copied to clipboard.".to_string());
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("Close").clicked() {
                            close_clicked = true;
                        }
                    });
                });
            });

        if let Some(msg) = feedback_update {
            self.print_feedback = Some(msg);
        }
        if print_clicked {
            self.spawn_direct_print(receipt_id, receipt_text, "Receipt".to_string());
        }
        self.receipt_modal_open = open && !close_clicked;
    }
}

impl eframe::App for PosApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.poll_sync_events();
        self.poll_print_events();
        ctx.request_repaint_after(std::time::Duration::from_millis(500));

        if self.session.is_none() {
            self.render_login(ctx);
            return;
        }

        egui::TopBottomPanel::top("pos_top_bar").show(ctx, |ui| {
            self.render_top_bar(ui);
        });

        match self.active_tab {
            ActiveTab::Cashbox => self.render_cashbox(ctx),
            ActiveTab::SalesQueue => self.render_sales_queue(ctx),
        }

        self.render_receipt_modal(ctx);
    }
}
