"""Exercise the installer with real SQLite transactions in a temporary fake Kindle."""
from pathlib import Path
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile

SRC = Path(__file__).resolve().parent.parent
TOKEN = "fixture-only-token-000000000000000000000000000000"
URL = "https://script.google.com/macros/s/fixture-deployment/exec"

def executable(path, content):
    path.write_text(content, encoding="utf-8")
    path.chmod(0o700)

def run_case(case):
    with tempfile.TemporaryDirectory(prefix="kw-test-") as d:
        p = Path(d)
        source = p / "release"
        shutil.copytree(SRC, source)
        root = p / "installed"
        device_docs = p / "documents"
        device_docs.mkdir()
        registry = p / "appreg.db"
        binpath = p / "bin"
        binpath.mkdir()
        fake_mesquite = p / "mesquite"
        executable(fake_mesquite, "#!/bin/sh\nexit 0\n")
        conn = sqlite3.connect(registry)
        conn.executescript("""
        CREATE TABLE interfaces(interface TEXT PRIMARY KEY);
        CREATE TABLE handlerIds(handlerId TEXT PRIMARY KEY);
        CREATE TABLE properties(handlerId TEXT,name TEXT,value TEXT,PRIMARY KEY(handlerId,name));
        INSERT INTO handlerIds VALUES('com.example.unrelated');
        INSERT INTO properties VALUES('com.example.unrelated','command','sentinel');
        """)
        if case == "collision":
            conn.execute("INSERT INTO handlerIds VALUES('com.kindle.writer')")
        conn.commit()
        conn.close()
        (source / "config").write_text("API_URL=" + URL + "\nAPI_TOKEN=" + (TOKEN if case != "bad-config" else "bad") + "\n")
        if case == "existing":
            root.mkdir()
            (root / "untouched").write_text("keep")
        # SQLite shell adapter (no sqlite3 CLI assumed on host).
        executable(binpath / "sqlite3", f"""#!{sys.executable}
import sys, sqlite3, re
db=sqlite3.connect(sys.argv[1])
sql=sys.argv[2] if len(sys.argv)>2 else sys.stdin.read()
if sql.startswith('.backup '):
    dest=sql.split("'")[1]
    out=sqlite3.connect(dest)
    db.backup(out)
    out.close()
elif sql.lstrip().startswith('SELECT'):
    for row in db.execute(sql):
        print('|'.join(map(str,row)))
else:
    db.executescript(sql.replace('.bail on',''))
db.close()
""")
        executable(binpath / "busybox", "#!/bin/sh\nprintf '%s\\n' " + ("base64" if case in ("helper-missing", "helper-success") else "httpd") + "\n")
        if case == "helper-success":
            executable(source / "busybox-writer", "#!/bin/sh\nprintf '%s\\n' httpd\n")
        executable(binpath / "lipc-set-prop", "#!/bin/sh\nexit 0\n")
        executable(binpath / "id", "#!/bin/sh\necho 0\n")
        # The original V3.1 bridge startup is tested elsewhere and already used
        # on hardware; for installation tests, stub out its side effects.
        (source / "bridge/start-bridge.sh").write_text("#!/bin/sh\nexit 0\n")
        executable(binpath / "curl", "#!/bin/sh\ncat >/dev/null\nprintf '%s\\n' '" + ('{"success":false}' if case == "offline" else '{"success":true,"documents":[]}') + "'\n")
        # Rewrite fixed device paths only in the temporary test copy.
        install = (source / "install.sh").read_text()
        for old, new in [
            ("/mnt/us/kindle-writer",str(root)),
            ("/mnt/us/documents",str(device_docs)),
            ("/var/local/appreg.db",str(registry)),
            ("/var/local/kindle-writer-appreg-",str(p / "backup-")),
            ("/usr/bin/mesquite",str(fake_mesquite)),
        ]:
            install = install.replace(old,new)
        (source / "install.sh").write_text(install)
        env = dict(os.environ, PATH=str(binpath)+os.pathsep+os.environ["PATH"])
        args = ["sh", str(source / "install.sh")] + ([] if case == "no-authorization" else ["--register"])
        result = subprocess.run(args, env=env, text=True, capture_output=True)
        if case in ("success", "helper-success"):
            assert result.returncode == 0, result
            assert (device_docs / "KindleWriter.sh").is_file()
            assert (root / "illusion/KindleWriter/script.js").read_bytes() == (SRC / "frontend/script.js").read_bytes()
            assert (root / "config").read_text() == "API_URL="+URL+"\nAPI_TOKEN="+TOKEN+"\n"
            assert len((root / "bridge.key").read_text().strip()) == 64
            assert not (root / "install.incomplete").exists()
            if case == "helper-success":
                assert (root / "busybox-writer").is_file()
        else:
            assert result.returncode != 0, (case,result)
            assert not (device_docs / "KindleWriter.sh").exists()
            if case == "existing":
                assert (root / "untouched").read_text()=="keep"
            if case == "offline":
                assert (root / "install.incomplete").exists()
            if case in ("bad-config","collision","no-authorization","helper-missing"):
                assert not root.exists()
        conn = sqlite3.connect(registry)
        count = conn.execute("SELECT count(*) FROM handlerIds WHERE handlerId='com.kindle.writer'").fetchone()[0]
        assert count == int(case in ("success","helper-success","collision"))
        assert conn.execute("SELECT value FROM properties WHERE handlerId='com.example.unrelated'").fetchone() == ("sentinel",)
        if case in ("success", "helper-success"):
            properties = dict(conn.execute("SELECT name,value FROM properties WHERE handlerId='com.kindle.writer'").fetchall())
            assert properties["lipcId"] == "com.kindle.writer"
            assert properties["supportedOrientation"] == "ULR"
            assert properties["command"].endswith(str(root)+"/illusion/KindleWriter/")
            assert len(list(p.glob("backup-*.db"))) == 1
        conn.close()
        print("PASS: installer",case)

