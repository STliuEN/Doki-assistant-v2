"""Application dotenv loading with an explicit startup boundary."""

from dotenv import load_dotenv

_loaded = False


def load_app_dotenv() -> None:
    """Load application dotenv values once after process snapshots are captured."""
    global _loaded
    if _loaded:
        return
    load_dotenv()
    _loaded = True
