from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Farm Game API"
    app_version: str = "1.0.0"
    api_prefix: str = "/api/v1/game"

    database_url: str = "postgresql+asyncpg://farm:farm_secret_change_me@localhost:5432/farm_game"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret_key: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

    rate_limit_requests: int = 120
    rate_limit_window_seconds: int = 60
    user_rate_limit_requests: int = 10
    user_rate_limit_window_seconds: int = 60

    production_domain: str = "https://farm-game.example.com"

    # MQTT (farm device / NPC integration)
    mqtt_host: str = "localhost"
    mqtt_port: int = 1883
    mqtt_username: str | None = None
    mqtt_password: str | None = None
    mqtt_client_id: str = "farm-game-api"
    mqtt_feed_base_topic: str = "/farm/nft"

    # Marketplace
    market_price_min_ftk: float = 0.1
    market_price_max_ftk: float = 1_000_000.0
    market_max_active_listings_per_user: int = 20
    market_fee_percent_total: float = 2.5
    market_fee_percent_burn: float = 1.5
    market_fee_percent_dev: float = 1.0
    market_seller_public: bool = False
    dev_fund_user_id: str | None = None
    internal_api_key: str = "change-me-internal-key"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        return ["http://localhost:3000", self.production_domain]


settings = Settings()

