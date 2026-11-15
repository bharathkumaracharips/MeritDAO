use thiserror::Error;

#[derive(Error, Debug)]
pub enum ProtocolError {
    #[error("Database error: {0}")]
    Database(#[from] sqlx::Error),

    #[error("Configuration error: {0}")]
    Config(String),

    #[error("Ethereum RPC error: {0}")]
    Rpc(String),

    #[error("Attestation verification failed: {0}")]
    AttestationInvalid(String),

    #[error("Member not found: {0}")]
    MemberNotFound(String),

    #[error("Unauthorized action: {0}")]
    Unauthorized(String),

    #[error("Internal error: {0}")]
    Internal(#[from] anyhow::Error),
}
