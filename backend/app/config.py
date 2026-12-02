from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# The lite model answers in about a second and stays available on free-tier
# keys, where gemini-flash-latest is often overloaded (503) or takes minutes.
# With a billed key, set GEMINI_MODEL to a stronger model (gemini-flash-latest,
# gemini-pro-latest); the fallback then catches its slow or overloaded calls.
DEFAULT_MODEL = "gemini-flash-lite-latest"
DEFAULT_FALLBACK_MODEL = "gemini-flash-lite-latest"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    gemini_api_key: str = ""
    # A "-latest" alias keeps working when Google retires a pinned model;
    # call_gemini uses the v1beta API, which serves these aliases.
    gemini_model: str = DEFAULT_MODEL
    gemini_fallback_model: str = DEFAULT_FALLBACK_MODEL
    research_agent_url: str = "http://localhost:8001"
    developer_agent_url: str = "http://localhost:8002"
    callback_base_url: str = "http://localhost:8000"
    dashboard_origin: str = "http://localhost:5173"
    # Folder holding the built dashboard (frontend/dist). Empty: API only.
    dashboard_dir: str = ""
    agent_timeout_s: float = 120
    gemini_timeout_s: float = 30

    @field_validator("gemini_model")
    @classmethod
    def blank_means_default(cls, value: str) -> str:
        # An empty GEMINI_MODEL= line in .env means "use the default".
        return value.strip() or DEFAULT_MODEL

    @field_validator("gemini_fallback_model")
    @classmethod
    def blank_fallback_means_default(cls, value: str) -> str:
        return value.strip() or DEFAULT_FALLBACK_MODEL


settings = Settings()
