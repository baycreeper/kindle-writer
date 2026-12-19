"""Test the opt-in native shortcut remap without touching the host filesystem."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
LUA = shutil.which("luac") or shutil.which("texluac")
if not LUA:
    raise SystemExit("Install luac or texluac to run the native shortcut tests.")
STOCK = '''globalkeys = awful.util.table.join(
    awful.key({ "Shift",    }, "c", function() log("shift c down") end, chrome_raise),
    awful.key({ "Shift",    }, "x", function() log("shift x down") end, chrome_lower)
)
root.keys(globalkeys)
'''
PATCHED = STOCK.replace('{ "Shift",    }', '{ "Shift", "Control", "Mod1" }')

def test_case(original=STOCK, mode="ro", fail_mount=False, expect_success=True, exercise_restore=False):
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        cfg = base / "rc.lua"
        cfg.write_text(original)
        cfg.chmod(0o640)
        us = base / "us"
        writer = us / "kindle-writer"
        writer.mkdir(parents=True)
        mounts = base / "mounts"
        mounts.write_text(f"/dev/root / ext3 {mode},relatime 0 0\n")
        bin_dir = base / "bin"
        bin_dir.mkdir()
        for name, body in {
            "id": 'echo 0',
            "sync": ':',
            "luac": f'exec "{LUA}" "$@"',
            "mntroot": ('[ "$1" != rw ] || exit 1\n' if fail_mount else '') +
                       f'printf "/dev/root / ext3 %s,relatime 0 0\\n" "$1" > "{mounts}"',
        }.items():
            p = bin_dir / name
            p.write_text("#!/bin/sh\n" + body + "\n")
            p.chmod(0o755)
        env = dict(os.environ, PATH=str(bin_dir) + ":" + os.environ["PATH"])
        def run(filename, report):
            source = (ROOT / "scriptlets" / filename).read_text()
            source = source.replace("/etc/xdg/awesome/rc.lua", str(cfg))
            source = source.replace("/mnt/us", str(us))
            source = source.replace("/proc/mounts", str(mounts))
            source = source.replace("/tmp/kw-shortcuts.", str(base / "stage."))
            local = base / filename
            local.write_text(source)
            result = subprocess.run(["sh", str(local)], env=env, check=False)
            return result.returncode, (us / report).read_text()
        def fix():
            return run("KindleWriter-System-Shortcut-Fix.sh", "kindle-writer-system-shortcut-fix.txt")
        def restore():
            return run("KindleWriter-Restore-System-Shortcuts.sh", "kindle-writer-system-shortcut-restore.txt")
        status, report = fix()
        assert (status == 0) == expect_success, report
        assert cfg.read_text() == (PATCHED if expect_success else original), report
        assert cfg.stat().st_mode & 0o777 == 0o640
        assert mounts.read_text().split()[3] == mode + ",relatime"
        if exercise_restore:
            backup = writer / "system-shortcut-backup"
            assert (backup / "rc.lua.original").read_text() == STOCK
            assert (backup / "rc.lua.patched").read_text() == PATCHED
            assert fix()[0] == 0
            cfg.write_text(PATCHED + "-- unrelated edit\n")
            assert fix()[0] != 0
            assert restore()[0] != 0
            assert cfg.read_text() == PATCHED + "-- unrelated edit\n"
            cfg.write_text(PATCHED)
            status, report = restore()
            assert status == 0 and cfg.read_text() == STOCK, report
            assert mounts.read_text().split()[3] == mode + ",relatime"
            assert restore()[0] == 0

test_case(exercise_restore=True)
test_case(mode="rw", exercise_restore=True)
test_case(original=STOCK.replace('"x"', '"y"'), expect_success=False)
test_case(original=STOCK + 'awful.key({ "Shift", "Control", "Mod1" }, "c", function() end)\n', expect_success=False)
test_case(original=STOCK + "function malformed(\n", expect_success=False)
test_case(fail_mount=True, expect_success=False)
print("Native shortcut tests passed: exact remap, read-only/writable mode, backups, restore, idempotence, refusal and mount failure.")
