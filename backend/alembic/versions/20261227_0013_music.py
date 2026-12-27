"""Add the opt-in music module without changing saved navigation or granting access."""
import sqlalchemy as sa

from alembic import op

revision = "20261227_0013_music"
down_revision = "20261216_0012_workbench"
branch_labels = None
depends_on = None

table = sa.table("user_workbenches", sa.column("user_id", sa.String(36)), sa.column("settings", sa.JSON()))


def _migrate_settings(upgrading):
    db = op.get_bind()
    for owner, settings in db.execute(sa.select(table.c.user_id, table.c.settings)):
        if upgrading:
            settings["order"].append("music")
            settings["disabled"].append("music")
        else:
            for key in ("order", "disabled", "hidden"):
                settings[key] = [item for item in settings[key] if item != "music"]
            if settings["home"] == "music":
                unavailable = set(settings["hidden"] + settings["disabled"])
                if "chat" in settings["disabled"]:
                    unavailable.add("sessions")
                home = next((item for item in settings["order"] if item not in unavailable), None)
                if home is None:
                    disabled = set(settings["disabled"])
                    if "chat" in disabled:
                        disabled.add("sessions")
                    home = next((item for item in settings["order"] if item not in disabled), None)
                    if home is None:
                        raise RuntimeError("Enable another workbench module before downgrading music")
                    settings["hidden"].remove(home)
                settings["home"] = home
        db.execute(table.update().where(table.c.user_id == owner).values(settings=settings))


def upgrade():
    op.add_column(table.name, sa.Column("music_access", sa.JSON(), nullable=True))
    _migrate_settings(True)


def downgrade():
    _migrate_settings(False)
    op.drop_column(table.name, "music_access")
