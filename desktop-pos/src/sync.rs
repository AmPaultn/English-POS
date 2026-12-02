use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::{Duration, Instant};

use chrono::Utc;

use crate::db::Database;
use crate::firebase::{CommitError, CommitOutcome, FirebaseClient};
use crate::models::{AuthSession, QueuedSalePayload, SaleRecord, SyncSnapshot};
use crate::sites::find_site;

pub enum SyncCommand {
    SwitchSite { site_id: String },
    Login { email: String, password: String },
    SignOut,
    RecordSale { queued: QueuedSalePayload, sale: SaleRecord },
    SyncNow,
    RetryFailed,
    Shutdown,
}

pub enum SyncEvent {
    StateReset {
        site_id: String,
        session: Option<AuthSession>,
        snapshot: SyncSnapshot,
    },
    LoginSucceeded(AuthSession),
    LoginFailed(String),
    SignedOut,
    SnapshotUpdated {
        snapshot: SyncSnapshot,
        online: bool,
        status_note: Option<String>,
    },
    SaleSavedLocally {
        sale: SaleRecord,
        snapshot: SyncSnapshot,
    },
    Error(String),
}

pub struct SyncHandle {
    pub tx: Sender<SyncCommand>,
    pub rx: Receiver<SyncEvent>,
}

impl SyncHandle {
    pub fn start(initial_site_id: String) -> Self {
        let (cmd_tx, cmd_rx) = mpsc::channel::<SyncCommand>();
        let (evt_tx, evt_rx) = mpsc::channel::<SyncEvent>();

        thread::spawn(move || {
            worker_loop(initial_site_id, cmd_rx, evt_tx);
        });

        Self { tx: cmd_tx, rx: evt_rx }
    }
}

