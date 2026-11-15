use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct Config {
    pub database_url: String,
    pub rpc_url: String,
    pub eas_contract_address: String,
    pub membership_registry_address: String,
    pub contribution_registry_address: String,
    pub reputation_token_address: String,
    pub reputation_governor_address: String,
    pub server_port: u16,
}

impl Config {
    pub fn from_env() -> Result<Self, anyhow::Error> {
        dotenvy::dotenv().ok();
        Ok(Self {
            database_url: std::env::var("DATABASE_URL")
                .unwrap_or_else(|_| "postgres://postgres:postgres@localhost:5432/reputation_dao".to_string()),
            rpc_url: std::env::var("RPC_URL")
                .unwrap_or_else(|_| "http://localhost:8545".to_string()),
            eas_contract_address: std::env::var("EAS_CONTRACT_ADDRESS")
                .unwrap_or_default(),
            membership_registry_address: std::env::var("MEMBERSHIP_REGISTRY_ADDRESS")
                .unwrap_or_default(),
            contribution_registry_address: std::env::var("CONTRIBUTION_REGISTRY_ADDRESS")
                .unwrap_or_default(),
            reputation_token_address: std::env::var("REPUTATION_TOKEN_ADDRESS")
                .unwrap_or_default(),
            reputation_governor_address: std::env::var("REPUTATION_GOVERNOR_ADDRESS")
                .unwrap_or_default(),
            server_port: std::env::var("PORT")
                .ok()
                .and_then(|p| p.parse().ok())
                .unwrap_or(8080),
        })
    }
}
