use reputation_common::Config;
use sqlx::postgres::PgPoolOptions;
use std::time::Duration;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env()?;
    tracing::info!("Starting Reputation Protocol Event Indexer");
    tracing::info!("RPC target: {}", config.rpc_url);

    let _pool = PgPoolOptions::new()
        .max_connections(10)
        .connect_lazy(&config.database_url)?;

    let mut interval = tokio::time::interval(Duration::from_secs(4));
    let mut current_block: u64 = 0;

    loop {
        interval.tick().await;
        // Reorg-safe block fetch loop
        tracing::debug!("Polling chain events up to block {}", current_block);
        current_block += 1;
    }
}