fn worker_loop(
    initial_site_id: String,
    cmd_rx: Receiver<SyncCommand>,
    evt_tx: Sender<SyncEvent>,
) {
    let mut site = find_site(&initial_site_id);
    let mut db = match Database::open_for_site(&site.id) {
        Ok(d) => d,
        Err(e) => {
            let _ = evt_tx.send(SyncEvent::Error(e));
            return;
        }
    };
    let mut client = match FirebaseClient::new(site.clone()) {
        Ok(c) => c,
        Err(e) => {
            let _ = evt_tx.send(SyncEvent::Error(e));
            return;
        }
    };
    let mut session = db.load_auth_session().unwrap_or(None);
    let initial_snap = db.load_snapshot().unwrap_or_default();

    let _ = evt_tx.send(SyncEvent::StateReset {
        site_id: site.id.clone(),
        session: session.clone(),
        snapshot: initial_snap,
    });

    if session.is_some() {
        run_sync(&mut db, &client, &mut session, &evt_tx);
    }

    let mut last_auto_sync = Instant::now();

    loop {
        match cmd_rx.recv_timeout(Duration::from_secs(2)) {
            Ok(cmd) => match cmd {
                SyncCommand::SwitchSite { site_id } => {
                    site = find_site(&site_id);
                    match (Database::open_for_site(&site.id), FirebaseClient::new(site.clone())) {
                        (Ok(new_db), Ok(new_client)) => {
                            db = new_db;
                            client = new_client;
                            session = db.load_auth_session().unwrap_or(None);
                            let snap = db.load_snapshot().unwrap_or_default();
                            let _ = evt_tx.send(SyncEvent::StateReset {
                                site_id: site.id.clone(),
                                session: session.clone(),
                                snapshot: snap,
                            });
                            if session.is_some() {
                                run_sync(&mut db, &client, &mut session, &evt_tx);
                            }
                            last_auto_sync = Instant::now();
                        }
                        (Err(e), _) | (_, Err(e)) => {
                            let _ = evt_tx.send(SyncEvent::Error(e));
                        }
                    }
                }
                SyncCommand::Login { email, password } => {
                    match client.sign_in(&email, &password) {
                        Ok(new_sess) => {
                            if let Err(e) = db.save_auth_session(&new_sess) {
                                let _ = evt_tx.send(SyncEvent::Error(e));
                            }
                            session = Some(new_sess.clone());
                            let _ = evt_tx.send(SyncEvent::LoginSucceeded(new_sess));
                            run_sync(&mut db, &client, &mut session, &evt_tx);
                            last_auto_sync = Instant::now();
                        }
                        Err(e) => {
                            let _ = evt_tx.send(SyncEvent::LoginFailed(e));
                        }
                    }
                }
                SyncCommand::SignOut => {
                    session = None;
                    let _ = db.clear_auth_session();
                    let _ = evt_tx.send(SyncEvent::SignedOut);
                }
                SyncCommand::RecordSale { queued, sale } => {
                    match db.record_offline_sale(&queued, &sale) {
                        Ok(()) => {
                            let snap = db.load_snapshot().unwrap_or_default();
                            let _ = evt_tx.send(SyncEvent::SaleSavedLocally {
                                sale: sale.clone(),
                                snapshot: snap,
                            });
                            if session.is_some() {
                                run_sync(&mut db, &client, &mut session, &evt_tx);
                                last_auto_sync = Instant::now();
                            }
                        }
                        Err(e) => {
                            let _ = evt_tx.send(SyncEvent::Error(e));
                        }
                    }
                }
                SyncCommand::SyncNow => {
                    if session.is_some() {
                        run_sync(&mut db, &client, &mut session, &evt_tx);
                        last_auto_sync = Instant::now();
                    }
                }
                SyncCommand::RetryFailed => {
                    match db.reset_failed_to_pending() {
                        Ok(_) => {
                            let snap = db.load_snapshot().unwrap_or_default();
                            let _ = evt_tx.send(SyncEvent::SnapshotUpdated {
                                snapshot: snap,
                                online: false,
                                status_note: Some("Re-queued failed sales; syncing...".to_string()),
                            });
                            if session.is_some() {
                                run_sync(&mut db, &client, &mut session, &evt_tx);
                                last_auto_sync = Instant::now();
                            }
                        }
                        Err(e) => {
                            let _ = evt_tx.send(SyncEvent::Error(e));
                        }
                    }
                }
                SyncCommand::Shutdown => {
                    break;
                }
            },
            Err(RecvTimeoutError::Timeout) => {
                if session.is_some() && last_auto_sync.elapsed() >= Duration::from_secs(20) {
                    run_sync(&mut db, &client, &mut session, &evt_tx);
                    last_auto_sync = Instant::now();
                }
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn run_sync(
    db: &mut Database,
    client: &FirebaseClient,
    session_opt: &mut Option<AuthSession>,
    evt_tx: &Sender<SyncEvent>,
) {
    let Some(ref mut session) = session_opt else {
        return;
    };

    // 1. Refresh Firebase ID token if within 2 minutes of expiry
    match client.ensure_fresh_token(session) {
        Ok(true) => {
            let _ = db.save_auth_session(session);
        }
        Ok(false) => {}
        Err(e) => {
            let snap = db.load_snapshot().unwrap_or_default();
            let _ = evt_tx.send(SyncEvent::SnapshotUpdated {
                snapshot: snap,
                online: false,
                status_note: Some(format!("Offline / auth refresh pending: {e}")),
            });
            return;
        }
    }

    // 2. Push pending offline sales queue to Firestore atomically
    let pending = match db.get_pending_queue() {
        Ok(items) => items,
        Err(e) => {
            let _ = evt_tx.send(SyncEvent::Error(e));
            return;
        }
    };

    let mut online = true;
    let mut synced_now = 0usize;
    let mut note: Option<String> = None;

    for (queue_id, payload) in pending {
        match client.commit_queued_sale(&session.id_token, &payload) {
            Ok(CommitOutcome::Committed | CommitOutcome::AlreadyExists) => {
                let _ = db.mark_queue_synced(queue_id, &payload.sale_id);
                synced_now += 1;
            }
            Err(CommitError::Unauthorized) => {
                if client.refresh_session(session).is_ok() {
                    let _ = db.save_auth_session(session);
                    match client.commit_queued_sale(&session.id_token, &payload) {
                        Ok(CommitOutcome::Committed | CommitOutcome::AlreadyExists) => {
                            let _ = db.mark_queue_synced(queue_id, &payload.sale_id);
                            synced_now += 1;
                        }
                        Err(CommitError::Permanent(err)) => {
                            let _ = db.mark_queue_failed(queue_id, &payload.sale_id, &err);
                        }
                        Err(CommitError::Unauthorized | CommitError::Transient(_)) => {
                            online = false;
                            note = Some("Offline: queued sales kept pending".to_string());
                            break;
                        }
                    }
                } else {
                    online = false;
                    note = Some("Session expired — please sign in again when online".to_string());
                    break;
                }
            }
            Err(CommitError::Permanent(err)) => {
                let _ = db.mark_queue_failed(queue_id, &payload.sale_id, &err);
                note = Some(format!("Sale sync rejected: {err}"));
            }
            Err(CommitError::Transient(err)) => {
                online = false;
                note = Some(format!("Offline mode ({err})"));
                break;
            }
        }
    }

    // 3. Pull fresh remote catalog, members, recent sales & site settings when online
    if online {
        match client.fetch_products(&session.id_token) {
            Ok(prods) => {
                let _ = db.replace_products(&prods);
            }
            Err(e) => {
                online = false;
                note = Some(format!("Offline mode ({e})"));
            }
        }
    }

    if online {
        if let Ok(members) = client.fetch_members(&session.id_token) {
            let _ = db.replace_members(&members);
        }
        if let Ok(sales) = client.fetch_recent_sales(&session.id_token) {
            let _ = db.upsert_remote_sales(&sales);
        }
        if let Ok(biz) = client.fetch_business_settings(&session.id_token) {
            let _ = db.save_business_settings(&biz);
        }
        if let Ok(omada) = client.fetch_omada_settings(&session.id_token) {
            let _ = db.save_omada_settings(&omada);
        }
        let now_iso = Utc::now().to_rfc3339();
        let _ = db.save_last_sync_at(&now_iso);
        if synced_now > 0 {
            note = Some(format!("Synced {synced_now} queued sale(s) to Firestore."));
        } else if note.is_none() {
            note = Some("Synced cleanly with Firestore.".to_string());
        }
    }

    let snap = db.load_snapshot().unwrap_or_default();
    let _ = evt_tx.send(SyncEvent::SnapshotUpdated {
        snapshot: snap,
        online,
        status_note: note,
    });
}