def test_cgi():
    with tempfile.TemporaryDirectory(prefix="kw-cgi-test-") as d:
        p=Path(d)
        (p/"config").write_text(f"API_URL={URL}\nAPI_TOKEN={TOKEN}\n# $(touch {p/'should-not-exist'})\n")
        (p/"bridge.key").write_text("fixture-bridge-key\n")
        cgi=p/"cgi"
        cgi.write_text((SRC/"bridge/bridge-api").read_text().replace("/mnt/us/kindle-writer",str(p)).replace("/usr/bin/lipc-set-prop",str(p/"lipc-set-prop")))
        executable(p/"lipc-set-prop",f"#!/bin/sh\nprintf '%s\\n' \"$*\" >> '{p/'calls'}'\nexit 0\n")
        executable(p/"curl",f"#!/bin/sh\ncat > '{p/'captured'}'\nprintf '%s\\n' '{{\"success\":true}}'\n")
        env=dict(os.environ, PATH=str(p)+os.pathsep+os.environ["PATH"], REQUEST_METHOD="POST", CONTENT_LENGTH="100")
        result=subprocess.run(["sh",str(cgi)],input="bad-key\n{\"action\":\"list\"}",text=True,capture_output=True,env=env)
        assert "Unauthorized local request" in result.stdout and not (p/"captured").exists()
        result=subprocess.run(["sh",str(cgi)],input="fixture-bridge-key\n{\"action\":\"list\"}",text=True,capture_output=True,env=env)
        assert json.loads(result.stdout.split("\n\n",1)[-1])["success"] is True, result
        assert json.loads((p/"captured").read_text()) == {"token":TOKEN,"action":"list"}
        assert not (p/"should-not-exist").exists()
        # Explicitly verify an extra shell line is not executed.
        with (p/"config").open("a") as config:
            config.write(f"touch {p/'should-not-exist'}\n")
        result=subprocess.run(["sh",str(cgi)],input="fixture-bridge-key\n{\"action\":\"list\"}",text=True,capture_output=True,env=env)
        assert not (p/"should-not-exist").exists()
        assert json.loads((p/"captured").read_text()) == {"token":TOKEN,"action":"list"}
        # Legacy prototype quoted values remain supported without shell execution.
        (p/"config").write_text(f'API_URL="{URL}"\nAPI_TOKEN=\'{TOKEN}\'\n')
        result=subprocess.run(["sh",str(cgi)],input="fixture-bridge-key\n{\"action\":\"list\"}",text=True,capture_output=True,env=env)
        assert json.loads(result.stdout.split("\n\n",1)[-1])["success"] is True
        assert json.loads((p/"captured").read_text()) == {"token":TOKEN,"action":"list"}
        (p/"config").unlink()
        (p/"captured").unlink()
        def local(key,action,method="POST"):
            return subprocess.run(["sh",str(cgi)],input=key+"\n"+action,text=True,capture_output=True,env=dict(env,REQUEST_METHOD=method)).stdout
        assert "Unauthorized local request" in local("wrong",'{"action":"kindleHome"}')
        assert "POST required" in local("fixture-bridge-key",'{"action":"kindleHome"}',"GET")
        assert "Google API configuration missing" in local("fixture-bridge-key",'{"action":"kindleHome","command":"other"}')
        assert not (p/"calls").exists()
        assert '"success":true' in local("fixture-bridge-key",'{"action":"kindleHome"}')
        assert (p/"calls").read_text().strip() == "com.lab126.appmgrd start app://com.lab126.booklet.home"
        assert not (p/"captured").exists()
        assert "Unauthorized local request" in local("wrong", '{"action":"typingActivity"}')
        assert "POST required" in local("fixture-bridge-key", '{"action":"typingActivity"}',"GET")
        assert "Google API configuration missing" in local("fixture-bridge-key", '{"action":"typingActivity","property":"preventScreenSaver"}')
        assert (p/"calls").read_text().strip() == "com.lab126.appmgrd start app://com.lab126.booklet.home"
        assert '"success":true' in local("fixture-bridge-key", '{"action":"typingActivity"}')
        assert (p/"calls").read_text().splitlines()[-1] == "-i com.lab126.powerd touchScreenSaverTimeout 1"
        assert not (p/"captured").exists()
        executable(p/"lipc-set-prop","#!/bin/sh\nexit 1\n")
        assert "Unable to reset Kindle inactivity timer" in local("fixture-bridge-key", '{"action":"typingActivity"}')
        print("PASS: authenticated offline typing activity, fixed property and arguments, safe failure")
        print("PASS: bridge local key, safe literal config (including legacy quotes), and offline fixed library action")

if __name__ == "__main__":
    for case in ("no-authorization","existing","collision","bad-config","offline","helper-missing","success","helper-success"):
        run_case(case)
    test_cgi()
