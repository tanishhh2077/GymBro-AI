from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://vega:vega@localhost:5432/vega"
    cors_origins: str = "http://localhost:5173"
    # "mock" (no network), "gemini" (Gemini on Google Cloud Vertex AI, signed in with the
    # machine's Google credentials) or "off" (always "coach offline").
    model_provider: str = "mock"
    vertex_project_id: str = ""
    vertex_region: str = "global"
    gemini_model: str = "gemini-3.8-flash"
    # Send the sign-in cookie only over HTTPS. Keep false for local http; set
    # true on a server that is reached over https.
    session_cookie_secure: bool = False
    # The one admin account, who reads the review queue. The backend creates or
    # updates the account at every start (app/admin.py). Both empty: no admin.
    admin_email: str = ""
    admin_password: str = ""
    # How many Argon2id password hashes or checks may run at the same time. Each one
    # uses 64 MiB of memory, so this setting caps their memory at 64 MiB times the
    # setting; further sign-ins wait their turn (app/security.py).
    password_hash_concurrency: int = Field(default=2, ge=1)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
