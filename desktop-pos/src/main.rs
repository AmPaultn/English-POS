mod db;
mod firebase;
mod logic;
mod models;
mod sites;
mod sync;
mod ui;

use eframe::egui;

fn main() -> eframe::Result<()> {
    let viewport = egui::ViewportBuilder::default()
        .with_inner_size([1280.0_f32, 800.0_f32])
        .with_min_inner_size([960.0_f32, 640.0_f32])
        .with_title("English Center Management — Offline Cashbox");

    let options = eframe::NativeOptions {
        viewport,
        renderer: eframe::Renderer::Glow,
        ..Default::default()
    };

    eframe::run_native(
        "English Center Management — Offline Cashbox",
        options,
        Box::new(|cc| Ok(Box::new(ui::PosApp::new(cc)))),
    )
}
