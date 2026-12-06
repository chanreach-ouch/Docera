import os
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_data_dir() -> Path:
    resolved = Path(__file__).resolve()
    parent = resolved.parents[3]
    if parent == parent.parent:
        return resolved.parents[2] / "data"
    return parent / ".docera-data"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOCERA_", env_file=".env", extra="ignore")

    data_dir: Path = Field(default_factory=_default_data_dir)
    max_upload_bytes: int = Field(default=25 * 1024 * 1024, ge=1024, le=100 * 1024 * 1024)
    max_pages: int = Field(default=500, ge=1, le=1000)
    retention_seconds: int = Field(default=24 * 3600, ge=60)
    cleanup_interval_seconds: int = Field(default=60, ge=1)
    inspection_timeout_seconds: float = Field(default=15, ge=0.01, le=120)
    session_quota_bytes: int = Field(default=250 * 1024 * 1024, ge=1024)
    total_quota_bytes: int = Field(default=1024 * 1024 * 1024, ge=1024)
    max_session_files: int = Field(default=100, ge=1, le=1000)
    secure_cookie: bool = False
    allowed_hosts: list[str] = ["localhost", "127.0.0.1", "testserver", "api"]
    allowed_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8080", "http://127.0.0.1:8080", "http://localhost:8000", "http://127.0.0.1:8000", "http://testserver"]

    def model_post_init(self, __context: object) -> None:
        render_url = (os.getenv("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")
        render_host = (os.getenv("RENDER_EXTERNAL_HOSTNAME") or "").strip()
        if render_host and render_host not in self.allowed_hosts:
            self.allowed_hosts = [*self.allowed_hosts, render_host, "*.onrender.com"]
        if render_url and render_url not in self.allowed_origins:
            self.allowed_origins = [*self.allowed_origins, render_url]
        if render_url.startswith("https://") and os.getenv("DOCERA_SECURE_COOKIE") is None:
            self.secure_cookie = True
