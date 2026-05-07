from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field


class NexusSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="NEXUS_", env_file=".env", extra="ignore")

    env: str = "development"
    log_level: str = "INFO"
    secret_key: str = "dev-secret-key"

    database_url: str = Field(
        default="postgresql+asyncpg://nexus:nexus@localhost:5432/nexus",
        alias="DATABASE_URL",
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="REDIS_URL")

    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    anthropic_api_key: str = Field(default="", alias="ANTHROPIC_API_KEY")
    google_api_key: str = Field(default="", alias="GOOGLE_API_KEY")

    github_token: str = Field(default="", alias="GITHUB_TOKEN")
    slack_bot_token: str = Field(default="", alias="SLACK_BOT_TOKEN")
    slack_channel_id: str = Field(default="", alias="SLACK_CHANNEL_ID")

    snyk_token: str = Field(default="", alias="SNYK_TOKEN")
    sonarqube_url: str = Field(default="http://localhost:9000", alias="SONARQUBE_URL")
    sonarqube_token: str = Field(default="", alias="SONARQUBE_TOKEN")

    # Token budget defaults per tier (can be overridden per workflow)
    junior_token_budget: int = 2048
    mid_token_budget: int = 8192
    senior_token_budget: int = 32768

    # Cost multipliers (relative to Junior = 1.0)
    junior_cost_multiplier: float = 1.0
    mid_cost_multiplier: float = 5.0
    senior_cost_multiplier: float = 25.0


settings = NexusSettings()
